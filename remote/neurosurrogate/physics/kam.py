"""Kepler–Abbott–Marder の縮約。群のゲートを 1 本の等価電位 ψ にまとめる。

学習せず、元の区画の式から組む。群のゲートは定常値 x̄_i(ψ) で作り直し、ψ は
dψ/dt = Σ_i D_i ẋ_i / Σ_j D_j x̄_j'(ψ)、D_i = ∂(dV/dt)/∂x_i で動かす (Kepler 1992 の
式(6)の重みで ẋ_i を等価電位の速さへ写したもの)。
サロゲートの群の圧縮器と右辺 (kam) として使い、学習した圧縮と同じ段取りで比べる。
導き方は Kepler, Abbott & Marder 1992 (https://doi.org/10.1007/BF00197717)。
"""

from collections.abc import Callable
from functools import cache
from typing import Any

import jax
import jax.numpy as jnp
import numpy as np

from .cells import CELLS, OpCost, total

# 1 変数の関数 f の x での微分の取り方 (f, x) → f'(x)
Derivative = Callable[[Callable, Any], Any]

# 等価電位を探す範囲 [mV]。x̄ はこの中で単調 (TS の equivalentRange と同じ)。
_RANGE = (-120.0, 80.0)
_RANGES = {"R": (-60.0, 80.0), "C": (-120.0, -10.0)}
_BISECT = 40


def grad(f: Callable, x: Any) -> Any:
    """1 つの値 x での f の微分。"""
    return jax.grad(f)(x)


def _columnwise(f: Callable, x: Any) -> Any:
    """細胞の並び x での、細胞ごとの f の微分。1 細胞ずつの grad でなく、
    並びに 1 を向けた jvp で取る。"""
    return jax.jvp(f, (x,), (jnp.ones_like(x),))[1]


def effect(
    cell: str, gate: str, p: Any, v: Any, s: dict, derivative: Derivative = grad
) -> Any:
    """ゲートの膜電位への効き D = ∂(dV/dt)/∂x (状態 s の名前 → 値の所で)。"""
    dv = CELLS[cell].dv
    return derivative(lambda x: dv(p, 0.0, v, {**s, gate: x}), s[gate])


def gate_ends(cell: str, gate: str, p: Any, v: Any) -> tuple[Any, Any]:
    """膜電位 v でのゲートの速さ ẋ の、x = 0 と x = 1 での値 (α と −β)。

    ゲートの式 ẋ = α(1 − x) − βx は x の 1 次式なので、この 2 つで決まる。"""
    deriv = CELLS[cell].derivs[gate]
    return deriv(p, v, {gate: jnp.zeros_like(v)}), deriv(p, v, {gate: jnp.ones_like(v)})


def _steady(cell: str, gate: str, p: Any) -> Callable:
    """V ↦ x̄(V) = α/(α+β)。"""

    def steady(v):
        opening, closing = gate_ends(cell, gate, p, v)
        return opening / (opening - closing)

    return steady


def _steady_cost(cell: str, gate: str) -> OpCost:
    """x̄ = α/(α+β) の演算コスト。ゲートの ODE は解かないので数えない。"""
    return CELLS[cell].rates[gate] + OpCost(pm=1, div=1)


def _bisect(
    upper: Callable[[np.ndarray], np.ndarray],
    shape: Any,
    low: float,
    high: float,
    rounds: int,
) -> np.ndarray:
    """二分法。upper(中点) が真の所は上の半分へ進む。答えが範囲の外なら端に寄る。"""
    lo, hi = np.full(shape, low), np.full(shape, high)
    for _ in range(rounds):
        mid = (lo + hi) / 2
        up = upper(mid)
        lo, hi = np.where(up, mid, lo), np.where(up, hi, mid)
    return np.asarray((lo + hi) / 2)


