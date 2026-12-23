"""学習器の中身を、図が読む形にする。

describe_group は学習器 1 つの曲線と格子と、圧縮器と右辺に固有の中身。latents_on は
元のモデルの軌道 1 本の上の、射影した潜在と、その傾きの正解と、学習器の右辺。
どちらも値を作るだけで、置き場とファイルに書くのは run.py。
"""

from typing import Any

import jax
import jax.numpy as jnp
import numpy as np
import xarray as xr

from ..physics.simulate import gate_matrix, i_internal, latent_dataset, potential
from .config import Config, Group
from .model import Part, Surrogate, blocks_of, decoded, gates_of

_CURVE = 201  # decode の曲線の点の数
_PLANE = 61  # 等高線の格子の、軸ごとの点の数
_FIELD_V = 121  # 右辺の格子の、膜電位の点の数
_FIELD_Z = 81  # 右辺の格子の、潜在の点の数
_FIELD_STEP = 1e-3  # 元のモデルの潜在の速さを中心差分で読む刻み [ms]
# 格子の範囲を、学習データの幅に対して両側へ広げる割合。図は両側 5% しか広げないので、
# 格子の端は図の外に出る
_MARGIN = 0.1
# 学習器の中身を読む時刻の数の上限の目安。範囲と平均を読むだけなので、
# これより長い学習データは間引く
_READ_TIMES = 50_000
_CHUNK = 100_000  # 右辺を一度に評価する時刻の数 (メモリを抑える)

Range = tuple[float, float]


# --- 学習器 1 つ -----------------------------------------------------------------


