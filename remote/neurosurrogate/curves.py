"""ゲートの曲線 (定常値と時定数)。run には書かず、API が頼まれるたびに呼ぶ。

`python -m neurosurrogate.curves '[{"cell": 型, "gate": 状態, "V": [膜電位]}, ...]'`
が、頼みごとの曲線を同じ順の JSON の並びで書く。起こすのは API (../read/lib/python.ts)。
"""

import json
import sys
from typing import Any

import jax.numpy as jnp
import numpy as np

from .physics.cells import CELLS
from .physics.kam import gate_ends


def gate_curves(
    cell: str, gate: str, volts: list[float], params: Any
) -> dict[str, list]:
    """膜電位を固定したときの、ゲートの定常値 x̄(V) と時定数 τ(V) = 1/(α + β) [ms]。"""
    opening, closing = gate_ends(cell, gate, params, jnp.asarray(volts))
    speed = opening - closing
    return {
        "steady": np.asarray(opening / speed).tolist(),
        "tau": np.asarray(1.0 / speed).tolist(),
    }


def main(header: str) -> None:
    """頼みの並び header の曲線を、同じ順に標準出力へ書く。"""
    found = [
        gate_curves(g["cell"], g["gate"], g["V"], CELLS[g["cell"]].param_cls())
        for g in json.loads(header)
    ]
    json.dump(found, sys.stdout)


if __name__ == "__main__":
    main(sys.argv[1])
