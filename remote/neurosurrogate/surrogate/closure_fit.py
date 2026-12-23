"""補正の学習: 置き換えたネットを窓ごとに走らせ、膜電位を元のモデルに合わせる。

各点の dz/dt に合わせる SINDy は Galerkin にほぼ落ちるので、合わせる相手を観測できる
膜電位の軌道にする。学習の入力のネットの学習に使う区画を置き換え、窓 (windows.py) の頭を
元のモデルの状態に置いて走らせ、置き換えた区画の膜電位の二乗誤差を勾配法で下げる。
係数 Ξ は 0 (= 土台の項そのもの) から始める。1 刻みずつの計算なので、損失と勾配は
C++ (native.py) で求める。
"""

import logging
from collections.abc import Callable
from dataclasses import replace as replace_dc
from functools import partial
from typing import Any

import jax
import jax.numpy as jnp
import numpy as np
import optax
import sympy as sp
import xarray as xr

from ..physics.simulate import gate_matrix, latent_names, potential
from .closure import Closure
from .config import Config, Group
from .model import Surrogate
from .native import DIVERGED, replaced_net
from .sindy import Roles, SINDy
from .windows import Windows, cut_windows

_logger = logging.getLogger(__name__)

PROBE_WINDOWS = 64  # 学習の途中の損失を測る、決まった窓の本数
PROBE_EVERY = 10  # それを測る間隔 (学習の回数)
_SCALE_EVERY = 10  # 項の大きさを測る時刻の間引き

# (係数, 窓の番号) → (損失の平均, 係数での勾配)
Gradient = Callable[[np.ndarray, np.ndarray], tuple[float, np.ndarray]]


def fit_closure(
    config: Config,
    group: Group,
    compressor: Any,
    data: xr.Dataset,
    *,
    library_specs: list[dict],
    window_ms: float,
    **descent: Any,
) -> Closure:
    """補正を学習した右辺。descent は勾配法の設定 (_descend)。"""
    assert config.data is not None
    targets = config.train_comps or [config.train_node().name]
    base = _start(config, group, compressor, data, library_specs, targets)
    start = Surrogate(config, [(compressor, base)])
    run = config.data.run_input()
    windows = cut_windows(start, run, data, targets, window_ms)
    xi, losses, history = _descend(
        np.asarray(base.xi),
        closure_gradient(config, group, compressor, base, windows),
        len(windows.currents),
        **descent,
    )
    return replace_dc(base, xi=xi, losses=losses, history=history)


def closure_gradient(
    config: Config, group: Group, compressor: Any, base: Closure, windows: Windows
) -> Gradient:
    """窓ごとの膜電位の二乗誤差 (元の膜電位の分散で割る) と、係数での勾配。
    発散した窓が 1 つでもあれば損失は nan で、勾配は残りの窓だけのもの。"""
    assert config.data is not None
    shape = np.shape(base.xi)

    def part(w, z, v):
        rows = [w[i * shape[1] : (i + 1) * shape[1]] for i in range(shape[0])]
        return compressor.decode_columns(z), partial(
            base.with_xi(rows).rhs_columns(), z, v
        )

    nodes = config.data.net.nodes
    native, carried = replaced_net(
        config,
        group,
        part,
        windows.comps,
        weight_set=[0] * len(nodes),
        n_weights=shape[0] * shape[1],
    )
    columns = []
    for i, names in enumerate(carried):
        latents = group.latents if i in windows.comps else []
        columns += [windows.column[i, name] for name in ["V", *latents, *names]]
    starts = windows.starts[:, columns]
    scale = 1.0 / float(np.var(windows.volts))

    def gradient(xi: np.ndarray, idx: np.ndarray) -> tuple[float, np.ndarray]:
        losses, grad = native.gradient(
            np.reshape(xi, (1, -1)),
            starts[idx],
            windows.currents[idx],
            windows.volts[idx],
            scale=scale,
            cap=0,
            clip=0,
        )
        diverged = bool((losses >= DIVERGED).any())
        loss = np.nan if diverged else float(np.mean(losses))
        return loss, grad.reshape(shape)

    return gradient


