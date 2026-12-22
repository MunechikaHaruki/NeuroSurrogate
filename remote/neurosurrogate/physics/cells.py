"""区画の型と式。状態の名前ごとに微分の式と演算コストを持ち、kernel はそこから組む。

レートの式と単一区画のパラメータは隣の hh.json と traub.json が持つ。区画の型は HH と
Traub で、区画のつながり (ネット) と区画ごとの定数は nets.py が持つ。
"""

import json
from collections.abc import Callable
from dataclasses import dataclass, fields
from pathlib import Path
from typing import Any, NamedTuple

import jax.numpy as jnp

# --- 演算コスト ------------------------------------------------------------------


@dataclass(frozen=True)
class OpCost:
    exp: int = 0
    div: int = 0
    pm: int = 0
    mul: int = 0

    def __add__(self, other: "OpCost") -> "OpCost":
        return OpCost(
            **{
                f.name: getattr(self, f.name) + getattr(other, f.name)
                for f in fields(self)
            }
        )

    def __mul__(self, n: int) -> "OpCost":
        return OpCost(**{f.name: getattr(self, f.name) * n for f in fields(self)})

    def to_dict(self) -> dict[str, int]:
        return {f.name: getattr(self, f.name) for f in fields(self)}


def total(costs: list[OpCost]) -> OpCost:
    """コストの和。"""
    return sum(costs, OpCost())


# --- 区画の型 --------------------------------------------------------------------


@dataclass(frozen=True)
class CellType:
    """区画の型。kernel は (params, 電流密度, V, 状態) → (dV/dt, d状態/dt)。

    状態の並びは states、初期値は inits(params) = [V, *states]。
    シミュレータはこれだけを読む。
    """

    name: str
    kernel: Callable
    param_cls: type | None
    states: list[str]
    inits: Callable[[Any], list[float]]


@dataclass(frozen=True)
class PhysicalCell(CellType):
    """元のモデルの区画の型。状態の名前ごとの物理の式と演算コストも持ち、サロゲートは
    学習しなかった状態をそれで解く。"""

    param_cls: type
    dv: Callable  # (p, u, v, s: 名前 → 値) → dV/dt
    derivs: dict[str, Callable]  # 名前 → (p, v, s) → d/dt
    costs: dict[str, OpCost]  # 名前 → その状態を物理で解くコスト
    dv_cost: OpCost
    rates: dict[str, OpCost]  # 電位だけのゲート → レートの組のコスト
    # params の最大コンダクタンスの欄 → その電流に入る状態。
    # 欄が 0 の区画では、その状態は膜電位に効かない (空なら全部の状態が効くとみなす)
    channels: dict[str, list[str]]

    @property
    def opcost(self) -> OpCost:
        """1 刻みの演算コスト。"""
        return self.dv_cost + total([self.costs[n] for n in self.states])


def physical_cell(
    name: str,
    param_cls: type,
    states: list[str],
    dv: Callable,
    derivs: dict[str, Callable],
    inits: Callable[[Any], list[float]],
    costs: dict[str, OpCost],
    dv_cost: OpCost,
    rates: dict[str, OpCost],
    channels: dict[str, list[str]],
) -> PhysicalCell:
    """物理の式から区画の型を組む。kernel は全状態を名前で微分する。"""

    def kernel(p, u, v, x):
        s = {n: x[i] for i, n in enumerate(states)}
        return dv(p, u, v, s), jnp.stack([derivs[n](p, v, s) for n in states])

    return PhysicalCell(
        name=name,
        kernel=kernel,
        param_cls=param_cls,
        states=states,
        inits=inits,
        dv=dv,
        derivs=derivs,
        costs=costs,
        dv_cost=dv_cost,
        rates=rates,
        channels=channels,
    )


# --- レートの形 ------------------------------------------------------------------


def _lin_exp_form(x):
    """x / (e^x − 1)。|x| < 1e-4 はテイラー展開 (TS の bernoulli と同じ)。"""
    small = jnp.abs(x) < 1e-4
    safe = jnp.where(small, 1.0, x)
    return jnp.where(
        small,
        1.0 - x / 2.0 + x**2 / 12.0 - x**4 / 720.0,
        safe / jnp.expm1(safe),
    )


