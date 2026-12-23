"""学習: 群 1 つの学習器 (圧縮器, 右辺) を、学習データから作る。

圧縮器を学習してから右辺を同定する。ほかの群には依らない。右辺の同定は種類ごとに
sindy.py・closure_fit.py・network_fit.py が持ち、ここは学習データから列を
取り出して渡す。
"""

from typing import Any

import numpy as np
import xarray as xr

from ..physics.kam import KamCompressor, KamRhs
from ..physics.simulate import i_internal, latent_names, potential, times
from .closure_fit import fit_closure
from .compress import FITS
from .config import Config, Group
from .model import Part
from .network_fit import fit_network
from .sindy import Roles, SINDy, fit_sindy


def fit_group(config: Config, group: Group, data: xr.Dataset | None) -> Part:
    """群 1 つの学習器。KAM は学習しないので学習データを読まず、
    区画の型の既定の params で組む。"""
    if not group.learned:
        return _kam(config, group), KamRhs(config.cell, group.gates)
    if data is None:
        raise ValueError(f"{group.compressor}-{group.rhs} の群は学習データから学習する")
    compressor = _fit_compressor(config, group, data)
    params = group.rhs_params
    if group.rhs == "sindy":
        return compressor, _fit_sindy(config, group, compressor, data)
    if group.rhs == "closure":
        specs = _own_rates(group, params["library_specs"])
        return compressor, fit_closure(
            config, group, compressor, data, **{**params, "library_specs": specs}
        )
    if group.rhs == "network":
        return compressor, fit_network(config, group, compressor, data, **params)
    raise ValueError(f"未知の右辺: {group.rhs!r}")


def _kam(config: Config, group: Group) -> KamCompressor:
    return KamCompressor(config.cell, group.gates, config.cell_type.param_cls())


def _fit_compressor(config: Config, group: Group, data: xr.Dataset) -> Any:
    if group.compressor == "kam":
        return _kam(config, group)
    gates = np.concatenate(config.train_gates(group, data), axis=0)
    return FITS[group.compressor](gates, group.d, **group.compressor_params)


def _own_rates(group: Group, library_specs: list[dict]) -> list[dict]:
    """gates を書いていない項の束は、レートを群の状態のもの (N, H なら n, h) に絞る。"""
    own = "".join(g.lower() for g in group.gates)
    return [{"gates": own, **spec} for spec in library_specs]


def _fit_sindy(
    config: Config, group: Group, compressor: Any, data: xr.Dataset
) -> SINDy:
    """同定器へ渡す列は、hybrid が x = 潜在、u = V、form=sindy が x = [V, 潜在]、
    u = 流入電流。潜在の名前は学習器の中で z1 から付ける。"""
    d, ids = group.d, list(config.train_nodes())
    latents = [compressor.encode(g) for g in config.train_gates(group, data)]
    volts = [potential(data, i)[:, None] for i in ids]
    names = latent_names(d)
    if config.form == "sindy":
        x_names, u_names = ["V", *names], ["u"]
        x = [np.concatenate(pair, axis=1) for pair in zip(volts, latents, strict=True)]
        u = [i_internal(data, i)[:, None] for i in ids]
        roles = Roles(V=0, g=list(range(1, 1 + d)), u=1 + d)
    else:
        x_names, u_names, x, u = names, ["V"], latents, volts
        roles = Roles(V=d, g=list(range(d)))
    params = group.rhs_params
    specs = _own_rates(group, params["library_specs"])
    return fit_sindy(
        x_names, u_names, x, u, times(data), roles, **{**params, "library_specs": specs}
    )
