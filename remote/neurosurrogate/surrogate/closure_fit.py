"""補正の学習: 置き換えたネットを窓ごとに走らせ、膜電位を元のモデルに合わせる。

各点の dz/dt に合わせる SINDy は Galerkin にほぼ落ちるので、合わせる相手を観測できる
膜電位の軌道にする。学習の入力のネットの学習に使う区画を置き換え、窓の頭を元の
モデルの状態に置いて走らせ、置き換えた区画の膜電位の二乗誤差を勾配法で下げる。
係数 Ξ は 0 (= 土台の項そのもの) から始める。learn_compressor なら PCA の向きと中心も
同じ損失で学ぶ。
"""

import logging
from collections.abc import Callable
from dataclasses import dataclass
from dataclasses import replace as replace_dc
from typing import Any

import jax
import jax.numpy as jnp
import numpy as np
import optax
import sympy as sp
import xarray as xr

from ..physics.simulate import (
    RunInput,
    gate_matrix,
    latent_names,
    layout,
    potential,
    rollout,
)
from .closure import Closure
from .compress import PCA, fill_fit_results
from .config import Config, Group
from .model import Part, Surrogate, replace
from .sindy import Roles, SINDy

_logger = logging.getLogger(__name__)

PROBE_WINDOWS = 64  # 学習の途中の損失を測る、決まった窓の本数
PROBE_EVERY = 10  # それを測る間隔 (学習の回数)
_SCALE_EVERY = 10  # 項の大きさを測る時刻の間引き

# 学ぶ係数の木: 補正の xi と、PCA の向きも学ぶなら components と mean
Theta = dict[str, Any]


def fit_closure(
    config: Config,
    group: Group,
    compressor: Any,
    data: xr.Dataset,
    *,
    library_specs: list[dict],
    projection: str,
    learn_compressor: bool,
    anchor: bool,
    window_ms: float,
    **descent: Any,
) -> Part:
    """補正を学習した (圧縮器, 右辺)。descent は勾配法の設定 (_descend)。"""
    assert config.data is not None
    targets = config.train_comps or [config.train_node().name]
    base = _start(config, group, compressor, library_specs, projection, anchor)
    gates = {t: _gates(config, group, data, t) for t in targets}
    base = replace_dc(base, scale=_term_scale(config, base, compressor, data, gates))
    init: Theta = {"xi": base.xi}
    if learn_compressor:
        init |= {"components": compressor.components, "mean": compressor.mean}

    def parts(theta: Theta) -> Part:
        """係数の木から (圧縮器, 右辺)。"""
        if not learn_compressor:
            return compressor, base.with_xi(theta["xi"])
        pca = _orthonormal(compressor, theta)
        return pca, replace_dc(base, components=pca.components, xi=theta["xi"])

    run = config.data.run_input()

    def replaced(theta: Theta) -> RunInput:
        return replace(Surrogate(config, [parts(theta)]), run, targets)

    windows = _windows(
        config, group, compressor, data, replaced(init), gates, window_ms
    )

    def voltages(theta: Theta, head: dict, current: Any) -> jnp.ndarray:
        x0 = head["states"]
        if learn_compressor:
            pca, _ = parts(theta)
            z = (head["gates"] - pca.mean) @ pca.components.T
            x0 = x0.at[windows.latents].set(z)
        trajectory = rollout(replaced(theta).net, run.stim_idx, run.dt)
        return trajectory(x0, current)[:, windows.comps]

    learned, losses, history = _descend(
        init, voltages, windows.starts, windows.currents, windows.volts, **descent
    )
    found, closure = parts(learned)
    closure = replace_dc(
        closure,
        components=None if base.components is None else np.asarray(closure.components),
        xi=np.asarray(closure.xi),
        losses=losses,
        history=history,
    )
    if learn_compressor:
        found.components, found.mean = (
            np.asarray(found.components),
            np.asarray(found.mean),
        )
        fill_fit_results(found, np.concatenate(config.train_gates(group, data)))
    return found, closure


def _gates(config: Config, group: Group, data: xr.Dataset, comp: str) -> np.ndarray:
    """学習データの区画 comp の、群のゲートの軌道 (時刻 × ゲート)。"""
    assert config.data is not None
    return gate_matrix(data, config.data.net.index(comp))[:, config.positions(group)]