_FORMS = {
    "exp": lambda a, z: a * jnp.exp(z),
    "sigmoid": lambda a, z: a / (1.0 + jnp.exp(z)),
    "linexp": lambda a, z: a * _lin_exp_form(z),
}
# 形の演算コスト (_lin_exp_form は exp=1, pm=1, div=1)。
_FORM_COSTS = {
    "exp": OpCost(exp=1, mul=1),
    "sigmoid": OpCost(exp=1, pm=1, div=1),
    "linexp": OpCost(exp=1, pm=1, div=1, mul=1),
}


def _form_rate(spec):
    """{form, A, theta, s} → u ↦ A·form((θ − u)/s)。"""
    form = _FORMS[spec["form"]]

    def rate(u):
        return form(spec["A"], (spec["theta"] - u) / spec["s"])

    return rate


def _form_cost(spec) -> OpCost:
    """(θ − u)/s の pm=1, div=1 と形の分。"""
    return OpCost(pm=1, div=1) + _FORM_COSTS[spec["form"]]


def _gate_ode(alpha, beta):
    def dxdt(v, x):
        return alpha(v) * (1.0 - x) - beta(v) * x

    return dxdt


def _inf(alpha, beta):
    def inf(v):
        return alpha(v) / (alpha(v) + beta(v))

    return inf


def _read(name: str) -> dict:
    spec: dict = json.loads(Path(__file__).with_name(f"{name}.json").read_text())
    return spec


_GATE_ODE_COST = OpCost(pm=2, mul=2)  # dg = α·(1 − g) − β·g

# レート関数。名前は SINDy の項の記号と、項の演算コストの鍵にもなる。
RATES: dict[str, Callable] = {}
RATE_COSTS: dict[str, OpCost] = {}


# --- HH --------------------------------------------------------------------------

_HH_RATES = _read("hh")["rates"]
for _gate, _pair in _HH_RATES.items():
    for _kind, _spec in _pair.items():
        RATES[f"{_kind}_{_gate}_hh"] = _form_rate(_spec)
        RATE_COSTS[f"{_kind}_{_gate}_hh"] = _form_cost(_spec)


class HHParams(NamedTuple):
    E_REST: float = -65.0
    C: float = 1.0
    G_LEAK: float = 0.3
    E_LEAK: float = 10.6 - 65.0
    G_NA: float = 120.0
    E_NA: float = 115.0 - 65.0
    G_K: float = 36.0
    E_K: float = -12.0 - 65.0


def _hh_dv(p: HHParams, u, v, s):
    i_na = p.G_NA * s["M"] ** 3 * s["H"] * (v - p.E_NA)
    i_k = p.G_K * s["N"] ** 4 * (v - p.E_K)
    i_leak = p.G_LEAK * (v - p.E_LEAK)
    return (-i_leak - i_na - i_k + u) / p.C


def _hh_gate(gate: str):
    """HH のゲートの微分。レートは静止電位からの電位で読む。"""
    dxdt = _gate_ode(RATES[f"alpha_{gate}_hh"], RATES[f"beta_{gate}_hh"])

    def deriv(p, v, s):
        return dxdt(v - p.E_REST, s[gate.upper()])

    return deriv


def _hh_inits(p: HHParams) -> list[float]:
    """V を自身の E_REST に置くので v_rel = 0 で定常。"""
    gates = []
    for gate in "mhn":
        gates.append(
            float(_inf(RATES[f"alpha_{gate}_hh"], RATES[f"beta_{gate}_hh"])(0.0))
        )
    return [p.E_REST, *gates]


def _rate_pair_cost(gate: str, model: str) -> OpCost:
    return RATE_COSTS[f"alpha_{gate}_{model}"] + RATE_COSTS[f"beta_{gate}_{model}"]


HH = physical_cell(
    name="HodgkinHuxley",
    param_cls=HHParams,
    states=["M", "H", "N"],
    dv=_hh_dv,
    derivs={g.upper(): _hh_gate(g) for g in "mhn"},
    inits=_hh_inits,
    costs={g.upper(): _rate_pair_cost(g, "hh") + _GATE_ODE_COST for g in "mhn"},
    rates={g.upper(): _rate_pair_cost(g, "hh") for g in "mhn"},
    channels={},
    dv_cost=(
        OpCost(pm=1)  # 反転電位
        + OpCost(pm=3, mul=5) * 2  # Na, K 電流
        + OpCost(pm=1, mul=1)  # leak 電流
        + OpCost(pm=3, div=1)  # dv/dt
    ),
)


# --- Traub (1991 CA3 錐体細胞) ---------------------------------------------------

