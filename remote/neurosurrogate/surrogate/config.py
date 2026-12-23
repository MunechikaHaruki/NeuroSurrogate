"""サロゲートの設定: 区画の状態のどの群を、何で圧縮し、何で時間発展させるか。

設定 (Config) は群 (Group) のリストで、群ごとに圧縮器と右辺を持つ。
群に入らなかった状態は元のモデルの式のまま解く (hybrid)。
form="sindy" は膜電位も含めて丸ごと同定する。組めない組み合わせは、
ここで作るときに弾く。
"""

from dataclasses import dataclass, field

import numpy as np
import xarray as xr

from ..physics.cells import CELLS, PhysicalCell
from ..physics.nets import Compartment, Net
from ..physics.simulate import SimSpec, gate_matrix, latent_names


@dataclass(frozen=True)
class Group:
    """1 つの群: 圧縮する状態と、圧縮器と右辺。params は各 fit 関数の引数へ展開する。"""

    gates: list[str]
    # "pca" | "ae" | "kam" (KAM 縮約。rhs は "kam" か、補正を足す "closure")
    compressor: str
    d: int  # 潜在次元
    # "sindy" | "ude" | "kam" | "galerkin" (z から戻したゲートの式の射影) | "closure"
    # (Galerkin か KAM に補正を足したもの)
    rhs: str = "sindy"
    compressor_params: dict = field(default_factory=dict)
    rhs_params: dict = field(default_factory=dict)
    # 当てる区画の名前。区画のゲートの組ごとに群を変えるときだけ書き、None は置き換える
    # 区画の全部
    comps: list[str] | None = None

    @property
    def label(self) -> str:
        """群の名前。状態を小文字で + につなぐ (h+n)。"""
        return "+".join(g.lower() for g in self.gates)

    @property
    def latents(self) -> list[str]:
        """群の潜在の名前。群の名前で修飾し、学習器の中で z1 から (h+n.z1)。

        どのモデルに組んでも、学習器の中身でもシミュレーションの波形でも同じ名前になる。
        """
        return [f"{self.label}.{z}" for z in latent_names(self.d)]

    @property
    def learned(self) -> bool:
        """学習データから学習するか (右辺が kam の群だけは、区画の型の式から組む)。"""
        return self.rhs != "kam"

    def applies(self, comp: str) -> bool:
        """区画 comp に当てる群か。"""
        return self.comps is None or comp in self.comps

    def overlaps(self, other: "Group") -> set[str]:
        """同じ区画で両方が受け持つ状態。"""
        everywhere = self.comps is None or other.comps is None
        if everywhere or set(self.comps or ()) & set(other.comps or ()):
            return set(self.gates) & set(other.gates)
        return set()

    def check(self, form: str) -> None:
        """圧縮器・右辺・形の組み合わせが組めなければ投げる。"""
        kam = self.compressor == "kam"
        if self.rhs == "ude" and self.compressor != "ae":
            raise ValueError("ude は encoder・decoder を更新するので compressor=ae")
        if self.rhs == "kam" and not kam:
            raise ValueError("右辺 kam は圧縮器も kam にする")
        if kam and self.rhs not in ("kam", "closure", "network"):
            raise ValueError("圧縮器 kam の右辺は kam か closure か network")
        if self.rhs == "network" and not kam:
            raise ValueError("network は KAM を直す右辺なので compressor=kam")
        if kam and (self.d != 1 or len(self.gates) < 2 or form != "hybrid"):
            raise ValueError("kam は 2 つ以上のゲートを d=1 の ψ にまとめる hybrid")
        if self.rhs not in ("closure", "galerkin"):
            return
        if self.compressor not in ("pca", "kam") or form != "hybrid":
            raise ValueError("closure・galerkin は pca か kam の hybrid")
        projection = self.rhs_params["projection"]
        if projection not in ("pca", "current"):
            raise ValueError(f"projection は pca か current: {projection}")
        if projection == "current" and self.d != 1:
            raise ValueError("projection current は潜在 1 本だけ")
        if self.rhs_params.get("learn_compressor") and kam:
            raise ValueError("learn_compressor は PCA の向きと中心を学ぶので pca だけ")
        if self.rhs_params.get("anchor") and not kam:
            raise ValueError("anchor は ψ = V で補正を 0 にするので kam だけ")


