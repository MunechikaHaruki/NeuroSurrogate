"""サロゲート: 学習器の並びを組んだモデルと、置換に使う区画の型と、ネットの区画の置換。

群ごとの学習器は圧縮器と右辺の組で、どれも同じ口を持つ:
圧縮器は encode・decode・gate_inits (置き換えたモデルの潜在の初期値)・describe・opcost、
右辺は rhs() → (z, V, 状態の名前 → 値, params) ↦ dz/dt と describe・opcost。
GPU のカーネルに載るものは、値を配列にまとめない decode_columns・rhs_columns() も持つ。
群の decode で状態を名前で埋め、残りの状態は元の式で解く (hybrid)。
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from dataclasses import replace as replace_dc
from typing import Any

import jax.numpy as jnp

from ..physics.cells import CellType, OpCost, PhysicalCell, total
from ..physics.columns import ColumnCell, idle_states
from ..physics.nets import Compartment, Net
from ..physics.simulate import RunInput
from .config import Config
from .network import KamNetwork

# 群 1 つの学習器 (圧縮器, 右辺)
Part = tuple[Any, Any]


@dataclass(eq=False)
class Surrogate:
    """学習器の並びを組んだサロゲート。parts は群ごとの学習器。"""

    config: Config
    parts: list[Part]

    def at(self, comp: str) -> "Surrogate | None":
        """区画 comp に当たる群だけのサロゲート。どの群も区画を限らなければ自分、
        当たる群が無ければ None (その区画は置き換えない)。"""
        groups = self.config.groups
        keep = [i for i, g in enumerate(groups) if g.applies(comp)]
        if len(keep) == len(groups):
            return self
        if not keep:
            return None
        config = replace_dc(self.config, groups=[groups[i] for i in keep])
        return Surrogate(config, [self.parts[i] for i in keep])


# --- 置換後の区画の型 ------------------------------------------------------------


@dataclass(frozen=True)
class Block:
    """hybrid の右辺の中の群 1 つ。at は潜在の並びの中の、この群の範囲。
    decode は (潜在, V, params) → 群のゲート (V と params を読むのは、戻し方も
    右辺が学ぶ KamNetwork だけ)。"""

    gates: list[str]
    at: slice
    decode: Callable
    rhs: Callable


def blocks_of(s: Surrogate) -> list[Block]:
    """群ごとの、潜在の範囲と decode と右辺 (群の順)。"""
    blocks, start = [], 0
    for (compressor, rhs), group in zip(s.parts, s.config.groups, strict=True):
        at = slice(start, start + group.d)
        blocks.append(Block(group.gates, at, gates_of(compressor, rhs), rhs.rhs()))
        start += group.d
    return blocks


def gates_of(compressor: Any, rhs: Any) -> Callable:
    """(潜在, V, params) → 群のゲート。右辺が戻し方も持つならそれ、無ければ圧縮器の
    decode。"""
    if isinstance(rhs, KamNetwork):
        return rhs.decode_at(compressor)
    return lambda z, v, p: compressor.decode(z)


def decoded(blocks: list[Block], z: Any, v: Any, p: Any) -> dict[str, Any]:
    """潜在 z から作り直した、群のゲートの名前 → 値。"""
    gates = {}
    for block in blocks:
        values = block.decode(z[block.at], v, p)
        for j, gate in enumerate(block.gates):
            gates[gate] = values[j]
    return gates


def surrogate_cell(s: Surrogate) -> CellType:
    """学習したものから、置換に使う区画の型を組む。"""
    labels = "_".join(group.label for group in s.config.groups)
    name = f"{s.config.cell_type.name}_{s.config.form}_surr_{labels}"
    return _sindy_cell(s, name) if s.config.form == "sindy" else _hybrid_cell(s, name)


def _sindy_cell(s: Surrogate, name: str) -> CellType:
    """膜電位も丸ごと同定した区画。params が一致する区画にだけ当てるので、
    params を受けず、初期値は学習区画のものを使う。"""
    [(compressor, rhs)], [group] = s.parts, s.config.groups
    xi, theta = jnp.asarray(rhs.xi), rhs.theta()

    def kernel(p, u, v, x):
        th = theta(v, *(x[i] for i in range(group.d)), u)
        return xi[0] @ th, xi[1:] @ th

    v0 = s.config.train_node().init[0]
    return CellType(
        name=name,
        kernel=kernel,
        param_cls=None,
        states=group.latents,
        inits=lambda _: [v0, *compressor.gate_inits],
    )


def _hybrid_cell(s: Surrogate, name: str) -> CellType:
    """群の状態を潜在に置き換え、膜電位と残りの状態を元の式で解く区画。"""
    config, cell = s.config, s.config.cell_type
    physics, latents, blocks = config.physics, config.latents, blocks_of(s)

    def kernel(p, u, v, x):
        state = decoded(blocks, x, v, p)
        for i, n in enumerate(physics):
            state[n] = x[len(latents) + i]
        dx = [block.rhs(x[block.at], v, state, p) for block in blocks]
        if physics:
            dx.append(jnp.stack([cell.derivs[n](p, v, state) for n in physics]))
        return cell.dv(p, u, v, state), jnp.concatenate(dx)

    latent_inits = [z for compressor, _ in s.parts for z in compressor.gate_inits]

    def inits(p) -> list[float]:
        v0, *states = cell.inits(p)
        return [v0, *latent_inits, *(states[cell.states.index(n)] for n in physics)]

    return CellType(
        name=name,
        kernel=kernel,
        param_cls=cell.param_cls,
        states=latents + physics,
        inits=inits,
    )


def surrogate_cost(s: Surrogate) -> OpCost:
    """置き換えた区画の 1 刻みの演算コスト。form=sindy は右辺だけ、
    hybrid は群の decode と右辺に、元の式で解く膜電位と残りの状態を足す。"""
    if s.config.form == "sindy":
        [(_, rhs)] = s.parts
        cost: OpCost = rhs.opcost()
        return cost
    cell = s.config.cell_type
    learned = total([compressor.opcost() + rhs.opcost() for compressor, rhs in s.parts])
    return learned + cell.dv_cost + total([cell.costs[n] for n in s.config.physics])


def carried_count(s: Surrogate | None, comp: Compartment) -> int:
    """区画 comp が刻みをまたいで持ち越す状態の数 (膜電位も数える)。s で置き換えて
    いれば潜在とまとめなかった状態、置き換えていなければ (s が None か、当たる群が
    無い) 元の状態。膜電位に効かない状態は、GPU のカーネルと同じく数えない。"""
    here = s.at(comp.name) if s is not None else None
    cell = comp.type if here is None else here.config.cell_type
    states = cell.states if here is None else here.config.physics
    latents = [] if here is None else here.config.latents
    if isinstance(cell, PhysicalCell):
        idle = idle_states(cell, comp.resolved_params, states)
        states = [n for n in states if n not in idle]
    return 1 + len(latents) + len(states)


# --- GPU のカーネル用の区画 ------------------------------------------------------


def surrogate_column_cell(s: Surrogate, comp: Compartment) -> ColumnCell:
    """置き換えた区画 comp を GPU 用にする。式は surrogate_cell の hybrid と同じ。"""
    here = s.at(comp.name)
    if here is None:
        raise ValueError(f"{comp.name} に当たる群が無い")
    config, cell = here.config, here.config.cell_type
    if config.form != "hybrid":
        raise NotImplementedError("GPU のカーネルは hybrid の形だけ")
    physics = config.physics
    blocks = [
        (group, _gate_columns(compressor, rhs), _on_gpu(rhs, "rhs_columns")())
        for (compressor, rhs), group in zip(here.parts, config.groups, strict=True)
    ]

    def kernel(p, u, v, carried):
        state = {}
        for group, decode, _ in blocks:
            values = decode([carried[n] for n in group.latents], v, p)
            state.update(zip(group.gates, values, strict=True))
        for n in physics:
            state[n] = carried[n]
        slopes = {}
        for group, _, rhs in blocks:
            dz = rhs([carried[n] for n in group.latents], v, state, p)
            slopes.update(zip(group.latents, dz, strict=True))
        for n in physics:
            slopes[n] = cell.derivs[n](p, v, state)
        return cell.dv(p, u, v, state), slopes

    return ColumnCell(
        states=config.latents + physics,
        inits=list(comp.init),
        params=comp.resolved_params,
        kernel=kernel,
        latent=config.latents,
        decoded=[gate for group in config.groups for gate in group.gates],
        idle=idle_states(cell, comp.resolved_params, physics),
    )


def _gate_columns(compressor: Any, rhs: Any) -> Callable:
    """gates_of の、値を配列にまとめない形。"""
    decode = _on_gpu(compressor, "decode_columns")
    if isinstance(rhs, KamNetwork):
        return rhs.decode_columns_at(compressor)
    return lambda z, v, p: decode(z)


def _on_gpu(part: Any, method: str) -> Callable:
    """学習器の、値を配列にまとめない口。持たないものは GPU のカーネルに載らない。"""
    found: Callable | None = getattr(part, method, None)
    if found is None:
        raise NotImplementedError(f"{type(part).__name__} は GPU のカーネルに載らない")
    return found


# --- 置換 ------------------------------------------------------------------------


def rejections(config: Config, net: Net, targets: Sequence[str]) -> list[str]:
    """置き換えられない理由 (空なら targets を全部置き換えられる)。"""
    if not targets:
        return ["置換する区画を名前で挙げる"]
    reasons = []
    for target in targets:
        if target not in net.names:
            reasons.append(f"{target!r}: 適用先 {net.names} に存在しない")
            continue
        comp = net.nodes[net.index(target)]
        if config.in_domain(comp):
            continue
        if comp.type.name != config.cell_type.name:
            reasons.append(
                f"{target!r}: 種類 {comp.type.name!r} ≠ 学習した種類 {config.cell!r}"
            )
        else:
            train = config.train_node()
            reasons.append(
                f"{target!r}: params が学習区画 {train.name} と違う\n"
                f"    train: {train.resolved_params}\n    node: {comp.resolved_params}"
            )
    return reasons


def replace(s: Surrogate, run: RunInput, targets: Sequence[str]) -> RunInput:
    """targets の区画の型をサロゲートに差し替えた実行入力。一部だけの置換はしない。

    群が当てる区画を限るなら、区画ごとに当たる群だけで型を組み、当たる群の無い区画は
    元のまま残す。"""
    if reasons := rejections(s.config, run.net, targets):
        raise ValueError("置き換えられない区画:\n  " + "\n  ".join(reasons))
    # 当たる群が同じ区画は、同じ型を使い回す (シミュレータが型ごとにまとめて解く)
    cells: dict[tuple[int, ...], CellType] = {}
    nodes = []
    for node in run.net.nodes:
        here = s.at(node.name) if node.name in targets else None
        if here is None:
            nodes.append(node)
            continue
        key = tuple(id(g) for g in here.config.groups)
        if key not in cells:
            cells[key] = surrogate_cell(here)
        nodes.append(Compartment(node.name, cells[key], node.params))
    return RunInput(run.dt, Net(nodes, run.net.edges), run.stim_idx, run.current)
