"""学習器の圧縮器そのものを列に当てる (encode か decode)。run には書かず、API が
頼まれるたびに呼ぶ。

`python -m neurosurrogate.compressor '{"part": 学習器の run の置き場, "op": "encode" か
"decode", "columns": 列の数}'` が、標準入力の列 (little-endian float64。列ごとに連続。
encode なら群のゲート、decode なら潜在) を圧縮器に通し、出てきた列を JSON の並びで書く。
起こすのは API (../read/lib/python.ts) で、KAM の encode だけに使う
(PCA と、KAM の decode は API が run のファイルから計算する。../read/lib/compress.ts)。
"""

import json
import sys
from pathlib import Path
from typing import Any

import jax.numpy as jnp
import numpy as np

from .store import load_part


def applied(compressor: Any, op: str, values: np.ndarray) -> np.ndarray:
    """圧縮器の op (encode か decode) を、values (時刻 × 列) に当てたもの。"""
    if op == "encode":
        return np.asarray(compressor.encode(values))
    if op == "decode":
        return np.asarray(compressor.decode(jnp.asarray(values)))
    raise ValueError(f"op は encode か decode ({op!r})")


def main(header: str) -> None:
    """標準入力の列を頼み header の圧縮器に通し、出てきた列を標準出力へ書く。"""
    ask = json.loads(header)
    compressor, _ = load_part(Path(ask["part"]))
    raw = np.frombuffer(sys.stdin.buffer.read(), dtype="<f8")
    found = applied(compressor, ask["op"], raw.reshape(ask["columns"], -1).T)
    json.dump(found.T.tolist(), sys.stdout, allow_nan=False)


if __name__ == "__main__":
    main(sys.argv[1])