_TRAUB = _read("traub")
TRAUB_V_LEAK = _TRAUB["v_rest"]


def _traub_rate(spec):
    """traub.json の 1 本を、原著の基準電位 u = v − V_LEAK で読む。"""
    rate_u = _form_rate(spec)

    def rate(v):
        return rate_u(v - TRAUB_V_LEAK)

    return rate


for _gate, _pair in _TRAUB["rates"].items():
    for _kind, _spec in _pair.items():
        RATES[f"{_kind}_{_gate}_traub"] = _traub_rate(_spec)
        RATE_COSTS[f"{_kind}_{_gate}_traub"] = OpCost(pm=1) + _form_cost(_spec)


# c と r は電位で場合分けし、β を α との差で置くので三つの形に収まらない。
# TS と両方で手書きする。
def _alpha_c(v):
    u = v - TRAUB_V_LEAK
    low = jnp.exp((u - 10.0) / 11.0 - (u - 6.5) / 27.0) / 18.975
    high = 2.0 * jnp.exp(-(u - 6.5) / 27.0)
    return jnp.where(v <= 50.0 + TRAUB_V_LEAK, low, high)


def _beta_c(v):
    u = v - TRAUB_V_LEAK
    return jnp.where(
        v <= 50.0 + TRAUB_V_LEAK, 2.0 * jnp.exp(-(u - 6.5) / 27.0) - _alpha_c(v), 0.0
    )


def _alpha_r(v):
    u = v - TRAUB_V_LEAK
    return jnp.where(v <= TRAUB_V_LEAK, 0.005, jnp.exp(-u / 20.0) / 200.0)


def _beta_r(v):
    return jnp.where(v <= TRAUB_V_LEAK, 0.0, 0.005 - _alpha_r(v))


RATES |= {
    "alpha_c_traub": _alpha_c,
    "beta_c_traub": _beta_c,
    "alpha_r_traub": _alpha_r,
    "beta_r_traub": _beta_r,
}
# jnp.where の分岐は両枝とも評価されるので両方を積算する (比較自体は無視)。
RATE_COSTS |= {
    "alpha_c_traub": OpCost(exp=2, div=4, pm=6, mul=1),
    "beta_c_traub": OpCost(exp=3, div=5, pm=10, mul=2),  # alpha_c 再計算を含む
    "alpha_r_traub": OpCost(exp=1, div=2, pm=2),
    "beta_r_traub": OpCost(exp=1, div=2, pm=3),  # alpha_r 再計算を含む
}


def _alpha_q(xi):
    return jnp.minimum(0.2e-4 * xi, 0.01)


def _beta_q(xi):
    return jnp.full_like(xi, 0.001)


_dq = _gate_ode(_alpha_q, _beta_q)  # Ca 濃度 XI で駆動される AHP ゲート Q
_inf_q = _inf(_alpha_q, _beta_q)


_TRAUB_E = _TRAUB["reversal"]
_TRAUB_G = _TRAUB["conductance"]


class TraubParams(NamedTuple):
    """既定値は単一区画 (soma) のもので、traub.json が持つ。

    traub19 は区画ごとの密度と寸法だけを上書きする。"""

    Cm: float = _TRAUB["capacitance"]
    Beta: float = _TRAUB["calcium_decay"]
    V_LEAK: float = TRAUB_V_LEAK
    V_Na: float = _TRAUB_E["Na"]
    V_Ca: float = _TRAUB_E["Ca"]
    V_K: float = _TRAUB_E["K"]
    g_leak: float = _TRAUB_G["L"]
    g_Na: float = _TRAUB_G["Na"]
    g_Ca: float = _TRAUB_G["Ca"]
    g_K_DR: float = _TRAUB_G["DR"]
    g_K_A: float = _TRAUB_G["A"]
    g_K_AHP: float = _TRAUB_G["AHP"]
    g_K_C: float = _TRAUB_G["C"]
    phi_area: float = _TRAUB["phi"] * _TRAUB["soma_area"]  # phi * area
    # 表面積 [cm^2]。軸索 coupling (絶対量 [μA]) を密度にする除数。1.0 は単一区画用。
    area: float = 1.0


TRAUB_STATES = ["M", "N", "C", "A", "H", "B", "S", "R", "Q", "XI"]
_TRAUB_GATES = ["M", "N", "C", "A", "H", "B", "S", "R"]  # 電位だけで動くゲート


