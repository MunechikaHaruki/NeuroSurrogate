"""群のゲート ↔ 潜在の圧縮器 (PCA)。

encode・decode・中身・decode の演算コストを持つ。fit の末尾で、学習
データの先頭の潜在 (置き換えた区画の初期値 gate_inits) を埋める。
"""

from collections.abc import Callable
from typing import Any

import jax.numpy as jnp
import numpy as np
from sklearn.decomposition import PCA as _SklearnPCA

from ..physics.cells import OpCost

# tanh(x) = 1 - 2 / (exp(2x) + 1)
TANH_COST = OpCost(exp=1, div=1, pm=2, mul=1)


def fill_fit_results(compressor: Any, train_gate: np.ndarray) -> None:
    """学習データ先頭の潜在 (置き換えた区画の初期値 gate_inits) を埋める。"""
    compressor.gate_inits = compressor.encode(train_gate)[0].tolist()


class PCA:
    gate_inits: list[float]

    def __init__(self, components, mean, explained_variance_ratio, full_ratio):
        self.components = components
        self.mean = mean
        self.explained_variance_ratio = explained_variance_ratio
        # 捨てた成分も含む寄与率。d が累積の飽和点に対し妥当かを見る
        self.full_explained_variance_ratio = full_ratio

    def encode(self, x: np.ndarray) -> np.ndarray:
        return np.asarray((np.asarray(x) - self.mean) @ self.components.T)

    def decode(self, z: jnp.ndarray) -> jnp.ndarray:
        return z @ jnp.asarray(self.components) + jnp.asarray(self.mean)

    def decode_columns(self, z: list) -> list:
        """潜在の値の並び → ゲートの値の並び (decode を配列にまとめずに書いたもの)。"""
        components = np.asarray(self.components)
        gates = []
        for j in range(components.shape[1]):
            value = float(self.mean[j])
            for i, zi in enumerate(z):
                value = value + zi * float(components[i, j])
            gates.append(value)
        return gates

    def describe(self) -> dict[str, Any]:
        return {
            "kind": "pca",
            "explained_variance_ratio": self.full_explained_variance_ratio.tolist(),
            "n_components": len(self.explained_variance_ratio),
            "components": np.asarray(self.components).tolist(),
            "mean": np.asarray(self.mean).tolist(),
        }

    def opcost(self) -> OpCost:
        """decode: ゲートごとに潜在数の積和と mean の加算。"""
        n_latent, n_gates = self.components.shape
        return OpCost(mul=n_latent * n_gates, pm=n_latent * n_gates)


def fit_pca(gates: np.ndarray, d: int) -> PCA:
    """全成分で 1 度 fit し、上位 d 本を採る。"""
    pca = _SklearnPCA().fit(gates)
    inst = PCA(
        components=np.asarray(pca.components_[:d]),
        mean=np.asarray(pca.mean_),
        explained_variance_ratio=np.asarray(pca.explained_variance_ratio_[:d]),
        full_ratio=np.asarray(pca.explained_variance_ratio_),
    )
    fill_fit_results(inst, gates)
    return inst


FITS: dict[str, Callable[..., Any]] = {"pca": fit_pca}
