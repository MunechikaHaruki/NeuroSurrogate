"""ネットを解くシミュレータと、波形 (xarray) の形と、入力の記述 (SimSpec)。

シミュレータは前進 Euler (JAX) の simulate。

波形の Dataset は vars (time × features) と I_ext、I_internal を持つ。features は
(comp_id, variable, gate) の MultiIndex で、gate=False が電位。並びは全区画の電位の
あとに、区画ごとの状態が続く。
"""

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Self

import jax
import jax.numpy as jnp
import numpy as np
import pandas as pd
import xarray as xr

from .currents import CURRENTS, PARAM_UNITS
from .nets import NETS, Net

# --- 実行入力 --------------------------------------------------------------------


@dataclass
class RunInput:
    """解く対象: ネット、刻み、注入する区画、注入電流密度 [μA/cm^2]。"""

    dt: float
    net: Net
    stim_idx: int
    current: np.ndarray


def _laplacian(net: Net) -> np.ndarray:
    """V @ L が各区画への流入電流 [μA] になる対称ラプラシアン。"""
    n = len(net.nodes)
    g = np.zeros((n, n), dtype=np.float64)
    for e in net.edges:
        i, j = net.index(e.src), net.index(e.dst)
        g[i, j] = g[j, i] = e.weight
    return g - np.diag(np.sum(g, axis=1))


def _areas(net: Net) -> np.ndarray:
    return np.array([c.area for c in net.nodes])


def coupling(net: Net) -> tuple[np.ndarray, np.ndarray]:
    """区画どうしのラプラシアンと区画の面積 (流入電流 = V @ L / 面積)。"""
    return _laplacian(net), _areas(net)


@dataclass(frozen=True)
class _Batch:
    """同じ型の区画をまとめて vmap で解く単位。"""

    kernel: Any
    n_state: int
    indices: np.ndarray
    params: Any  # 区画ごとの params を束ねた NamedTuple (param_cls が無ければ None)


def _batches(net: Net) -> list[_Batch]:
    buckets: dict[str, list[int]] = {}
    for i, comp in enumerate(net.nodes):
        buckets.setdefault(comp.type.name, []).append(i)
    batches = []
    for indices in buckets.values():
        comps = [net.nodes[i] for i in indices]
        cell = comps[0].type
        params = None
        if cell.param_cls is not None:
            params = jax.tree.map(
                lambda *xs: jnp.asarray(xs), *[c.resolved_params for c in comps]
            )
        batches.append(
            _Batch(cell.kernel, len(cell.states), np.array(indices, np.int32), params)
        )
    return batches


def layout(net: Net) -> tuple[pd.MultiIndex, np.ndarray]:
    """features の座標と初期値。全区画の電位のあとに、区画ごとの状態が続く。"""
    features = [(i, "V", False) for i in range(len(net.nodes))]
    inits = [comp.init for comp in net.nodes]
    values = [init[0] for init in inits]
    for i, (comp, init) in enumerate(zip(net.nodes, inits, strict=True)):
        features.extend((i, name, True) for name in comp.type.states)
        values.extend(init[1:])
    index = pd.MultiIndex.from_tuples(features, names=("comp_id", "variable", "gate"))
    return index, np.array(values, dtype=np.float64)


def _state_offsets(net: Net) -> np.ndarray:
    """区画ごとの状態の開始位置 (並びは layout と同じ。初期値は作らない)。"""
    counts = [len(comp.type.states) for comp in net.nodes]
    return len(counts) + np.cumsum([0, *counts[:-1]], dtype=np.int32)


def _deriv(laplacian, areas, stim_idx, offsets, batches):
    """状態 x と注入電流 u_t から dx/dt を返す関数。"""
    n = laplacian.shape[0]

    def deriv(x, u_t):
        v = x[:n]
        # kernel は電流密度を受ける: coupling を面積で割り、密度の注入を足す
        i_in = (v @ laplacian / areas).at[stim_idx].add(u_t)
        dx = jnp.zeros_like(x)
        for g in batches:
            idx = g.indices
            state_idx = offsets[idx][:, None] + np.arange(g.n_state)
            in_axes = (None if g.params is None else 0, 0, 0, 0)
            dv, ds = jax.vmap(g.kernel, in_axes=in_axes)(
                g.params, i_in[idx], v[idx], x[state_idx]
            )
            dx = dx.at[idx].set(dv)
            if g.n_state > 0:
                dx = dx.at[state_idx.ravel()].set(ds.ravel())
        return dx

    return deriv


def rollout(net: Net, stim_idx: Any, dt: float) -> Callable[[Any, Any], jnp.ndarray]:
    """前進 Euler を、微分できる形 (jnp のまま返す関数) で組む。

    返すのは (初期値, 注入電流) → 軌道 (時刻 × features、並びは layout)。区画の式が
    閉じ込めた値 (学習中の係数など) も JAX の変換を通る。初期値は作らないので、
    変換の中で組んでよい。
    """
    offsets = _state_offsets(net)
    deriv = _deriv(_laplacian(net), _areas(net), stim_idx, offsets, _batches(net))

    def run(x0, current):
        def step(x, u_t):
            return x + deriv(x, u_t) * dt, x

        final, history = jax.lax.scan(step, jnp.asarray(x0), jnp.asarray(current)[:-1])
        return jnp.concatenate([history, final[None]], axis=0)

    return run


