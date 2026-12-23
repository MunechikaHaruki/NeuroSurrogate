"""補正を足す右辺: dz/dt = 土台の項 + SINDy と同じ項ライブラリの補正。

土台は学習しない。PCA の向き components を持てば Galerkin の項で、潜在 z から
decode したゲートを元のゲートの式に入れ、PCA の向きへ射影し直したもの。
持たなければ KAM の dψ/dt (圧縮器も KAM)。

補正 Ξ Θ(z, V) の Θ は SINDy と同じ項ライブラリで、Ξ は膜電位の軌道に合わせて決める
(closure_fit.py)。土台が KAM なら補正に (ψ − V) を掛け、ψ = V (落ち着いた状態) で補正が
0 になるようにする (落ち着き先は KAM と同じになり、発火の途中の遅れだけを直す)。
"""

from collections.abc import Callable
from dataclasses import dataclass, field, replace
from typing import Any

import jax.numpy as jnp
import numpy as np

from ..physics.cells import CELLS, OpCost, total
from ..physics.kam import KamRhs
from .sindy import SINDy


@dataclass
class Closure:
    """群の右辺。components は PCA の向き (潜在 × ゲート。土台が KAM なら None)、
    correction は補正の項。

    xi は学習の途中では追跡される係数の並びも受け、学習の後は numpy で持つ。
    scale は項ごとの大きさ (学習データの上の二乗平均。(ψ − V) を掛けるならそれも込み)
    で、xi は項をこれで割ったものに掛かる (項の桁をそろえ、学習の 1 回の動きをどの項でも
    同じ程度にする)。
    describe は元の項に掛かる係数 xi / scale を書く。
    """

    cell: str
    gates: list[str]
    components: np.ndarray | None
    correction: SINDy
    xi: Any
    scale: np.ndarray
    losses: dict = field(default_factory=dict)  # 学習の前 before と後 after の窓の損失
    history: list = field(default_factory=list)  # [学習の回数, 決まった窓の損失] の並び

    @property
    def base(self) -> str:
        """土台の項。"""
        return "kam" if self.components is None else "galerkin"

    def with_xi(self, xi: Any) -> "Closure":
        return replace(self, xi=xi)

    def rhs(self) -> Callable:
        """(z, V, 状態の名前 → 値, params) ↦ dz/dt。状態は decode したゲートを含む。"""
        theta, xi = self.correction.theta(), self.effective()
        if self.components is None:
            kam = self._kam().rhs()
            return lambda z, v, s, p: kam(z, v, s, p) + (z[0] - v) * (xi @ theta(*z, v))
        galerkin = self._galerkin()
        return lambda z, v, s, p: galerkin(z, v, s, p) + xi @ theta(*z, v)

    def rhs_columns(self) -> Callable:
        """rhs と同じ式で、値を配列にまとめず並びで受けて返す (GPU と C++ 用)。"""
        terms = self.correction.terms()
        rows = [
            [x / float(c) for x, c in zip(row, self.scale, strict=True)]
            for row in self.xi
        ]
        base = self._base_columns()

        def dz(z, v, s, p):
            theta = terms(*z, v)
            gap = z[0] - v if self.components is None else 1.0
            slopes = []
            for known, row in zip(base(z, v, s, p), rows, strict=True):
                added = 0.0
                for coefficient, value in zip(row, theta, strict=True):
                    added = added + coefficient * value
                slopes.append(known + gap * added)
            return slopes

        return dz

    def _base_columns(self) -> Callable:
        """土台の項だけの rhs_columns。"""
        if self.components is None:
            return self._kam().rhs_columns()
        derivs, components = CELLS[self.cell].derivs, np.asarray(self.components)

        def galerkin(z, v, s, p):
            speeds = [derivs[g](p, v, s) for g in self.gates]
            return [
                sum(float(w) * x for w, x in zip(row, speeds, strict=True))
                for row in components
            ]

        return galerkin

    def _kam(self) -> KamRhs:
        return KamRhs(self.cell, self.gates)

    def _galerkin(self) -> Callable:
        """Galerkin の項。群のゲートの元の式の速さを、潜在の向きへ射影したもの。"""
        derivs, w = CELLS[self.cell].derivs, jnp.asarray(self.components)
        return lambda z, v, s, p: (
            w @ jnp.stack([derivs[g](p, v, s) for g in self.gates])
        )

    def effective(self) -> Any:
        """元の項に掛かる係数 (xi を項の大きさで割ったもの)。"""
        return jnp.asarray(self.xi) / jnp.asarray(self.scale)

    def describe(self) -> dict[str, Any]:
        return {
            **self.correction.describe(),
            "xi": np.asarray(self.effective()).tolist(),
            "kind": "closure",
            "base": self.base,
            "losses": self.losses,
            "history": self.history,
        }

    def opcost(self) -> OpCost:
        """土台 (群のゲートの式と射影の積和か、KAM の右辺) に補正の項を足したもの。"""
        correction = replace(self.correction, xi=np.asarray(self.xi)).opcost()
        if self.components is None:
            return self._kam().opcost() + correction + OpCost(pm=1, mul=1)
        n_latent, n_gates = np.shape(self.components)
        products = OpCost(mul=n_latent * n_gates, pm=n_latent * n_gates)
        gates = total([CELLS[self.cell].costs[g] for g in self.gates])
        return gates + products + correction
