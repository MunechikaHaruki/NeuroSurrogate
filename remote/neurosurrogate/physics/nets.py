"""ネット: 区画のつながりと、区画ごとの定数。SimSpec.target が引く適用先 (NETS) を持つ。

Traub19 の区画ごとの密度・φ・寸法は原著 (Traub et al. 1991) の表 3 と p.637 どおり。
"""

import math
from dataclasses import dataclass
from functools import cached_property

from .cells import HH, TRAUB, CellType, TraubParams


@dataclass(frozen=True)
class Compartment:
    """ネットの 1 ノード。型と、型の既定と違う params だけを持つ。"""

    name: str
    type: CellType
    params: tuple | None = None

    @property
    def resolved_params(self) -> tuple | None:
        """明示 params、無ければ型の既定。"""
        if self.params is not None:
            return self.params
        return self.type.param_cls() if self.type.param_cls is not None else None

    @property
    def init(self) -> list[float]:
        """[V, *states] の初期値。型 × 自身の params から毎回解く。"""
        return self.type.inits(self.resolved_params)

    @property
    def area(self) -> float:
        """膜面積 [cm^2]。kernel は電流を密度で受けるので、coupling をこれで割る。"""
        return getattr(self.resolved_params, "area", 1.0)


@dataclass
class Edge:
    src: str
    dst: str
    weight: float  # 軸方向 conductance [μS]


@dataclass
class Net:
    """形態だけ。どこへ電流を入れるかは実験の記述 (SimSpec.stim) が持つ。"""

    nodes: list[Compartment]
    edges: list[Edge]

    @cached_property
    def _index(self) -> dict[str, int]:
        return {c.name: i for i, c in enumerate(self.nodes)}

    @property
    def names(self) -> list[str]:
        return [c.name for c in self.nodes]

    def index(self, name: str) -> int:
        return self._index[name]

    def sub(self, names: list[str]) -> "Net":
        """names の区画だけを、このネットの並びのまま抜き出したネット。
        抜き出した区画どうしの結合は残し、抜いた区画との結合は切る
        (その端は封じた端になる)。"""
        if missing := [n for n in names if n not in self._index]:
            raise ValueError(f"区画 {missing} はネット {self.names} に無い")
        keep = set(names)
        nodes = [c for c in self.nodes if c.name in keep]
        edges = [e for e in self.edges if e.src in keep and e.dst in keep]
        return Net(nodes, edges)


# --- Traub 19 区画 (原著の表 3 と p.637) ----------------------------------------

_G_NA = [0.0, 0.0, 0.0, 0.0, 0.0, 20.0, 0.0, 15.0, 30.0, 15.0, 0.0, 20.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]  # noqa: E501  # fmt: skip
_G_K_DR = [0.0, 0.0, 0.0, 0.0, 0.0, 20.0, 0.0, 5.0, 15.0, 5.0, 0.0, 20.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]  # noqa: E501  # fmt: skip
_G_K_A = [0.0] * 8 + [5.0] + [0.0] * 10  # soma だけ 5.0
_G_K_C = [0.0, 5.0, 5.0, 10.0, 10.0, 10.0, 5.0, 20.0, 10.0, 20.0, 5.0, 15.0, 15.0, 15.0, 15.0, 15.0, 5.0, 5.0, 0.0]  # noqa: E501  # fmt: skip
_G_K_AHP = [0.0] + [0.8] * 17 + [0.0]
_G_CA = [0.0, 5.0, 5.0, 12.0, 12.0, 12.0, 5.0, 8.0, 4.0, 8.0, 5.0, 17.0, 17.0, 17.0, 10.0, 10.0, 5.0, 5.0, 0.0]  # noqa: E501  # fmt: skip
_PHI = [7769.0] * 7 + [34530.0, 17402.0, 26404.0] + [5941.0] * 9
# 寸法は原著 p.637。basilar（0..7）は 2.42 µm・110 µm・1673 µm²、
# apical（9..18）は 2.89 µm・120 µm・2188 µm²
_RAD = [2.42e-4] * 8 + [4.23e-4] + [2.89e-4] * 10
_LEN = [1.10e-2] * 8 + [1.25e-2] + [1.20e-2] * 10
_AREA = [1.673e-5] * 8 + [3.320e-5] + [2.188e-5] * 10
_RI = 0.1  # KΩ·cm
TRAUB19_SOMA = 8


def traub19_name(i: int) -> str:
    """細胞体は soma、他は c00..c18。"""
    return "soma" if i == TRAUB19_SOMA else f"c{i:02d}"


def traub19_params(i: int) -> TraubParams:
    return TraubParams(
        g_leak=0.1,
        g_Na=_G_NA[i],
        g_Ca=_G_CA[i],
        g_K_DR=_G_K_DR[i],
        g_K_A=_G_K_A[i],
        g_K_AHP=_G_K_AHP[i],
        g_K_C=_G_K_C[i],
        phi_area=_PHI[i] * _AREA[i],
        area=_AREA[i],
    )


def _g_axial(i: int, rad: list[float], length: list[float]) -> float:
    """区画 i と i+1 の間の軸方向 conductance [μS]。"""
    r_i = _RI * length[i] / (math.pi * rad[i] ** 2)
    r_ip1 = _RI * length[i + 1] / (math.pi * rad[i + 1] ** 2)
    return 2.0 / (r_i + r_ip1)


def _traub19() -> Net:
    nodes = [Compartment(traub19_name(i), TRAUB, traub19_params(i)) for i in range(19)]
    edges = [
        Edge(traub19_name(i), traub19_name(i + 1), _g_axial(i, _RAD, _LEN))
        for i in range(18)
    ]
    return Net(nodes, edges)


# SimSpec.target が名前で引く適用先。名前は区画の型と区画の数 (hh は soma 1 区画、
# traub19 は 19 区画)。Traub の少ない区画の細胞は、traub19 から区画を抜き出して作る
# (SimSpec.comps)。
NETS: dict[str, Net] = {
    "hh": Net([Compartment("soma", HH)], []),
    "traub19": _traub19(),
}