def _start(
    config: Config,
    group: Group,
    compressor: Any,
    library_specs: list[dict],
    projection: str,
    anchor: bool,
) -> Closure:
    """係数 0 の補正を足した右辺。圧縮器が KAM なら土台は KAM の右辺。"""
    correction = SINDy(
        xi=np.zeros((group.d, 0)),
        targets=[sp.Symbol(n) for n in latent_names(group.d)],
        inputs=[sp.Symbol("V")],
        library_specs=library_specs,
        roles=Roles(V=group.d, g=list(range(group.d))),
    )
    kam = group.compressor == "kam"
    return Closure(
        config.cell,
        list(group.gates),
        None if kam else compressor.components,
        correction,
        np.zeros((group.d, len(correction.feature_exprs))),
        projection=projection,
        base="kam" if kam else "galerkin",
        anchor=anchor,
    )


def _term_scale(
    config: Config,
    base: Closure,
    compressor: Any,
    data: xr.Dataset,
    gates: dict[str, np.ndarray],
) -> np.ndarray:
    """補正の項を割ってそろえる、置き換える区画の学習データの上の大きさ。"""
    assert config.data is not None
    net, thin = config.data.net, slice(None, None, _SCALE_EVERY)
    return _feature_scale(
        base,
        np.concatenate(
            [np.asarray(compressor.encode(x))[thin] for x in gates.values()]
        ),
        np.concatenate([potential(data, net.index(t))[thin] for t in gates]),
    )


def _feature_scale(closure: Closure, z: np.ndarray, v: np.ndarray) -> np.ndarray:
    """補正の項ごとの大きさ (z (点 × 潜在)・v (点) の上の二乗平均の平方根)。
    anchor なら (ψ − V) を掛けた項の大きさ。0 の項は 1 にする。"""
    assert closure.correction is not None
    theta = closure.correction.theta()
    values = np.asarray(
        jax.vmap(lambda zz, vv: theta(*zz, vv))(jnp.asarray(z), jnp.asarray(v))
    )
    if closure.anchor:
        values = values * (z[:, 0] - v)[:, None]
    rms = np.sqrt(np.mean(values**2, axis=0))
    return np.where(rms > 0, rms, 1.0)


def _orthonormal(pca: PCA, theta: Theta) -> PCA:
    """学習の途中の向き (行を正規直交にする。符号は元の向きに合わせる) と中心の PCA。"""
    q, _ = jnp.linalg.qr(theta["components"].T)
    sign = jnp.sign(jnp.sum(q.T * theta["components"], axis=1, keepdims=True))
    found = PCA(
        q.T * sign,
        theta["mean"],
        pca.explained_variance_ratio,
        pca.full_explained_variance_ratio,
    )
    found.gate_inits = pca.gate_inits
    return found


@dataclass(frozen=True)
class _Windows:
    """学習の窓。starts・currents・volts は先頭の軸が窓。"""

    starts: dict[
        str, np.ndarray
    ]  # 頭の全状態 states と、置き換えた区画の元のゲート gates
    currents: np.ndarray  # 窓 × 時刻
    volts: np.ndarray  # 元のモデルの膜電位。窓 × 時刻 × 置き換えた区画
    comps: list[int]  # 置き換えた区画の番号
    latents: np.ndarray  # 置き換えた区画の潜在の、状態の並びでの列 (区画 × 潜在)


def _windows(
    config: Config,
    group: Group,
    compressor: Any,
    data: xr.Dataset,
    run: RunInput,
    gates: dict[str, np.ndarray],
    window_ms: float,
) -> _Windows:
    """学習データを、置き換えたネット run の状態の並びで、長さ window_ms の窓に切る。

    窓の頭の状態は、置き換えた区画の潜在を元のゲートの encode で、ほかを元のモデルの値で
    埋める。KAM の潜在は電流が合う ψ (matched) にする: 等価電位の平均で置くと、
    頭で膜電位の速さが飛び、テストでは起きないずれを学ぶ。
    """
    net = run.net
    comps = [net.index(t) for t in gates]
    index, _ = layout(net)
    column = {(int(c), str(v)): k for k, (c, v, _) in enumerate(index)}
    source = {
        (int(c), str(v)): k for k, (c, v, _) in enumerate(data.indexes["features"])
    }
    original = data["vars"].to_numpy()
    states = np.empty((len(original), len(index)))
    latents = np.array([[column[i, z] for z in group.latents] for i in comps])
    for columns, x in zip(latents, gates.values(), strict=True):
        states[:, columns] = compressor.encode(x)
    for name, k in column.items():
        if k not in latents:
            states[:, k] = original[:, source[name]]

    width = max(2, round(window_ms / run.dt))
    heads = np.arange(0, len(states) - width, width)
    if group.compressor == "kam":
        for [psi], i in zip(latents, comps, strict=True):
            states[heads, psi] = compressor.matched(
                gate_matrix(data, i)[heads],
                potential(data, i)[heads],
                net.nodes[i].resolved_params,
            )
    window = heads[:, None] + np.arange(width)
    return _Windows(
        starts={
            "states": states[heads],
            "gates": np.stack([x[heads] for x in gates.values()], axis=1),
        },
        currents=run.current[window],
        volts=np.stack([potential(data, i) for i in comps], axis=1)[window],
        comps=comps,
        latents=latents,
    )


