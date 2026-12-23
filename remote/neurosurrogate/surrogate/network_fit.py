"""KAM + ネットワークの学習: 置き換えたネットを窓ごとに走らせ、膜電位を合わせる。

損失は closure_fit.py と同じ、窓の頭を元のモデルの状態に置いて走らせた膜電位の二乗誤差。
違うのは、窓を段 (stages) ごとに長くできることと、計算を C++ (native.py) で行うこと。
速さの倍率 1、ずれ 0 (= KAM そのもの) から始める。

- stages  [窓の長さ ms, 回数, 1 回の窓の本数, 学習率] の並び。
          前の段の一番良い重みから続ける
- cap     窓 1 本の損失の上限。発火が 1 発ずれた窓に全体が引きずられないようにする
- clip    窓 1 本の勾配の長さの上限
"""

import logging
from collections.abc import Callable
from typing import Any

import numpy as np
import xarray as xr

from ..physics.cells import CELLS, TraubParams
from ..physics.columns import idle_states
from ..physics.kam import KamCompressor, KamRhs
from ..physics.nets import Compartment
from ..physics.simulate import gate_matrix, potential
from .config import Config, Group
from .native import Kind, NativeNet
from .network import (
    KamNetwork,
    head_count,
    outputs,
    positive_factor,
    regated,
    weight_count,
)

_logger = logging.getLogger(__name__)

_STRIDE_MS = 5.0  # 窓の頭を取る間隔
_PROBE_WINDOWS = 256  # 途中の損失を測る、決まった窓の本数
_PROBE_EVERY = 50  # それを測る間隔 (学習の回数)
_FLOOR = 0.05  # 学習率を余弦で下げた先の、初めの値に対する割合


def fit_network(
    config: Config,
    group: Group,
    compressor: KamCompressor,
    data: xr.Dataset,
    *,
    width: int,
    regate: bool,
    stages: list[list[float]],
    cap: float,
    clip: float,
    seed: int,
) -> KamNetwork:
    """重みを学習した右辺。"""
    assert config.data is not None
    heads = head_count(group.gates, regate)
    network = KamNetwork(
        config.cell, group.gates, width, regate, _initial(width, heads, seed)
    )
    net, targets = config.data.net, sorted(config.train_nodes())
    native, carried = native_net(config, group, compressor, network, targets)
    starts = _starts(group, compressor, data, net.nodes, targets, carried, config)
    volts = np.stack([potential(data, i) for i in targets], axis=1)
    current = config.data.current()
    rng = np.random.default_rng(seed)
    weights = np.asarray(network.weights)
    losses: dict[str, float] = {}
    history: list[list[float]] = []
    done = 0
    for window_ms, steps, batch, lr in stages:
        width_steps = round(window_ms / config.data.dt)
        cut = _windows(config, starts, current, volts, width_steps)

        def measured(w, windows):
            return native.gradient(
                w, *windows, scale=1.0 / float(np.var(volts)), cap=cap, clip=clip
            )

        n = cut.count
        probe = cut.at(
            np.linspace(0, n - 1, min(_PROBE_WINDOWS, n)).round().astype(int)
        )

        def loss_of(w, probe=probe):
            found = measured(w, probe)[0]
            return float(np.mean(cap * np.tanh(found / cap) if cap > 0 else found))

        losses.setdefault("before", loss_of(weights))
        history.append([done, loss_of(weights)])
        best = (history[-1][1], weights)
        moment = np.zeros_like(weights)
        square = np.zeros_like(weights)
        for k in range(int(steps)):
            chosen = rng.integers(0, n, int(batch))
            grad = np.nan_to_num(measured(weights, cut.at(chosen))[1])
            grad = grad * min(1.0, 1.0 / (float(np.linalg.norm(grad)) + 1e-12))
            moment = 0.9 * moment + 0.1 * grad
            square = 0.999 * square + 0.001 * grad**2
            rate = lr * (_FLOOR + (1 - _FLOOR) * 0.5 * (1 + np.cos(np.pi * k / steps)))
            move = moment / (1 - 0.9 ** (k + 1))
            size = np.sqrt(square / (1 - 0.999 ** (k + 1))) + 1e-8
            weights = weights - rate * move / size
            if (k + 1) % _PROBE_EVERY == 0 or k + 1 == steps:
                history.append([done + k + 1, loss_of(weights)])
                if history[-1][1] < best[0]:
                    best = (history[-1][1], weights)
        done += int(steps)
        weights = best[1]
        _logger.info(f"[network] 窓 {window_ms} ms  loss={best[0]:.6f}")
    losses["after"] = history[-1][1] if not stages else best[0]
    if not np.isfinite(weights).all():
        raise ValueError("ネットワークの学習が発散した")
    network.weights, network.losses, network.history = weights, losses, history
    return network


def _initial(width: int, heads: int, seed: int) -> np.ndarray:
    """出力の段だけ 0 にした重み (= KAM そのもの)。"""
    rng = np.random.default_rng(seed)
    weights = np.zeros((2, weight_count(width, heads)))
    first, second = width * 3, width * (width + 1)
    weights[:, :first] = rng.normal(size=(2, first)) * 0.8
    weights[:, first : first + second] = rng.normal(size=(2, second)) / np.sqrt(width)
    return weights


