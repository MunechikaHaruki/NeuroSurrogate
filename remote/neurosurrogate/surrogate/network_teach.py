"""KAM + ネットワークの前段の学習: 戻したゲートを、元のモデルのゲートに直に合わせる。

膜電位の軌道だけに合わせる学習 (network_fit.py) は、膜電位の誤差からゲートの遅れを
読み取れず、従うゲートを足すと発火の消える所で止まる。ここでは元のモデルの膜電位と
ほかの状態の上で ψ だけを走らせ (区画ごとに 1 本の微分方程式)、その ψ から戻した
ゲートと、それが流す電流を、元のモデルに合わせる。ネットを解かないので軽い。

損失 = ゲートの誤差²/分散 の平均 + 電流の誤差²/分散。区画の電流に入らないゲートは
数えない。窓の頭の _WARM の割合も数えない。窓 1 本の損失は _CAP で頭打ちにする。
stages は [窓の長さ ms, 回数, 1 回の窓の本数, 学習率] の並び。
"""

import logging
from dataclasses import replace
from typing import Any

import jax
import jax.numpy as jnp
import numpy as np
import xarray as xr

from ..physics.columns import idle_states
from ..physics.kam import KamCompressor
from ..physics.simulate import gate_matrix, potential
from .config import Config
from .network import KamNetwork

_logger = logging.getLogger(__name__)

_STEP_MS = 0.02  # 学習の刻み (元の波形を間引く)
_STRIDE_MS = 4.0  # 窓の頭を取る間隔
_WARM = 0.1  # 損失に数えない、窓の頭の割合
_CAP = 3.0


def teach_network(*args: Any, **stages: Any) -> KamNetwork:
    """ゲートに合わせた重みの右辺。GPU があればそこで学ぶ (窓を多く並べるため)。"""
    gpus = [device for device in jax.devices() if device.platform == "gpu"]
    with jax.default_device(gpus[0] if gpus else None):
        return _teach(*args, **stages)


def _teach(
    config: Config,
    network: KamNetwork,
    compressor: KamCompressor,
    data: xr.Dataset,
    *,
    stages: list[list[float]],
    seed: int,
) -> KamNetwork:
    assert config.data is not None
    cell, nodes = config.cell_type, config.train_nodes()
    params = [node.resolved_params for node in nodes.values()]
    thin = round(_STEP_MS / config.data.dt)
    dt = thin * config.data.dt
    volts = np.stack([potential(data, i)[::thin] for i in nodes])
    states = np.stack([gate_matrix(data, i)[::thin] for i in nodes])
    heads = np.arange(0, volts.shape[1] - 1, round(_STRIDE_MS / dt))
    lead = KamCompressor(config.cell, network.lead, compressor.params)
    starts = np.stack(
        [
            lead.matched(states[k][heads], volts[k][heads], p)
            for k, p in enumerate(params)
        ]
    )
    at = np.array([cell.states.index(g) for g in network.gates])

    def current(p, v, s):
        return cell.dv(p, 0.0, v, s)

    def flow(p, v, x):
        return current(p, v, dict(zip(cell.states, x, strict=True)))

    # 区画 × ゲートの重み: 電流に入らないゲートは 0、入るものは 1/分散
    spread = np.maximum(states[:, :, at].var(axis=1), 1e-6)
    used = np.array(
        [
            [g not in idle_states(cell, p, network.gates) for g in network.gates]
            for p in params
        ]
    )
    gate_weight = jnp.asarray(used / spread / used.sum(axis=1, keepdims=True))
    flows = [
        jax.vmap(flow, (None, 0, 0))(p, volts[k][::50], states[k][::50])
        for k, p in enumerate(params)
    ]
    flow_weight = jnp.asarray([1.0 / max(float(jnp.var(f)), 1.0) for f in flows])
    stacked = jax.tree.map(lambda *x: jnp.asarray(x), *params)
    volts_, states_ = jnp.asarray(volts), jnp.asarray(states)

    def window_loss(weights, k, head, psi, steps):
        rhs = replace(network, weights=weights)
        decode, speed = rhs.decode_columns_at(compressor), rhs.rhs_columns()
        p = jax.tree.map(lambda a: a[k], stacked)

        def step(z, row):
            v, x = row
            true = dict(zip(cell.states, x, strict=True))
            gates = decode([z], v, p)
            s = {**true, **dict(zip(network.gates, gates, strict=True))}
            gate_error = jnp.sum(gate_weight[k] * (jnp.stack(gates) - x[at]) ** 2)
            flow_error = flow_weight[k] * (current(p, v, s) - current(p, v, true)) ** 2
            slope = jnp.nan_to_num(speed([z], v, s, p)[0])
            return z + dt * slope, gate_error + flow_error

        size = states_.shape[-1]
        rows = (
            jax.lax.dynamic_slice(volts_[k], (head,), (steps,)),
            jax.lax.dynamic_slice(states_[k], (head, 0), (steps, size)),
        )
        errors = jax.lax.scan(step, psi, rows)[1]
        return _CAP * jnp.tanh(jnp.mean(errors[int(_WARM * steps) :]) / _CAP)

    rng = np.random.default_rng(seed)
    weights: Any = jnp.asarray(network.weights)
    for window_ms, count, batch, lr in stages:
        steps = round(window_ms / dt)
        usable = int(np.sum(heads < volts.shape[1] - steps))

        @jax.jit
        def gradient(w, ks, hs, zs, steps=steps):
            def mean(w):
                many = jax.vmap(window_loss, (None, 0, 0, 0, None))
                return jnp.mean(many(w, ks, hs, zs, steps))

            return jax.value_and_grad(mean)(w)

        moment, square = jnp.zeros_like(weights), jnp.zeros_like(weights)
        for i in range(int(count)):
            ks = rng.integers(0, len(params), int(batch))
            hs = rng.integers(0, usable, int(batch))
            loss, grad = gradient(weights, ks, heads[hs], starts[ks, hs])
            grad = jnp.nan_to_num(grad)
            grad = grad / jnp.maximum(1.0, jnp.linalg.norm(grad))
            moment, square = 0.9 * moment + 0.1 * grad, 0.999 * square + 0.001 * grad**2
            rate = lr * (0.05 + 0.95 * 0.5 * (1 + np.cos(np.pi * i / count)))
            size = jnp.sqrt(square / (1 - 0.999 ** (i + 1))) + 1e-8
            weights = weights - rate * moment / (1 - 0.9 ** (i + 1)) / size
        _logger.info(f"[network] 前段 窓 {window_ms} ms  loss={float(loss):.4f}")
    if not np.isfinite(np.asarray(weights)).all():
        raise ValueError("前段の学習が発散した")
    return replace(network, weights=np.asarray(weights))