@cache
def _equivalent(cell: str, gate: str, params: Any) -> Callable:
    """ゲートの値 x の並び → 等価電位 v = x̄⁻¹(x)。二分法を丸ごとコンパイルする
    (学習データの数百万点に当てるため)。値域の外の x は端に寄る。"""
    steady = _steady(cell, gate, params)
    low, high = _RANGES.get(gate, _RANGE)
    rising = float(steady(jnp.asarray(high))) > float(steady(jnp.asarray(low)))

    @jax.jit
    def solve(x: jnp.ndarray) -> jnp.ndarray:
        def halve(_, ends):
            lo, hi = ends
            mid = (lo + hi) / 2
            upper = (steady(mid) < x) == rising
            return jnp.where(upper, mid, lo), jnp.where(upper, hi, mid)

        ends = jnp.full_like(x, low), jnp.full_like(x, high)
        lo, hi = jax.lax.fori_loop(0, _BISECT, halve, ends)
        return jnp.asarray((lo + hi) / 2)

    return solve


def equivalent_potentials(
    cell: str, gates: list[str], params: Any, x: np.ndarray
) -> np.ndarray:
    """ゲートの値 x (時刻 × gates) の等価電位 v_i = x̄_i⁻¹(x_i) (時刻 × gates) [mV]。

    Kepler 1992 の §2。値域の外の x は探す範囲の端に寄る。
    """
    x = np.asarray(x, dtype=float)
    columns = []
    for j, gate in enumerate(gates):
        solve = _equivalent(cell, gate, params)
        columns.append(np.asarray(solve(jnp.asarray(x[:, j]))))
    return np.stack(columns, axis=1)


def conditions(cell: str, gates: list[str], params: Any) -> dict[str, Any]:
    """群の KAM の条件 (Kepler 1992)。区画の初期の静止状態で読む。

    weights は式(6) の重み α_j = D_j / Σ D (どれも正であること)、
    D_j = (∂(dV/dt)/∂x_j) x̄_j'(V) は感度。criterion は式(10) の左辺
    |Σ_j α_j k_j − k_i| / Σ_j k_j の最大 (小さいこと)、k_j = α + β は緩和の速さ。
    1 本の群は重み 1、criterion 0。
    """
    if len(gates) < 2:
        return {"criterion": 0.0, "weights": [1.0] * len(gates)}
    c = CELLS[cell]
    init = c.inits(params)
    v = jnp.asarray(init[0])
    s = {n: jnp.asarray(x) for n, x in zip(c.states, init[1:], strict=True)}
    sensitivities, speeds = [], []
    for gate in gates:
        slope = grad(_steady(cell, gate, params), v)
        sensitivities.append(float(effect(cell, gate, params, v, s) * slope))
        opening, closing = gate_ends(cell, gate, params, v)
        speeds.append(float(opening - closing))
    weights = [d / sum(sensitivities) for d in sensitivities]
    mean = sum(w * k for w, k in zip(weights, speeds, strict=True))
    worst = max(abs(mean - k) / sum(speeds) for k in speeds)
    return {"criterion": worst, "weights": weights}


