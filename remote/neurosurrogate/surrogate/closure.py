"""補正を足す右辺: dz/dt = 土台の項 + SINDy と同じ項ライブラリの補正。

土台 base は 2 つ。Galerkin の項 ("galerkin") は、潜在 z から decode したゲートを元の
ゲートの式に入れ、PCA の向きへ射影し直したもの。KAM の dψ/dt ("kam") は圧縮器も KAM。
どちらも学習しない。射影の向き projection は、PCA の向き ("pca") か、KAM と同じく各
ゲートの膜電位への効き D_i = ∂(dV/dt)/∂x_i で重み付けたもの ("current"。潜在 1 本だけ)。

補正 Ξ Θ(z, V) の Θ は SINDy と同じ項ライブラリで、Ξ は膜電位の軌道に合わせて決める
(closure_fit.py)。補正を持たない (correction が None) ものは土台の項だけの右辺。
anchor なら補正に (ψ − V) を掛け、ψ = V (落ち着いた状態) で補正が 0 になるようにする
(KAM の土台だけ。落ち着き先は KAM と同じになり、補正は発火の途中の遅れだけを直す)。
"""

from collections.abc import Callable
from dataclasses import dataclass, field, replace
from typing import Any

import jax.numpy as jnp
import numpy as np

from ..physics.cells import CELLS, OpCost, total
from ..physics.kam import KamRhs, effect
from .sindy import SINDy


@dataclass
class Closure:
    """群の右辺。components は PCA の向き (潜在 × ゲート。base が kam なら None)、
    correction は補正 (Ξ と項)。correction が None なら土台の項だけ。

    xi は学習の途中では JAX の値 (追跡される係数) を受け、学習の後は numpy で持つ。
    scale は項ごとの大きさ (学習データの上の二乗平均。anchor なら (ψ − V) も込み) で、
    xi は項をこれで割ったものに掛かる (項の桁をそろえ、学習の 1 回の動きをどの項でも
    同じ程度にする)。None なら割らない。
    describe は元の項に掛かる係数 xi / scale を書く。
    """

    cell: str
    gates: list[str]
    components: Any  # numpy、学習の途中は JAX の値、KAM の土台は None
    correction: SINDy | None
    xi: Any
    losses: dict = field(default_factory=dict)
    history: list = field(default_factory=list)  # [学習の回数, 決まった窓の損失] の並び
    projection: str = "pca"
    base: str = "galerkin"
    anchor: bool = False
    scale: Any = None

    def with_xi(self, xi: Any) -> "Closure":
        return replace(self, xi=xi)

    def rhs(self) -> Callable:
        """(z, V, 状態の名前 → 値, params) ↦ dz/dt。状態は decode したゲートを含む。"""
        base = self._galerkin() if self.base == "galerkin" else self._kam().rhs()
        if self.correction is None:
            return base
        theta, xi = self.correction.theta(), self.effective()
        if self.anchor:
            return lambda z, v, s, p: (
                base(z, v, s, p) + (z[0] - v) * (xi @ theta(*z, v))
            )
        return lambda z, v, s, p: base(z, v, s, p) + xi @ theta(*z, v)

    def _kam(self) -> KamRhs:
        return KamRhs(self.cell, self.gates)

    def _galerkin(self) -> Callable:
        """Galerkin の項。群のゲートの元の式の速さを、潜在の向きへ射影したもの。"""
        derivs, w = CELLS[self.cell].derivs, jnp.asarray(self.components)

        def rates(v, s, p):
            return jnp.stack([derivs[g](p, v, s) for g in self.gates])

        def weighted(z, v, s, p):
            d = jnp.stack([effect(self.cell, g, p, v, s) for g in self.gates])
            return jnp.atleast_1d(d @ rates(v, s, p) / (d @ w[0]))

        if self.projection == "current":
            return weighted
        return lambda z, v, s, p: w @ rates(v, s, p)

    def effective(self) -> Any:
        """元の項に掛かる係数 (xi を項の大きさで割ったもの)。"""
        xi = jnp.asarray(self.xi)
        return xi if self.scale is None else xi / jnp.asarray(self.scale)

    def describe(self) -> dict[str, Any]:
        """既定 (projection が pca、base が galerkin、anchor なし) の欄は書かない。"""
        shown: dict[str, Any] = {}
        if self.projection != "pca":
            shown["projection"] = self.projection
        if self.base != "galerkin":
            shown["base"] = self.base
        if self.anchor:
            shown["anchor"] = True
        if self.correction is None:
            return {"kind": "galerkin", **shown}
        return {
            **self.correction.describe(),
            "xi": np.asarray(self.effective()).tolist(),
            "kind": "closure",
            "losses": self.losses,
            "history": self.history,
            **shown,
        }

    def opcost(self) -> OpCost:
        """土台 (群のゲートの式と射影の積和か、KAM の右辺) に補正の項を足したもの。"""
        if self.base == "kam":
            base = self._kam().opcost()
        else:
            n_latent, n_gates = np.shape(self.components)
            products = OpCost(mul=n_latent * n_gates, pm=n_latent * n_gates)
            base = total([CELLS[self.cell].costs[g] for g in self.gates]) + products
        if self.correction is None:
            return base
        correction = replace(self.correction, xi=np.asarray(self.xi))
        anchor = OpCost(pm=1, mul=1) if self.anchor else OpCost()
        return base + correction.opcost() + anchor
