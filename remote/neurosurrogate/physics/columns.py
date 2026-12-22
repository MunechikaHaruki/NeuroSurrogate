"""GPU のカーネル用の区画。値を配列にまとめず、状態を名前 → 値 (細胞の並び) で受け渡す。

持ち越す状態と、刻みごとに作り直すゲートと、膜電位に効かないので定数にする状態を分けて
持つ。カーネルに組むのは gpu.py、置き換えた区画の分を組むのは surrogate/model.py。
"""

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from .cells import PhysicalCell
from .nets import Compartment


@dataclass(frozen=True)
class ColumnCell:
    """GPU のカーネル用の区画。状態を名前 → 値 (細胞の並び) で受け渡す。

    kernel は (params, 電流密度, V, 状態の名前 → 値) → (dV/dt, 状態の名前 → d/dt)。
    states は刻みをまたいで持ち越す状態 (V を除く)、latent はそのうちの潜在 z、
    decoded は持ち越さず刻みごとに潜在から作り直すゲート (元のモデルは空)。
    """

    states: list[str]
    inits: list[float]
    params: Any
    kernel: Callable
    latent: list[str]
    decoded: list[str]
    idle: list[str] = field(default_factory=list)

    @property
    def carried(self) -> list[str]:
        """VRAM に置いて持ち越す状態。idle (この区画の膜電位に効かない状態) は
        初期値のまま定数で渡す。"""
        return [n for n in self.states if n not in self.idle]


def idle_states(cell: PhysicalCell, params: Any, states: list[str]) -> list[str]:
    """states のうち、params では膜電位に効かない状態。入る電流の
    最大コンダクタンスがどれも 0 のもの。channels が空の型は空 (全部効くとみなす)。"""
    used: set[str] = set()
    listed: set[str] = set()
    for conductance, names in cell.channels.items():
        listed.update(names)
        if float(getattr(params, conductance)) != 0.0:
            used.update(names)
    return [n for n in states if n in listed and n not in used]


def column_cell(comp: Compartment) -> ColumnCell:
    """元のモデルの区画を GPU のカーネル用にする。式は kernel と同じ dv と derivs。"""
    cell = comp.type
    assert isinstance(cell, PhysicalCell), cell.name
    dv, derivs, states = cell.dv, cell.derivs, cell.states

    def kernel(p, u, v, s):
        return dv(p, u, v, s), {n: derivs[n](p, v, s) for n in states}

    idle = idle_states(cell, comp.resolved_params, states)
    return ColumnCell(
        states, list(comp.init), comp.resolved_params, kernel, [], [], idle
    )
