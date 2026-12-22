"""run の置き場のファイル: 波形と学習器と JSON を書いて読み、モデルの学習器を組む。

置き場は `runs/parts/<ハッシュ>/` (学習器 1 つ)、`runs/models/<ハッシュ>/`
(学習器の並びを組んだモデル)、`runs/inputs/<鍵>/original/` (入力 1 本の元のモデル)。
どれも spec.json を持ち、学習器の spec は学習の入力を鍵で、
モデルの spec は学習器をハッシュで指す。学習データは置き場を持たず、
学習の入力の元のモデルがそれにあたる。KAM の学習器は学習しないので学習の入力を指さず、
群のゲートと区画の型だけで決まる。ファイルの形の一覧は run.py にある。
"""

import json
import math
from collections.abc import Hashable, Sequence
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import xarray as xr

from .surrogate.config import Config
from .surrogate.model import Part, Surrogate

_LEARNER = "learner.joblib"
_POINT = "0"  # 波形の点の名前。入力は電流 1 本なので点は 1 つ


# --- JSON ------------------------------------------------------------------------


def _jsonable(value: Any) -> Any:
    """JSON に書ける素の値へ。nan と inf は null にする (JSON に無い値なので)。"""
    if isinstance(value, np.generic):
        value = value.item()
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {str(k): _jsonable(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [_jsonable(v) for v in value]
    return value


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(_jsonable(value), ensure_ascii=False))


# --- 波形 ------------------------------------------------------------------------


def _write_f64(path: Path, array: np.ndarray) -> None:
    path.write_bytes(np.ascontiguousarray(array, dtype="<f8").tobytes())


def _read_f64(path: Path) -> np.ndarray:
    return np.frombuffer(path.read_bytes(), dtype="<f8")


def _comp_columns(features: Sequence[Sequence[Any]]) -> dict[int, list[int]]:
    """features の区画の番号 → その列 (並び順のまま)。"""
    columns: dict[int, list[int]] = {}
    for i, (comp, _, _) in enumerate(features):
        columns.setdefault(comp, []).append(i)
    return columns


def write_waves(
    root: Path,
    ds: xr.Dataset,
    names: dict[str, int] | None = None,
    current: bool = True,
) -> None:
    """波形を `root` へ書く。names は区画の名前 → 番号。

    current でなければ注入電流 I_ext.f64 を書かない (射影と傾きは
    waves の写しを持たない)。
    """
    features = [(int(c), str(v), bool(g)) for c, v, g in ds.indexes["features"]]
    nodes = [int(i) for i in ds["node_id"].values] if "I_internal" in ds else None
    time = ds["time"].values
    meta = {
        "t0": float(time[0]),
        "dt": float(time[1] - time[0]),
        "n": [ds.sizes["time"]],
        "features": features,
        "nodes": nodes,
        "names": names,
    }
    point = root / _POINT
    point.mkdir(parents=True)
    (root / "meta.json").write_text(json.dumps(meta))
    values = ds["vars"].to_numpy()
    for comp, columns in _comp_columns(features).items():
        _write_f64(point / f"comp{comp}.f64", values[:, columns].T)
    if current:
        _write_f64(point / "I_ext.f64", ds["I_ext"].to_numpy())
    if nodes is not None:
        _write_f64(point / "I_internal.f64", ds["I_internal"].to_numpy().T)


def read_waves(root: Path) -> xr.Dataset:
    """`write_waves` の逆 (注入電流を持つ waves/ だけ)。"""
    meta = json.loads((root / "meta.json").read_text())
    features, nodes, [n] = meta["features"], meta["nodes"], meta["n"]
    point = root / _POINT
    values = np.empty((n, len(features)), dtype=np.float64)
    for comp, columns in _comp_columns(features).items():
        raw = _read_f64(point / f"comp{comp}.f64")
        values[:, columns] = raw.reshape(len(columns), n).T
    index = pd.MultiIndex.from_tuples(
        [tuple(f) for f in features], names=("comp_id", "variable", "gate")
    )
    data: dict[str, Any] = {
        "vars": (("time", "features"), values),
        "I_ext": (("time",), _read_f64(point / "I_ext.f64")),
    }
    coords: dict[Hashable, Any] = {
        "time": meta["t0"] + np.arange(n) * meta["dt"],
        **xr.Coordinates.from_pandas_multiindex(index, "features"),
    }
    if nodes is not None:
        raw = _read_f64(point / "I_internal.f64")
        data["I_internal"] = (("time", "node_id"), raw.reshape(len(nodes), n).T)
        coords["node_id"] = nodes
    return xr.Dataset(data, coords=coords)


# --- 学習器とモデル --------------------------------------------------------------


def _spec(root: Path) -> dict:
    spec: dict = json.loads((root / "spec.json").read_text())
    return spec


def _train_root(runs: Path, part: dict) -> Path | None:
    """学習器の spec が指す学習の入力の、元のモデルの run (学習しない KAM は None)。"""
    return runs / "inputs" / part["input"] / "original" if "input" in part else None


def train_waves(runs: Path, part: dict) -> xr.Dataset | None:
    """学習器の spec の学習データ。"""
    root = _train_root(runs, part)
    return None if root is None else read_waves(root / "waves")


def part_config(runs: Path, part: dict) -> Config:
    """学習器の spec を群 1 つの設定にする。学習データの電流は学習の入力から引く。"""
    root = _train_root(runs, part)
    return Config.from_dict(
        {
            "cell": part["cell"],
            "form": part["form"],
            "data": None if root is None else _spec(root)["input"]["spec"],
            "groups": [part["group"]],
            "train_comps": part.get("train_comps"),
        }
    )


def save_part(root: Path, part: Part) -> None:
    joblib.dump(part, root / _LEARNER)


def load_part(root: Path) -> Part:
    """学習器の run の (圧縮器, 右辺)。"""
    part: Part = joblib.load(root / _LEARNER)
    return part


def assemble(runs: Path, model: dict) -> Surrogate:
    """モデルの spec が並べた学習器を読み、サロゲートに組む。

    学習器は同じ区画の型・形で、同じ学習の入力で学習したもの
    (KAM は学習の入力を持たない) に限る。モデルの spec が群ごとに当てる区画
    comps を持てば、学習器は学習区画が違ってよく (区画のゲートの組ごとの群)、
    持たなければ学習区画もそろえる。
    """
    roots = [runs / "parts" / key for key in model["parts"]]
    parts = [_spec(root) for root in roots]
    kinds = {(p["cell"], p["form"]) for p in parts}
    if kinds != {(model["cell"], model["form"])}:
        raise ValueError(f"学習器の区画の型・形がそろわない: {kinds}")
    comps = model.get("comps")
    if comps is not None and len(comps) != len(parts):
        raise ValueError("comps は学習器と同じ数だけ並べる")
    trained = {
        (p.get("input"), None if comps else tuple(p.get("train_comps") or ()))
        for p in parts
    }
    if len(trained) > 1:
        raise ValueError("学習器の学習の入力・学習区画がそろわない")
    groups = [
        {**p["group"], "comps": comps[i] if comps else None}
        for i, p in enumerate(parts)
    ]
    base = part_config(runs, parts[0]).to_dict()
    config = Config.from_dict({**base, "groups": groups})
    return Surrogate(config, [load_part(root) for root in roots])


def load_model(runs: Path, key: str) -> Surrogate:
    """`runs/models/<key>/` のモデルを組む。"""
    return assemble(runs, _spec(runs / "models" / key))
