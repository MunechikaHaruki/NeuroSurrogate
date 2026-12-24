"""KAM + ネットワークの学習: 置き換えたネットを窓ごとに走らせ、膜電位を合わせる。

損失は closure_fit.py と同じ、窓の頭を元のモデルの状態に置いて走らせた膜電位の二乗誤差。
違うのは、窓を段 (stages) ごとに長くできることと、計算を C++ (native.py) で行うこと。
速さの倍率 1、ずれ 0 (= KAM そのもの) から始める。従うゲート (follow) だけは、
V にほぼ追いつく所 (_NEAR) から始める。

- teach   前段 (network_teach.py) の段の並び。省けば前段は無い。
          losses の before は、前段があればその後の値
- stages  [窓の長さ ms, 回数, 1 回の窓の本数, 学習率] の並び。
          前の段の一番良い重みから続ける
- cap     窓 1 本の損失の上限。発火が 1 発ずれた窓に全体が引きずられないようにする
- clip    窓 1 本の勾配の長さの上限
"""

import logging
from typing import Any

import numpy as np
import xarray as xr

from ..physics.kam import KamCompressor, KamRhs
from ..physics.nets import Compartment
from ..physics.simulate import gate_matrix, potential
from .config import Config, Group
from .native import NativeNet, replaced_net
from .network import (
    KamNetwork,
    head_count,
    outputs,
    positive_factor,
    regated,
    weight_count,
)
from .network_teach import teach_network

_logger = logging.getLogger(__name__)

_STRIDE_MS = 5.0  # 窓の頭を取る間隔
_PROBE_WINDOWS = 256  # 途中の損失を測る、決まった窓の本数
_PROBE_EVERY = 50  # それを測る間隔 (学習の回数)
_NEAR = -2.0  # 従うゲートの N_g の初めの値 (V からの離れが ψ の e^-2 倍)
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
    follow: list[str] | None = None,
    teach: list[list[float]] | None = None,
) -> KamNetwork:
    """重みを学習した右辺。"""
    assert config.data is not None
    heads = head_count(group.gates, regate)
    follows = tuple(follow or ())
    if follows and not (regate and set(follows) < set(group.gates)):
        raise ValueError("従うゲートは群の一部で、戻し方も学ぶ (regate) ときだけ")
    initial = _initial(width, heads, seed)
    for g in follows:
        # 出力の段の、ゲート g の切片
        row = 1 + group.gates.index(g)
        initial[:, weight_count(width, row + 1) - 1] = _NEAR
    network = KamNetwork(
        config.cell, group.gates, width, regate, initial, follow=follows
    )
    if teach:
        network = teach_network(
            config, network, compressor, data, stages=teach, seed=seed
        )
    net, targets = config.data.net, sorted(config.train_nodes())
    native, carried = native_net(config, group, compressor, network, targets)
    lead = KamCompressor(config.cell, network.lead, compressor.params)
    starts = _starts(group, lead, data, net.nodes, targets, carried, config)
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


def native_net(
    config: Config,
    group: Group,
    compressor: KamCompressor,
    network: KamNetwork,
    targets: list[int],
) -> tuple[NativeNet, list[list[str]]]:
    """学習のネットの targets を置き換えた C++ の計算と、区画ごとの持ち越す状態。
    重みは、A を持つ区画と持たない区画の 2 組。"""
    assert config.data is not None
    kam = KamRhs(config.cell, network.lead).rhs_columns()

    def part(w: Any, z: list, v: Any) -> tuple[list, Any]:
        raw = outputs(w, network.width, network.heads, z[0], v)
        if network.regate:
            values = regated(compressor, z[0], v, raw[1:])
        else:
            values = compressor.decode_columns(z)
        factor = positive_factor(raw[0])
        return values, lambda state, p: [kam(z, v, state, p)[0] * factor]

    return replaced_net(
        config,
        group,
        part,
        targets,
        weight_set=[
            0 if node.resolved_params.g_K_A > 0 else 1  # type: ignore[union-attr]
            for node in config.data.net.nodes
        ],
        n_weights=np.shape(network.weights)[1],
    )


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