def _start(
    config: Config,
    group: Group,
    compressor: Any,
    data: xr.Dataset,
    library_specs: list[dict],
    targets: list[str],
) -> Closure:
    """係数 0 の補正を足した右辺。圧縮器が KAM なら土台は KAM の右辺。

    補正の項は、置き換える区画の学習データの上の大きさ (二乗平均の平方根) で割って
    そろえる。土台が KAM なら (ψ − V) を掛けた項の大きさ。0 の項は割らない。"""
    assert config.data is not None
    correction = SINDy(
        xi=np.zeros((group.d, 0)),
        targets=[sp.Symbol(n) for n in latent_names(group.d)],
        inputs=[sp.Symbol("V")],
        library_specs=library_specs,
        roles=Roles(V=group.d, g=list(range(group.d))),
    )
    kam = group.compressor == "kam"
    net, thin = config.data.net, slice(None, None, _SCALE_EVERY)
    nodes = [net.index(t) for t in targets]
    gates = [gate_matrix(data, i)[thin][:, config.positions(group)] for i in nodes]
    z = np.concatenate([np.asarray(compressor.encode(x)) for x in gates])
    v = np.concatenate([potential(data, i)[thin] for i in nodes])
    theta = correction.theta()
    values = np.asarray(
        jax.vmap(lambda zz, vv: theta(*zz, vv))(jnp.asarray(z), jnp.asarray(v))
    )
    if kam:
        values = values * (z[:, 0] - v)[:, None]
    rms = np.sqrt(np.mean(values**2, axis=0))
    return Closure(
        config.cell,
        list(group.gates),
        None if kam else np.asarray(compressor.components),
        correction,
        xi=np.zeros((group.d, len(correction.feature_exprs))),
        scale=np.where(rms > 0, rms, 1.0),
    )


def _descend(
    init: np.ndarray,
    gradient: Gradient,
    n_windows: int,
    *,
    steps: int,
    lr: float,
    batch: int,
    clip: float,
    seed: int,
) -> tuple[np.ndarray, dict[str, float], list[list[float]]]:
    """補正の係数を、窓ごとの膜電位の二乗誤差 gradient で決める。

    seed は 1 回ごとに使う窓 batch 本の選び方を決める。
    返すのは学んだ係数と、学習の前後の全部の窓の損失と、学習の途中の損失の記録。
    記録は学習の前に決めた PROBE_WINDOWS 本の窓 (全体に等間隔) で PROBE_EVERY 回ごとに
    測った損失で ([回数, 損失] の並び。0 回目 = 学習の前と、最後の回を含む)、
    点どうしで同じ窓を比べる。
    """
    batch = min(batch, n_windows)
    optimizer = optax.chain(optax.clip_by_global_norm(clip), optax.adam(lr))
    update = jax.jit(optimizer.update)
    choose = jax.jit(
        lambda key: jax.random.choice(key, n_windows, (batch,), replace=False)
    )
    every = np.arange(n_windows)
    count = min(PROBE_WINDOWS, n_windows)
    probe = np.linspace(0, n_windows - 1, count).round().astype(int)
    xi = np.asarray(init, dtype=float)
    before = gradient(xi, every)[0]
    opt_state = optimizer.init(jnp.asarray(xi))
    key = jax.random.PRNGKey(seed)
    history = [[0, gradient(xi, probe)[0]]]
    for k in range(steps):
        key, sub = jax.random.split(key)
        loss, grad = gradient(xi, np.asarray(choose(sub)))
        move, opt_state = update(jnp.asarray(grad), opt_state)
        xi = xi + np.asarray(move)
        if (k + 1) % PROBE_EVERY == 0 or k + 1 == steps:
            history.append([k + 1, gradient(xi, probe)[0]])
        if (k + 1) % 50 == 0:
            _logger.info(f"[closure] step {k + 1}/{steps}  loss={loss:.6f}")
    after = gradient(xi, every)[0]
    if not np.isfinite(after):
        raise ValueError("補正の学習が発散した (lr か窓を小さくする)")
    return xi, {"before": before, "after": after}, history