def describe_group(
    config: Config, group: Group, part: Part, data: xr.Dataset | None
) -> dict[str, dict]:
    """学習器 1 つの、run の中のパス → 中身。何を持つかは学習器の種類で決まる。

    compressor/own.json と rhs/own.json は圧縮器と右辺に固有の中身で、どの学習器も持つ。
    compressor/decode.json は潜在 → ゲートの曲線 (潜在の軸ごと) と区画の型の状態の
    並びで、範囲は学習データの上の潜在、学習しない KAM は ψ の範囲。
    学習した学習器だけが、fit.json (学習に使った区画の名前) と、
    hybrid なら rhs/field.json (_rhs_field) を持つ。compressor/plane.json
    (_gate_planes) は AE だけ: PCA の等高線は軸に垂直な直線になり、
    KAM は学習データの軌道を持たない。
    """
    compressor, rhs = part
    files: dict[str, dict] = {
        "compressor/own.json": compressor.describe(),
        "rhs/own.json": rhs.describe(),
    }
    if not group.learned:
        low, high = compressor.psi_range
        center = np.array([(low + high) / 2])
        curves = _decode_curves(compressor, group, [(low, high)], center)
    else:
        assert data is not None
        data = data.isel(time=slice(None, None, 1 + data.sizes["time"] // _READ_TIMES))
        gates = config.train_gates(group, data)
        latents = np.concatenate([np.asarray(compressor.encode(x)) for x in gates])
        ranges = [_range(column) for column in latents.T]
        curves = _decode_curves(compressor, group, ranges, latents.mean(0))
        names = [node.name for _, node in sorted(config.train_nodes().items())]
        files["fit.json"] = {"comps": names}
        if group.compressor == "ae":
            files["compressor/plane.json"] = {
                "planes": _gate_planes(compressor, group, np.concatenate(gates))
            }
        if config.form == "hybrid":
            files["rhs/field.json"] = _rhs_field(config, group, part, data)
    order = config.cell_type.states
    files["compressor/decode.json"] = {
        "gates": group.gates,
        "order": order,
        "axes": curves,
    }
    return files


def _range(values: np.ndarray) -> Range:
    return float(values.min()), float(values.max())


def _padded(low: float, high: float) -> Range:
    """学習データの幅を両側へ広げる。図の端 (0 と 1) で格子が切れないよう [0, 1] には
    収めない (encoder は範囲の外の値も写せる)。"""
    pad = max(high - low, 1e-3) * _MARGIN
    return low - pad, high + pad


def _decode_curves(
    compressor: Any, group: Group, ranges: list[Range], center: np.ndarray
) -> list[dict]:
    """潜在の軸ごとに、ほかの軸を center に置いて範囲 ranges を掃いた decode の曲線。"""
    axes = []
    for k, name in enumerate(group.latents):
        grid = np.linspace(*ranges[k], _CURVE)
        z = np.tile(np.asarray(center, dtype=float), (_CURVE, 1))
        z[:, k] = grid
        gates = np.asarray(compressor.decode(jnp.asarray(z)))
        axes.append({"latent": name, "z": grid.tolist(), "gates": gates.T.tolist()})
    return axes


def _gate_planes(compressor: Any, group: Group, gates: np.ndarray) -> list[dict]:
    """群のゲート 2 本ずつの平面の上で encoder が返す潜在の格子 (等高線に使う)。

    ほかのゲートは学習データ gates (点 × ゲート) の平均に置く。
    図は縦横を同じ範囲で描くので、格子も全部のゲートを合わせた共通の範囲で作る。
    values は潜在ごとの、ys の行 × xs の列。
    """
    axis = np.linspace(*_padded(*_range(gates)), _PLANE)
    grid_x, grid_y = np.meshgrid(axis, axis)
    planes = []
    for i in range(len(group.gates)):
        for j in range(i + 1, len(group.gates)):
            x = np.tile(gates.mean(0), (grid_x.size, 1))
            x[:, i], x[:, j] = grid_x.ravel(), grid_y.ravel()
            z = np.asarray(compressor.encode(x)).reshape(_PLANE, _PLANE, group.d)
            values = [
                {"latent": name, "values": z[:, :, k].tolist()}
                for k, name in enumerate(group.latents)
            ]
            planes.append(
                {
                    "x": group.gates[i],
                    "y": group.gates[j],
                    "xs": axis.tolist(),
                    "ys": axis.tolist(),
                    "latents": values,
                }
            )
    return planes


def _rhs_field(config: Config, group: Group, part: Part, data: xr.Dataset) -> dict:
    """学習器の右辺 f(z, V) と、元のモデルの潜在の速さ g(z, V) を (V, z) の格子で読む。

    g は群のゲートを decoder の曲線の上 x = decode(z) に置き、元のゲートの式 ẋ(x, V)
    で動かしたときの潜在の速さ (encode(x ± h ẋ) の中心差分)。群に入らない状態は学習
    データの平均に、params は先頭の学習区画のものに置く。
    範囲は学習データの膜電位と潜在の幅を少し広げたもの。潜在が 2 本以上なら潜在ごとに、
    ほかの潜在を学習データの平均に置いた断面で読む。値は潜在ごとに z の行 × V の列。
    """
    compressor, rhs = part
    cell, nodes = config.cell_type, config.train_nodes()
    params = next(iter(nodes.values())).resolved_params
    states = np.concatenate([gate_matrix(data, i) for i in nodes], axis=0)
    volts = np.concatenate([potential(data, i) for i in nodes], axis=0)
    latents = np.asarray(compressor.encode(states[:, config.positions(group)]))
    mean_state = dict(zip(cell.states, states.mean(0), strict=True))
    f, gates = rhs.rhs(), gates_of(compressor, rhs)

    def learned_at(z, v):
        state = {name: jnp.asarray(value) for name, value in mean_state.items()}
        state.update(zip(group.gates, gates(z, v, params), strict=True))
        return f(z, v, state, params)

    def original_speed(x: np.ndarray, v: np.ndarray) -> np.ndarray:
        """群のゲート x (点 × ゲート) と膜電位 v での、元のゲートの式の ẋ。"""
        xs, vs = jnp.asarray(x), jnp.asarray(v)
        state = {name: jnp.full_like(vs, value) for name, value in mean_state.items()}
        state.update({gate: xs[:, j] for j, gate in enumerate(group.gates)})
        speeds = [np.asarray(cell.derivs[g](params, vs, state)) for g in group.gates]
        return np.stack(speeds, axis=1)

    learned_on = jax.jit(jax.vmap(learned_at))
    v_axis = np.linspace(*_padded(*_range(volts)), _FIELD_V)
    fields = []
    for k, name in enumerate(group.latents):
        z_axis = np.linspace(*_padded(*_range(latents[:, k])), _FIELD_Z)
        zz, vv = np.meshgrid(z_axis, v_axis, indexing="ij")
        z = np.tile(latents.mean(0), (zz.size, 1))
        z[:, k] = zz.ravel()
        v = vv.ravel()
        learned = np.asarray(learned_on(jnp.asarray(z), jnp.asarray(v)))[:, k]
        x = np.asarray(compressor.decode(jnp.asarray(z)))
        step = _FIELD_STEP * original_speed(x, v)
        ahead = np.asarray(compressor.encode(x + step))[:, k]
        behind = np.asarray(compressor.encode(x - step))[:, k]
        original = (ahead - behind) / (2 * _FIELD_STEP)
        fields.append(
            {
                "latent": name,
                "z": z_axis.tolist(),
                "learned": learned.reshape(zz.shape).tolist(),
                "original": original.reshape(zz.shape).tolist(),
            }
        )
    return {"V": v_axis.tolist(), "latents": fields}


# --- 元のモデルの軌道の上 --------------------------------------------------------


def latents_on(
    s: Surrogate, ds: xr.Dataset, comp_id: int, params: Any
) -> dict[str, xr.Dataset]:
    """元のモデルの区画 comp_id の軌道の上の、サロゲートの潜在 ([V, 潜在] の波形の形)。

    projected は各群の圧縮器で写した潜在。slope はその前進差分 (シミュレータの前進
    Euler と同じ向き。最後の時刻は nan) で、傾きの正解。predicted は学習器の右辺がその
    時刻の潜在と状態に返す dz/dt で、状態は置き換えたモデルの kernel と同じく、
    群のゲートを潜在から作り直し、残りは元のモデルの値。膜電位も同定する
    form=sindy は右辺が流入電流を読むので、傾きは出さず projected だけ。
    """
    config = s.config
    states, v = gate_matrix(ds, comp_id), potential(ds, comp_id)
    u, dt = i_internal(ds, comp_id), float(ds["time"][1] - ds["time"][0])
    encoded = [
        np.asarray(compressor.encode(states[:, config.positions(group)]))
        for (compressor, _), group in zip(s.parts, config.groups, strict=True)
    ]
    z = np.concatenate(encoded, axis=1)
    values = {"projected": z}
    if config.form == "hybrid":
        values["slope"] = np.full_like(z, np.nan)
        values["slope"][:-1] = np.diff(z, axis=0) / dt
        values["predicted"] = _predicted(s, z, v, states, params)
    return {
        name: latent_dataset(v, value, config.latents, u, comp_id, dt)
        for name, value in values.items()
    }


def _predicted(
    s: Surrogate, z: np.ndarray, v: np.ndarray, states: np.ndarray, params: Any
) -> np.ndarray:
    """時刻ごとの潜在 z と状態で、サロゲートの右辺が返す dz/dt (時刻 × 潜在)。"""
    names, blocks = s.config.cell_type.states, blocks_of(s)

    def one(zt, vt, xt):
        state = {
            **{n: xt[i] for i, n in enumerate(names)},
            **decoded(blocks, zt, vt, params),
        }
        return jnp.concatenate([b.rhs(zt[b.at], vt, state, params) for b in blocks])

    batch = jax.jit(jax.vmap(one))
    chunks = [slice(i, i + _CHUNK) for i in range(0, len(v), _CHUNK)]
    return np.concatenate([np.asarray(batch(z[c], v[c], states[c])) for c in chunks])
