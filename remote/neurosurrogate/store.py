"""run の置き場の学習器とモデル: 学習器を書いて読み、モデルの学習器を組む。

置き場は `runs/parts/<ハッシュ>/` (学習器 1 つ) と `runs/models/<ハッシュ>/` (学習器の
並びを組んだモデル)。どれも spec.json を持ち、学習器の spec は学習の入力を鍵で、モデルの
spec は学習器をハッシュで指す。学習データは学習の入力の元のモデル
`runs/inputs/<鍵>/original/` (単発の入力なので点は 1 つ)。KAM の学習器は学習しないので
学習の入力を指さず、群のゲートと区画の型だけで決まる。
"""

import json
from pathlib import Path
from typing import Any

import joblib

from .surrogate.model import Config, Surrogate

PART_FILE = "learner.joblib"


def _spec(runs: Path, top: str, key: str) -> dict:
    spec: dict = json.loads((runs / top / key / "spec.json").read_text())
    return spec


def train_root(runs: Path, key: str) -> Path:
    """学習の入力 `key` の元のモデルの run (学習データ)。"""
    return runs / "inputs" / key / "original"


def _train_data(runs: Path, key: str) -> dict:
    """学習の入力 `key` の電流 (SimSpec の dict)。単発の入力なので点は 1 つ。"""
    spec: dict = json.loads((train_root(runs, key) / "spec.json").read_text())
    data: dict = spec["input"]["spec"]
    return data


def part_config(runs: Path, part: dict) -> Config:
    """学習器の spec を群 1 つの設定にする。

    学習データの電流は指す学習の入力から (学習しない KAM は持たない)。
    """
    data = _train_data(runs, part["input"]) if "input" in part else None
    return Config.from_dict(
        {
            "cell": part["cell"],
            "form": part["form"],
            "data": data,
            "groups": [part["group"]],
            "train_comps": part.get("train_comps"),
        }
    )


def save_part(folder: Path, part: tuple[Any, Any]) -> None:
    joblib.dump(part, folder / PART_FILE)


def assemble(runs: Path, model: dict) -> Surrogate:
    """モデルの spec が並べた学習器を読み、サロゲートに組む。

    学習器は同じ区画の型・形で、同じ学習の入力で学習したもの (KAM は学習の入力を持たない)
    に限る。モデルの spec が群ごとに当てる区画 comps を持てば、学習器は学習区画が違って
    よく (区画のゲートの組ごとの群)、持たなければ学習区画もそろえる。
    """
    parts = [_spec(runs, "parts", key) for key in model["parts"]]
    kinds = {(p["cell"], p["form"]) for p in parts}
    if kinds != {(model["cell"], model["form"])}:
        raise ValueError(f"学習器の区画の型・形がそろわない: {kinds}")
    comps = model.get("comps")
    if comps is not None and len(comps) != len(parts):
        raise ValueError("comps は学習器と同じ数だけ並べる")
    keys = {
        (p.get("input"), None if comps else tuple(p.get("train_comps") or ())) for p in parts
    }
    if len(keys) > 1:
        raise ValueError("学習器の学習の入力・学習区画がそろわない")
    base = part_config(runs, parts[0])
    config = Config.from_dict(
        {
            **base.to_dict(),
            "groups": [
                {**p["group"], "comps": comps[i] if comps else None}
                for i, p in enumerate(parts)
            ],
        }
    )
    learned = [joblib.load(runs / "parts" / key / PART_FILE) for key in model["parts"]]
    return Surrogate(config, learned)


def load_model(runs: Path, key: str) -> Surrogate:
    """`runs/models/<key>/` のモデルを組む。"""
    return assemble(runs, _spec(runs, "models", key))