class KamCompressor:
    """群のゲート ↔ ψ。学習データを使わず、区画の型と params から組む。

    encode は各ゲートの等価電位の平均 (射影と初期値に使う)。
    matched は電流が合う ψ (補正の学習の窓の頭に使う)。ψ の初期値
    gate_inits は区画の型の静止状態 (V やほかの状態の初期値と同じ所) を
    encode したもの。
    """

    def __init__(self, cell: str, gates: list[str], params: Any) -> None:
        self.cell = cell
        self.gates = gates
        self.params = params  # レートは区画の定数によらないので、区画の型の既定のもの
        c = CELLS[cell]
        rest = c.inits(params)
        x = np.array([[rest[1 + c.states.index(g)] for g in gates]])
        self.gate_inits: list[float] = self.encode(x)[0].tolist()

    def encode(self, x: np.ndarray) -> np.ndarray:
        potentials = equivalent_potentials(self.cell, self.gates, self.params, x)
        return np.mean(potentials, axis=1)[:, None]

    def decode(self, z: jnp.ndarray) -> jnp.ndarray:
        psi = z[..., 0]
        steadies = [_steady(self.cell, g, self.params)(psi) for g in self.gates]
        return jnp.stack(steadies, axis=-1)

    def matched(self, states: np.ndarray, v: np.ndarray, params: Any) -> np.ndarray:
        """ゲートを x̄_i(ψ) に置き直しても、区画のイオン電流が元の状態 (時刻 ×
        区画の型の状態) と同じになる ψ (時刻) [mV]。元の状態から
        ψ を置いて走らせ始めるとき、膜電位の速さが飛ばない。
        params は区画の定数 (コンダクタンス)。条件 ② (効きの向きがそろう) が成り立てば
        電流は ψ に単調なので、二分法で解く。範囲の外なら端に寄る。"""
        c = CELLS[self.cell]

        def current(row, vv, psi):
            s = dict(zip(c.states, row, strict=True))
            if psi is not None:
                s.update(zip(self.gates, self.decode(jnp.atleast_1d(psi)), strict=True))
            return c.dv(params, 0.0, vv, s)

        at = jax.jit(jax.vmap(current))
        rows, vs = jnp.asarray(states), jnp.asarray(v)
        target = np.asarray(jax.vmap(lambda r, vv: current(r, vv, None))(rows, vs))
        low, high = _RANGE
        ends = [
            float(at(rows[:1], vs[:1], jnp.asarray([end]))[0]) for end in (low, high)
        ]
        rising = ends[1] > ends[0]

        def upper(psi: np.ndarray) -> np.ndarray:
            return np.asarray(
                (np.asarray(at(rows, vs, jnp.asarray(psi))) > target) != rising
            )

        return _bisect(upper, len(v), low, high, _BISECT + 10)

    def decode_columns(self, z: list) -> list:
        """ψ → ゲートの値の並び (decode を配列にまとめずに書いたもの)。"""
        return [_steady(self.cell, g, self.params)(z[0]) for g in self.gates]

    psi_range = _RANGE  # decode の曲線を描く ψ の範囲 [mV]

    def describe(self) -> dict[str, Any]:
        """KAM の条件 (区画の型の静止状態で): 式(10) の左辺 criterion。

        式(6) の重みは静止状態の 1 点の値で、右辺は時刻ごとに重みを計算し直すので
        書かない。
        """
        return {
            "kind": "kam",
            "criterion": conditions(self.cell, self.gates, self.params)["criterion"],
        }

    def opcost(self) -> OpCost:
        """decode: ゲートごとに ψ でのレートの組と x̄ の割り算。"""
        return total([_steady_cost(self.cell, g) for g in self.gates])


class KamRhs:
    """dψ/dt = Σ_i D_i ẋ_i / Σ_j D_j x̄_j'(ψ)。ẋ_i は作り直したゲートでの元の式。
    ゲートが 1 つなら dψ/dt = k(V)(V − ψ)。"""

    def __init__(self, cell: str, gates: list[str]) -> None:
        self.cell = cell
        self.gates = gates

    def rhs(self) -> Callable:
        """(ψ, V, 状態の名前 → 値, params) → dψ/dt。"""
        return lambda z, v, s, p: jnp.atleast_1d(self._dpsi(z[0], v, s, p, grad))

    def rhs_columns(self) -> Callable:
        """rhs と同じ式で、値を細胞の並びのまま受け、dψ/dt の並び [dψ] を返す。"""
        return lambda z, v, s, p: [self._dpsi(z[0], v, s, p, _columnwise)]

    def _dpsi(self, psi: Any, v: Any, s: dict, p: Any, derivative: Derivative) -> Any:
        if len(self.gates) == 1:
            # ẋ/x̄'(ψ) は x̄ が平らな所で 0/0 になる。傾きを ψ と V の間の平均で
            # 置いた k(V)(V − ψ) で動かす (k = α + β)
            opening, closing = gate_ends(self.cell, self.gates[0], p, v)
            return (opening - closing) * (v - psi)
        flow = 0.0
        weight = 0.0
        for gate in self.gates:
            d = effect(self.cell, gate, p, v, s, derivative)
            slope = derivative(_steady(self.cell, gate, p), psi)
            flow = flow + d * CELLS[self.cell].derivs[gate](p, v, s)
            weight = weight + d * slope
        return flow / weight

    def describe(self) -> dict[str, Any]:
        """右辺は元の式から組むので、学習した中身は無い。"""
        return {"kind": "kam"}

    def opcost(self) -> OpCost:
        """ゲートごとに V での元の式、ψ での x̄' (レート 2 組分)、D_i と積和。目安。"""
        costs = CELLS[self.cell].costs
        per_gate = [costs[g] * 3 + OpCost(pm=2, mul=4) for g in self.gates]
        return total(per_gate) + OpCost(div=1)