def _descend(
    init: dict[str, Any],
    voltages: Callable[[Any, Any, Any], jnp.ndarray],
    starts: Any,
    currents: np.ndarray,
    targets: np.ndarray,
    *,
    steps: int,
    lr: float,
    batch: int,
    l1: float,
    clip: float,
) -> tuple[dict[str, np.ndarray], dict[str, float], list[list[float]]]:
    """係数の木 init (補正の xi と、学ぶならほかの係数) を、
    窓ごとの膜電位の二乗誤差で決める。

    voltages(係数の木, 窓の頭, 窓の注入電流) は置き換えたネットを走らせた、置き換えた
    区画の膜電位 (時刻 × 区画)。starts (窓が先頭の軸の木)・currents・targets は窓ごとの
    頭・注入電流・元のモデルの膜電位。損失は元の膜電位の分散で割り、
    xi に L1 の罰則を足す。返すのは学んだ係数の木と、学習の前後の全部の窓の損失と、
    学習の途中の損失の記録。記録は学習の前に決めた PROBE_WINDOWS 本の窓
    (全体に等間隔) で PROBE_EVERY 回ごとに測った損失で ([回数, 損失] の並び。
    0 回目 = 学習の前と、最後の回を含む。罰則を除く)、点どうしで同じ窓を比べる。
    """
    n_windows = len(currents)
    if n_windows == 0:
        raise ValueError("学習データが窓 1 つより短い")
    batch = min(batch, n_windows)
    scale = float(np.var(targets))
    starts_j = jax.tree.map(jnp.asarray, starts)
    currents_j, targets_j = jnp.asarray(currents), jnp.asarray(targets)
    run = jax.vmap(voltages, in_axes=(None, 0, 0))

    def loss_fn(params, idx):
        heads = jax.tree.map(lambda a: a[idx], starts_j)
        sim = run(params, heads, currents_j[idx])
        fit = jnp.mean((sim - targets_j[idx]) ** 2) / scale
        return fit + l1 * jnp.sum(jnp.abs(params["xi"])), fit

    optimizer = optax.chain(optax.clip_by_global_norm(clip), optax.adam(lr))

    @jax.jit
    def step(params, opt_state, key):
        idx = jax.random.choice(key, n_windows, (batch,), replace=False)
        (loss, fit), grad = jax.value_and_grad(loss_fn, has_aux=True)(params, idx)
        updates, opt_state = optimizer.update(grad, opt_state)
        return optax.apply_updates(params, updates), opt_state, loss, fit

    every = jnp.arange(n_windows)
    count = min(PROBE_WINDOWS, n_windows)
    probe = jnp.asarray(np.linspace(0, n_windows - 1, count).round().astype(int))
    probe_fit = jax.jit(lambda params: loss_fn(params, probe)[1])
    params = jax.tree.map(jnp.asarray, init)
    start_fit = float(jax.jit(loss_fn)(params, every)[1])
    opt_state = optimizer.init(params)
    key = jax.random.PRNGKey(0)
    history = [[0, float(probe_fit(params))]]
    for k in range(steps):
        key, sub = jax.random.split(key)
        params, opt_state, loss, fit = step(params, opt_state, sub)
        if (k + 1) % PROBE_EVERY == 0 or k + 1 == steps:
            history.append([k + 1, float(probe_fit(params))])
        if (k + 1) % 50 == 0:
            _logger.info(f"[closure] step {k + 1}/{steps}  loss={float(loss):.6f}")
    end_fit = float(jax.jit(loss_fn)(params, every)[1])
    if not np.isfinite(end_fit):
        raise ValueError("補正の学習が発散した (lr か窓を小さくする)")
    learned = {k: np.asarray(v) for k, v in params.items()}
    return learned, {"galerkin": start_fit, "closure": end_fit}, history
