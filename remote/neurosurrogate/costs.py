"""1 刻みの費用: 区画 1 つの演算の回数と、細胞 1 つの持ち越す状態の数。run には書かず、API が頼まれるたびに呼ぶ。

`python -m neurosurrogate.costs '{"runs": 置き場, "model": 鍵, "comps": [区画],
"net": ネットか null}'` が、
元の区画 (original) と、組んだモデルで置き換えた区画ごと (replaced。comps の順) の演算の
回数を JSON で書く。区画の null は、どの群も区画を限らないモデルの区画 (どこでも同じ)。
どの区画を 1 つの種類とみなすかと、減らした状態の数は API が持つ
(../read/lib/kinds.ts)。
net ({"target", "comps", "replace_targets"}) を渡せば、その細胞 1 つが刻みをまたいで
持ち越す状態の数 (states) を、元のモデルと、replace_targets を置き換えた後で数える。
起こすのも API (../read/lib/python.ts)。
"""

import json
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from .physics.nets import NETS
from .store import load_model
from .surrogate.model import Surrogate, carried_count, surrogate_cost


def costs_at(s: Surrogate, comps: Sequence[str | None]) -> dict[str, Any]:
    """元の区画と、comps の区画ごとの置き換えた後の、1 刻みの演算の回数。"""
    replaced = []
    for comp in comps:
        here = s if comp is None else s.at(comp)
        if here is None:
            raise ValueError(f"{comp} に当たる群が無い")
        replaced.append(surrogate_cost(here).to_dict())
    return {"original": s.config.cell_type.opcost.to_dict(), "replaced": replaced}


def states_of(s: Surrogate, net: dict[str, Any]) -> dict[str, int]:
    """細胞 net の持ち越す状態の数の、元のモデルと置き換えた後。"""
    cell, targets = NETS[net["target"]], net["replace_targets"]
    if net.get("comps") is not None:
        cell = cell.sub(net["comps"])
    return {
        "original": sum(carried_count(None, c) for c in cell.nodes),
        "replaced": sum(
            carried_count(s if c.name in targets else None, c) for c in cell.nodes
        ),
    }


def main(header: str) -> None:
    """頼み header のモデルを組み、費用を標準出力へ書く。"""
    ask = json.loads(header)
    model = load_model(Path(ask["runs"]), ask["model"])
    net = ask.get("net")
    states = None if net is None else states_of(model, net)
    json.dump({**costs_at(model, ask["comps"]), "states": states}, sys.stdout)


if __name__ == "__main__":
    main(sys.argv[1])