def _carried(node: Compartment, cell: Any, group: Group | None) -> list[str]:
    """区画が持ち越す状態の名前。効かないものは除き、置き換えた区画は群のゲートも除く。"""
    states = [s for s in cell.states if group is None or s not in group.gates]
    idle = idle_states(cell, node.resolved_params, states)
    return [s for s in states if s not in idle]


def native_net(
    config: Config,
    group: Group,
    compressor: KamCompressor,
    network: KamNetwork,
    targets: list[int],
) -> tuple[NativeNet, list[list[str]]]:
    """学習のネットの targets を置き換えた C++ の計算と、区画ごとの持ち越す状態。"""
    assert config.data is not None
    cell, net = CELLS[config.cell], config.data.net
    kam = KamRhs(config.cell, group.gates).rhs_columns()
    order = {name: i for i, name in enumerate(cell.states)}
    n_params = len(TraubParams._fields)

    def rhs_of(carried: list[str], replaced: bool) -> Callable:
        """(重み, 区画の定数と動かない状態の値, 流入電流, [V, (ψ), 状態…]) → 微分。"""

        def rhs(w, constants, u, x):
            p = TraubParams(*constants[:n_params])
            v, rest = x[0], x[1:]
            state = {n: constants[n_params + i] for n, i in order.items()}
            slopes = []
            if replaced:
                psi, rest = rest[0], rest[1:]
                raw = outputs(w, network.width, network.heads, psi, v)
                if network.regate:
                    values = regated(compressor, psi, v, raw[1:])
                else:
                    values = compressor.decode_columns([psi])
                state.update(zip(group.gates, values, strict=True))
            state.update(zip(carried, rest, strict=True))
            if replaced:
                slopes = [kam([psi], v, state, p)[0] * positive_factor(raw[0])]
            slopes += [cell.derivs[n](p, v, state) for n in carried]
            return [cell.dv(p, u, v, state), *slopes]

        return rhs

    kinds: list[Kind] = []
    known: dict[tuple, int] = {}
    kind, weight_set, constants, carried_all = [], [], [], []
    for i, node in enumerate(net.nodes):
        replaced = i in targets
        carried = _carried(node, cell, group if replaced else None)
        key = (replaced, *carried)
        if key not in known:
            known[key] = len(kinds)
            kinds.append((rhs_of(carried, replaced), 1 + replaced + len(carried)))
        kind.append(known[key])
        params = node.resolved_params
        assert params is not None
        weight_set.append(0 if params.g_K_A > 0 else 1)  # type: ignore[attr-defined]
        constants.append([*params, *node.init[1:]])
        carried_all.append(carried)
    native = NativeNet(
        kinds,
        kind=kind,
        weight_set=weight_set,
        constants=np.array(constants, dtype=float),
        edges=[(net.index(e.src), net.index(e.dst), e.weight) for e in net.edges],
        area=np.array([n.area for n in net.nodes]),
        stim=net.index(config.data.stim),
        targets=targets,
        sets=2,
        n_weights=np.shape(network.weights)[1],
        dt=config.data.dt,
    )
    return native, carried_all


def _starts(
    group: Group,
    compressor: KamCompressor,
    data: xr.Dataset,
    nodes: list[Compartment],
    targets: list[int],
    carried: list[list[str]],
    config: Config,
) -> np.ndarray:
    """窓の頭に置く状態 (_STRIDE_MS ごと)。ψ は電流が合う値 (KamCompressor.matched)。"""
    assert config.data is not None
    thin = slice(None, None, round(_STRIDE_MS / config.data.dt))
    names, columns = config.cell_type.states, []
    for i, node in enumerate(nodes):
        volts, states = potential(data, i)[thin], gate_matrix(data, i)[thin]
        columns.append(volts)
        if i in targets:
            columns.append(compressor.matched(states, volts, node.resolved_params))
        columns += [states[:, names.index(n)] for n in carried[i]]
    return np.stack(columns, axis=1)


class _Cut:
    """学習データの窓。番号の並びから、頭・電流・目標の膜電位を取り出す。"""

    def __init__(self, heads, starts, current, volts, steps) -> None:
        self._heads, self._starts, self._steps = heads, starts, steps
        self._current, self._volts = current, volts
        self.count = len(heads)

    def at(self, chosen: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        window = self._heads[chosen][:, None] + np.arange(self._steps)
        return self._starts[chosen], self._current[window], self._volts[window]


def _windows(
    config: Config,
    starts: np.ndarray,
    current: np.ndarray,
    volts: np.ndarray,
    steps: int,
) -> _Cut:
    assert config.data is not None
    stride = round(_STRIDE_MS / config.data.dt)
    heads = np.arange(0, len(volts) - steps, stride)
    if len(heads) == 0:
        raise ValueError("学習データが窓 1 つより短い")
    return _Cut(heads, starts, current, volts, steps)