@dataclass(frozen=True)
class Config:
    cell: str  # 区画の型 (cells.CELLS の鍵)
    form: str  # "hybrid" | "sindy"
    data: SimSpec | None  # 学習データを取るシミュレーション (群が KAM だけなら無い)
    groups: list[Group]
    train_comps: list[str] | None = None  # 学習に使う区画の名前 (None は同じ型の全区画)

    @classmethod
    def from_dict(cls, d: dict) -> "Config":
        data, comps = d.get("data"), d.get("train_comps")
        config = cls(
            cell=d["cell"],
            form=d["form"],
            data=SimSpec.from_dict(data) if data is not None else None,
            groups=[Group(**g) for g in d["groups"]],
            train_comps=list(comps) if comps is not None else None,
        )
        config._check()
        return config

    def to_dict(self) -> dict:
        return {
            "cell": self.cell,
            "form": self.form,
            "data": self.data.to_dict() if self.data is not None else None,
            "groups": [g.__dict__ for g in self.groups],
            "train_comps": self.train_comps,
        }

    def _check(self) -> None:
        reduced = [g for group in self.groups for g in group.gates]
        if unknown := [g for g in reduced if g not in self.cell_type.states]:
            raise ValueError(f"{self.cell} に無い状態: {unknown}")
        for i, a in enumerate(self.groups):
            for b in self.groups[i + 1 :]:
                if shared := a.overlaps(b):
                    raise ValueError(
                        f"同じ区画に当たる群が重なっている: {sorted(shared)}"
                    )
        for group in self.groups:
            group.check(self.form)
            if group.learned and self.data is None:
                raise ValueError("右辺が kam でない群は学習データから学習する")
        if self.form == "sindy" and (
            len(self.groups) != 1 or reduced != self.cell_type.states
        ):
            raise ValueError("form=sindy は全状態を 1 つの群にする")

    @property
    def cell_type(self) -> PhysicalCell:
        return CELLS[self.cell]

    @property
    def physics(self) -> list[str]:
        """元の式のまま解く状態 (型の states の並び)。"""
        removed = {g for group in self.groups for g in group.gates}
        return [n for n in self.cell_type.states if n not in removed]

    @property
    def latents(self) -> list[str]:
        """全部の群の潜在の名前 (群の順)。"""
        return [name for group in self.groups for name in group.latents]

    def positions(self, group: Group) -> list[int]:
        """群の状態の、型の states での位置。"""
        return [self.cell_type.states.index(g) for g in group.gates]

    def _net(self) -> Net:
        """学習データのネット。群が KAM だけの設定は学習データも学習区画も持たない。"""
        if self.data is None:
            raise ValueError("学習データの無い設定は学習区画を持たない")
        return self.data.net

    def train_node(self) -> Compartment:
        """params と初期値の基準にする学習区画。学習に使う区画に学習電流を入れた区画が
        あればそれ、無ければ並びの先頭。"""
        net = self._net()
        if self.train_comps is None:
            return next(c for c in net.nodes if c.type.name == self.cell_type.name)
        assert self.data is not None
        stim = self.data.stim
        name = stim if stim in self.train_comps else self.train_comps[0]
        return net.nodes[net.index(name)]

    def in_domain(self, comp: Compartment) -> bool:
        """comp に当ててよいか。hybrid は params を入力で受けるので型だけを見る。"""
        if comp.type.name != self.cell_type.name:
            return False
        if self.form == "hybrid":
            return True
        return comp.resolved_params == self.train_node().resolved_params

    def train_nodes(self) -> dict[int, Compartment]:
        """学習に使う区画の番号 → 区画 (train_comps の並び。無ければネットの並び)。"""
        net = self._net()
        if self.train_comps is not None:
            ids = [net.index(c) for c in self.train_comps]
        else:
            ids = [i for i, c in enumerate(net.nodes) if self.in_domain(c)]
        return {i: net.nodes[i] for i in ids}

    def train_gates(self, group: Group, data: xr.Dataset) -> list[np.ndarray]:
        """学習データの、学習区画ごとの群の状態の軌道 (時刻 × ゲート)。"""
        positions = self.positions(group)
        return [gate_matrix(data, i)[:, positions] for i in self.train_nodes()]
