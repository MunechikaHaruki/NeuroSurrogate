"""KAM に小さなネットワークを足す右辺: ψ の速さの倍率と、ゲートごとの戻し方を学ぶ。

KAM の仮定は 2 つある。速さ (まとめたゲートの速さの重み付き平均で ψ が動く) と、戻し方
(どのゲートも同じ ψ での定常値 x̄_g(ψ) に戻る)。ネットワーク N(ψ, V) がその両方を直す:

    dψ/dt = KAM(ψ, V) · exp(N_0(ψ, V))
    x_g   = x̄_g(V + (ψ − V) · exp(N_g(ψ, V)))  (regate が真のとき)

ψ = V (落ち着いた状態) では KAM と一致する。ψ と V の差には正の倍率を掛けるだけなので、
どのゲートも V の側へ緩み、ψ は必ず V へ向かう (差に足す形にすると向きが逆になりえて、
ψ が離れ続けて発散する)。
従うゲート (follow) は、ψ から x_g を戻すだけで、ψ の速さ KAM(ψ, V) には入れない。
膜電位への効きの向きが逆のゲート (m・s) を KAM の重み付き平均に混ぜると、
分母が 0 を通るため。
層は tanh 2 段 (幅 width)。重みは 2 組で、A 電流を持つ区画 (soma) と
持たない区画で分ける。
重みは膜電位の軌道に合わせて決める (network_fit.py)。
"""

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import jax.numpy as jnp
import numpy as np

from ..physics.cells import OpCost, total
from ..physics.kam import KamCompressor, KamRhs

_CENTER, _SPREAD = -40.0, 30.0  # 入力の ψ と V をそろえる中心と幅 [mV]
_LIMIT = 4.0  # 速さの倍率の指数の上限 (e^±4 倍まで)
_RANGE = KamCompressor.psi_range


def head_count(gates: list[str], regate: bool) -> int:
    """出力の数: 速さの倍率 1 つと、戻し方のずれをゲートごとに 1 つ。"""
    return 1 + (len(gates) if regate else 0)


def weight_count(width: int, heads: int) -> int:
    """重み 1 組の数。"""
    return width * 3 + width * (width + 1) + heads * (width + 1)


def outputs(weights: Any, width: int, heads: int, psi: Any, v: Any) -> list:
    """N(ψ, V)。値を配列にまとめず、重みの並びから 1 つずつ組む。"""
    values = [(psi - _CENTER) / _SPREAD, (v - _CENTER) / _SPREAD]
    at = 0
    for size, last in ((width, False), (width, False), (heads, True)):
        n = len(values)
        rows = []
        for i in range(size):
            row = at + i * (n + 1)
            total_in = weights[row + n]
            for j, value in enumerate(values):
                total_in = total_in + weights[row + j] * value
            rows.append(total_in if last else jnp.tanh(total_in))
        at += size * (n + 1)
        values = rows
    return values


def positive_factor(raw: Any) -> Any:
    """正の倍率 exp(N)。ψ の速さと、ψ と V の差に掛ける。"""
    return jnp.exp(jnp.minimum(jnp.maximum(raw, -_LIMIT), _LIMIT))


def shifted(psi: Any, v: Any, raw: Any) -> Any:
    """ゲートを戻す電位 V + (ψ − V) exp(N_g)。定常値の範囲に収める。"""
    moved = v + (psi - v) * positive_factor(raw)
    return jnp.minimum(jnp.maximum(moved, _RANGE[0]), _RANGE[1])


def regated(compressor: KamCompressor, psi: Any, v: Any, raw: list) -> list:
    """ゲートごとにずらした電位での定常値の並び。raw は N_1… (ゲートの順)。"""
    return [
        compressor.decode_columns([shifted(psi, v, r)])[j] for j, r in enumerate(raw)
    ]


@dataclass
class KamNetwork:
    """群の右辺。weights は 2 組 (A 電流を持つ区画、持たない区画) × 重み。"""

    cell: str
    gates: list[str]
    width: int
    regate: bool
    weights: Any
    losses: dict = field(default_factory=dict)
    history: list = field(default_factory=list)  # [学習の回数, 決まった窓の損失]
    follow: tuple[str, ...] = ()  # gates のうち、ψ を動かさず戻すだけのもの

    @property
    def lead(self) -> list[str]:
        """ψ を動かすゲート。"""
        return [g for g in self.gates if g not in self.follow]

    @property
    def heads(self) -> int:
        return head_count(self.gates, self.regate)

    def _outputs(self, psi: Any, v: Any, p: Any) -> list:
        if isinstance(p.g_K_A, float):
            # GPU のカーネルは配列の定数を持てないので、数で埋める
            row = np.asarray(self.weights[0 if p.g_K_A > 0 else 1])
            return outputs(row.tolist(), self.width, self.heads, psi, v)
        weights = jnp.where(
            jnp.asarray(p.g_K_A) > 0,
            jnp.asarray(self.weights[0]),
            jnp.asarray(self.weights[1]),
        )
        return outputs(weights, self.width, self.heads, psi, v)

    def decode_columns_at(self, compressor: KamCompressor) -> Callable:
        """(潜在, V, params) → 群のゲートの並び。戻し方を学ばなければ KAM の decode。"""

        def decode(z, v, p):
            if not self.regate:
                return compressor.decode_columns(z)
            return regated(compressor, z[0], v, self._outputs(z[0], v, p)[1:])

        return decode

    def decode_at(self, compressor: KamCompressor) -> Callable:
        """decode_columns_at を配列にまとめたもの。"""
        columns = self.decode_columns_at(compressor)
        return lambda z, v, p: jnp.stack(columns(z, v, p))

    def rhs_columns(self) -> Callable:
        """(ψ, V, 状態の名前 → 値, params) → [dψ/dt]。状態は作り直したゲートも含む。"""
        kam = KamRhs(self.cell, self.lead).rhs_columns()
        return lambda z, v, s, p: [
            kam(z, v, s, p)[0] * positive_factor(self._outputs(z[0], v, p)[0])
        ]

    def rhs(self) -> Callable:
        """rhs_columns を配列にまとめたもの。"""
        columns = self.rhs_columns()
        return lambda z, v, s, p: jnp.stack(columns(z, v, s, p))

    def describe(self) -> dict[str, Any]:
        return {
            "kind": "network",
            "width": self.width,
            "regate": self.regate,
            "weights": int(np.size(self.weights)),
            "losses": self.losses,
            "history": self.history,
        }

    def opcost(self) -> OpCost:
        """KAM の右辺に、ネットワークの積和と tanh (exp と割り算 1 回ずつに数える) と、
        倍率の exp と、戻す電位のずれ。"""
        products = weight_count(self.width, self.heads)
        tanh = OpCost(exp=1, div=1, pm=2) * (2 * self.width)
        shifts = OpCost(pm=2, mul=1) * (self.heads - 1)
        return total(
            [
                KamRhs(self.cell, self.lead).opcost(),
                OpCost(pm=products, mul=products + 1, exp=1),
                tanh,
                shifts,
            ]
        )