def simulate(run: RunInput) -> xr.Dataset:
    """前進 Euler で解いた波形。"""
    index, init = layout(run.net)
    trajectory = rollout(run.net, run.stim_idx, run.dt)
    laplacian, areas = _laplacian(run.net), _areas(run.net)
    raw = np.array(trajectory(init, run.current))
    ds = waves_dataset(raw, run.current, index, run.dt)
    i_ext = np.zeros((len(run.current), len(run.net.nodes)), dtype=np.float64)
    i_ext[:, run.stim_idx] = run.current
    # シミュレータと同じ組み立て (coupling を面積で割って密度へ)
    i_internal = potential_matrix(ds) @ laplacian / areas + i_ext
    ds["I_internal"] = xr.DataArray(
        i_internal,
        coords={"time": ds.time, "node_id": np.arange(i_internal.shape[1])},
        dims=["time", "node_id"],
    )
    return ds


# --- 波形の形 -------------------------------------------------------------------


def latent_names(n: int, start: int = 0) -> list[str]:
    """潜在変数の名前 z1..zN (start で番号をずらす)。"""
    return [f"z{start + i + 1}" for i in range(n)]


def waves_dataset(raw, current, index: pd.MultiIndex, dt: float) -> xr.Dataset:
    return xr.Dataset(
        {"vars": (("time", "features"), raw), "I_ext": (("time"), current)},
        coords={
            "time": np.arange(len(current)) * dt,
            **xr.Coordinates.from_pandas_multiindex(index, "features"),
        },
    )


def latent_dataset(
    v: np.ndarray,
    latent: np.ndarray,
    names: list[str],
    u: np.ndarray,
    comp_id: int,
    dt: float,
) -> xr.Dataset:
    """1 区画の [V, 潜在] と流入電流 u の Dataset。names は潜在の名前。"""
    n = latent.shape[1]
    index = pd.MultiIndex.from_arrays(
        [[comp_id] * (n + 1), ["V", *names], [False] + [True] * n],
        names=("comp_id", "variable", "gate"),
    )
    raw = np.concatenate((v.reshape(-1, 1), latent), axis=1)
    return waves_dataset(raw, u, index, dt)


def times(ds: xr.Dataset) -> np.ndarray:
    return ds["time"].values


def potential(ds: xr.Dataset, comp_id: int) -> np.ndarray:
    return ds["vars"].sel(gate=False, comp_id=comp_id).to_numpy().squeeze()


def gate_matrix(ds: xr.Dataset, comp_id: int) -> np.ndarray:
    """区画の状態 (time × 状態)。並びは型の states。"""
    return ds["vars"].sel(gate=True, comp_id=comp_id).to_numpy()


def potential_matrix(ds: xr.Dataset) -> np.ndarray:
    """全区画の電位 (time × 区画)。"""
    return ds["vars"].sel(gate=False).sortby("comp_id").to_numpy()


def i_internal(ds: xr.Dataset, comp_id: int) -> np.ndarray:
    return ds["I_internal"].sel(node_id=comp_id).to_numpy()


# --- 入力の記述 ------------------------------------------------------------------


@dataclass(frozen=True, kw_only=True)
class SimSpec:
    """1 回のシミュレーション: 適用先 × 電流。これだけで波形が決まる。"""

    target: str
    current_type: str
    dt: float
    current_params: dict = field(default_factory=dict)
    stim: str = "soma"  # 注入する区画の名前
    comps: list[str] | None = None  # 適用先から抜き出す区画 (None なら全部)

    def to_dict(self) -> dict:
        return {
            "target": self.target,
            "current_type": self.current_type,
            "dt": self.dt,
            "current_params": self.current_params,
            "stim": self.stim,
            **({"comps": self.comps} if self.comps is not None else {}),
        }

    @classmethod
    def from_dict(cls, d: dict) -> Self:
        return cls(
            target=str(d["target"]),
            current_type=str(d["current_type"]),
            dt=float(d["dt"]),
            current_params=dict(d.get("current_params") or {}),
            stim=str(d.get("stim", "soma")),
            comps=[str(c) for c in d["comps"]] if d.get("comps") is not None else None,
        )

    @property
    def net(self) -> Net:
        net = NETS[self.target]
        return net if self.comps is None else net.sub(self.comps)

    def current(self) -> np.ndarray:
        return CURRENTS[self.current_type](**self.current_params)(self.dt)

    def run_input(self) -> RunInput:
        return RunInput(self.dt, self.net, self.net.index(self.stim), self.current())

    @property
    def units(self) -> dict[str, str]:
        """電流パラメータの名前 → 単位 (単位を知っているものだけ)。"""
        return {k: PARAM_UNITS[k] for k in self.current_params if k in PARAM_UNITS}