def _traub_dv(p: TraubParams, u, v, s):
    i_leak = p.g_leak * (v - p.V_LEAK)
    i_na = p.g_Na * s["M"] * s["M"] * s["H"] * (v - p.V_Na)
    i_ca = p.g_Ca * s["S"] * s["S"] * s["R"] * (v - p.V_Ca)
    i_kdr = p.g_K_DR * s["N"] * (v - p.V_K)
    i_ka = p.g_K_A * s["A"] * s["B"] * (v - p.V_K)
    i_kahp = p.g_K_AHP * s["Q"] * (v - p.V_K)
    i_kc = p.g_K_C * s["C"] * jnp.minimum(1.0, s["XI"] / 250.0) * (v - p.V_K)
    i_ion = i_leak + i_na + i_ca + i_kdr + i_ka + i_kahp + i_kc
    return (-i_ion + u) / p.Cm


def _traub_gate(gate: str):
    dxdt = _gate_ode(RATES[f"alpha_{gate}_traub"], RATES[f"beta_{gate}_traub"])

    def deriv(p, v, s):
        return dxdt(v, s[gate.upper()])

    return deriv


def _traub_dxi(p: TraubParams, v, s):
    i_ca = p.g_Ca * s["S"] * s["S"] * s["R"] * (v - p.V_Ca)
    return -p.phi_area * i_ca - p.Beta * s["XI"]


def _traub_dq(p: TraubParams, v, s):
    return _dq(s["XI"], s["Q"])


def _traub_inf(gate: str, v) -> float:
    return float(_inf(RATES[f"alpha_{gate}_traub"], RATES[f"beta_{gate}_traub"])(v))


def _traub_inits(p: TraubParams) -> list[float]:
    """静止電位 V_LEAK で定常。XI は dXI/dt = 0 となる濃度。"""
    v0 = p.V_LEAK
    gates = {g: _traub_inf(g.lower(), v0) for g in _TRAUB_GATES}
    i_ca0 = p.g_Ca * gates["S"] * gates["S"] * gates["R"] * (v0 - p.V_Ca)
    xi = float(-p.phi_area * i_ca0 / p.Beta)
    q = float(_inf_q(jnp.asarray(xi)))
    return [v0, *(gates[g] for g in _TRAUB_GATES), q, xi]


TRAUB = physical_cell(
    name="Traub",
    param_cls=TraubParams,
    states=TRAUB_STATES,
    dv=_traub_dv,
    derivs={g: _traub_gate(g.lower()) for g in _TRAUB_GATES}
    | {"Q": _traub_dq, "XI": _traub_dxi},
    inits=_traub_inits,
    costs={
        g: _rate_pair_cost(g.lower(), "traub") + _GATE_ODE_COST for g in _TRAUB_GATES
    }
    | {
        "Q": OpCost(pm=2, mul=3),  # dQ = α_q·(1 − Q) − β_q·Q (min と定数は無視)
        "XI": OpCost(pm=1, mul=4) + OpCost(pm=1, mul=2),  # i_ca と dXI
    },
    rates={g: _rate_pair_cost(g.lower(), "traub") for g in _TRAUB_GATES},
    # XI は Ca 電流で動くが、膜電位に効くのは C 型と AHP 型 (Q を動かす) を通してだけ
    channels={
        "g_Na": ["M", "H"],
        "g_Ca": ["S", "R"],
        "g_K_DR": ["N"],
        "g_K_A": ["A", "B"],
        "g_K_AHP": ["Q", "XI"],
        "g_K_C": ["C", "XI"],
    },
    dv_cost=(
        OpCost(pm=1, mul=1)  # i_leak
        + OpCost(pm=1, mul=4)  # i_na
        + OpCost(pm=1, mul=4)  # i_ca
        + OpCost(pm=1, mul=2)  # i_kdr
        + OpCost(pm=1, mul=3)  # i_ka
        + OpCost(pm=1, mul=2)  # i_kahp
        + OpCost(pm=1, mul=3, div=1)  # i_kc (min は無視)
        + OpCost(pm=6)  # i_ion の総和
        + OpCost(pm=1, div=1)  # dv = (−i_ion + u) / Cm
    ),
)

# 区画の型。名前は大文字から始め、ネット (NETS の hh・traub19) やレートの式のファイル
# (traub.json) の名前と分ける。
CELLS: dict[str, PhysicalCell] = {"HodgkinHuxley": HH, "Traub": TRAUB}
