"""置き換えたネットを、短い窓ごとに元のモデルの状態から走らせる。

長く走らせると発火の時刻のずれが積もり、膜電位の差は式の良し悪しを表さなくなる。窓の頭を
毎回元のモデルの状態に置き直し、窓の中の膜電位の差だけを見る。補正の学習
(closure_fit.py) が合わせる量と、学習に使わない入力の上で測る損失
(run.py の windows.json) は、どちらもこの窓で測る。
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any

import jax
import jax.numpy as jnp
import numpy as np
import xarray as xr

from ..physics.simulate import RunInput, gate_matrix, layout, potential, rollout
from .model import Surrogate, replace


@dataclass(frozen=True)
class Windows:
    """窓の並び。どれも先頭の軸が窓。"""

    starts: np.ndarray  # 頭の、置き換えたネットの全部の状態
    currents: np.ndarray  # 窓 × 時刻
    volts: np.ndarray  # 元のモデルの膜電位。窓 × 時刻 × 置き換えた区画
    comps: list[int]  # 置き換えた区画の番号
    column: dict[tuple[int, str], int]  # (区画の番号, 状態の名前) → starts の列


def cut_windows(
    s: Surrogate,
    run: RunInput,
    data: xr.Dataset,
    targets: Sequence[str],
    window_ms: float,
) -> Windows:
    """元のモデルの入力 run と波形 data を、長さ window_ms の窓に隙間なく切る。

    窓の頭は、置き換えた区画の潜在を元のゲートから、ほかを元のモデルの値で埋める。KAM の
    潜在は電流が合う ψ (matched) にする: 等価電位の平均で置くと、頭で膜電位の速さが
    飛び、続けて走らせるときには起きないずれが入る。
    """
    width = max(2, round(window_ms / run.dt))
    heads = np.arange(0, len(run.current) - width, width)
    if len(heads) == 0:
        raise ValueError("波形が窓 1 つより短い")
    replaced = replace(s, run, targets).net
    index, _ = layout(replaced)
    column = {(int(c), str(v)): k for k, (c, v, _) in enumerate(index)}
    source = {
        (int(c), str(v)): k for k, (c, v, _) in enumerate(data.indexes["features"])
    }
    original = data["vars"].to_numpy()[heads]
    starts = np.empty((len(heads), len(index)))
    for name, k in column.items():
        if name in source:
            starts[:, k] = original[:, source[name]]
    comps = []
    for i, node in enumerate(run.net.nodes):
        here = s.at(node.name) if node.name in targets else None
        if here is None:
            continue
        comps.append(i)
        states, v = gate_matrix(data, i)[heads], potential(data, i)[heads]
        for (compressor, _), group in zip(here.parts, here.config.groups, strict=True):
            if group.compressor == "kam":
                z = compressor.matched(states, v, node.resolved_params)[:, None]
            else:
                z = compressor.encode(states[:, here.config.positions(group)])
            starts[:, [column[i, name] for name in group.latents]] = z
    window = heads[:, None] + np.arange(width)
    volts = np.stack([potential(data, i) for i in comps], axis=1)
    return Windows(starts, run.current[window], volts[window], comps, column)


def voltages(run: RunInput, comps: list[int]) -> Callable[[Any, Any], jnp.ndarray]:
    """(窓の頭, 窓の注入電流) → 置き換えたネット run の、区画 comps の膜電位。"""
    trajectory = rollout(run.net, run.stim_idx, run.dt)
    return lambda x0, current: trajectory(x0, current)[:, jnp.asarray(comps)]


def window_loss(
    s: Surrogate,
    run: RunInput,
    data: xr.Dataset,
    targets: Sequence[str],
    window_ms: float,
) -> float:
    """窓ごとに走らせた膜電位の二乗誤差の平均。元の膜電位の分散で割る。"""
    windows = cut_windows(s, run, data, targets, window_ms)
    solve = jax.jit(jax.vmap(voltages(replace(s, run, targets), windows.comps)))
    gap = np.asarray(solve(windows.starts, windows.currents)) - windows.volts
    return float(np.mean(gap**2) / np.var(windows.volts))
