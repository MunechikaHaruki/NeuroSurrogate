"""サロゲートの学習・置換・書き出し。

テスト専用の学習の設定は、手元の resolve.ts が書いて送った resolved/tests.json
(場所は SINDY_RESOLVED) から読む
(宣言は読まない)。
"""

import copy
import dataclasses
import io
import json
import os
from functools import cache
from pathlib import Path
from typing import Any

import jax
import jax.numpy as jnp
import numpy as np
import pytest
import xarray as xr
from sympy.core.function import AppliedUndef

from neurosurrogate.physics.cells import CELLS, OpCost
from neurosurrogate.physics.columns import column_cell
from neurosurrogate.physics.currents import CURRENTS
from neurosurrogate.physics.kam import KamCompressor, KamRhs
from neurosurrogate.physics.nets import NETS
from neurosurrogate.physics.simulate import SimSpec, gate_matrix, potential, simulate
from neurosurrogate.spikes import FEATURES, spike_features
from neurosurrogate.spikes import main as spikes_main
from neurosurrogate.surrogate import sindy as sindy_module
from neurosurrogate.surrogate.closure import Closure
from neurosurrogate.surrogate.closure_fit import closure_gradient
from neurosurrogate.surrogate.config import Config
from neurosurrogate.surrogate.describe import describe_group, latents_on
from neurosurrogate.surrogate.fit import fit_group
from neurosurrogate.surrogate.model import (
    Surrogate,
    carried_count,
    rejections,
    replace,
    surrogate_cell,
    surrogate_column_cell,
    surrogate_cost,
)
from neurosurrogate.surrogate.network import KamNetwork
from neurosurrogate.surrogate.network_fit import _initial, native_net
from neurosurrogate.surrogate.network_teach import teach_network
from neurosurrogate.surrogate.sindy import SINDy
from neurosurrogate.surrogate.windows import cut_windows, window_loss

TESTS = Path(os.environ.get("SINDY_RESOLVED", "SINDY_RESOLVED が無い")) / "tests.json"


@cache
def _tests() -> dict[str, Any]:
    tests: dict[str, Any] = json.loads(TESTS.read_text())
    return tests


def declared_config(name: str) -> dict:
    """テスト専用の学習の設定。"""
    config: dict = _tests()[name]
    return config


@cache
def _waves(spec: str) -> xr.Dataset:
    """学習の入力 spec (JSON) を元のモデルで回した波形。"""
    return simulate(SimSpec.from_dict(json.loads(spec)).run_input())


def training_data(name: str) -> xr.Dataset:
    """テスト専用の学習データ (学習の入力の元のモデルの波形)。同じ入力なら使い回す。"""
    return _waves(json.dumps(declared_config(name)["data"], sort_keys=True))


@cache
def fit_declared(name: str) -> Surrogate:
    """テスト専用の学習を回し、サロゲートに組む (決定的なので使い回す)。

    学習器ごとの run を組む本番と同じく、学習器はその群だけの設定で学習する。"""
    declared = declared_config(name)
    config = Config.from_dict(declared)
    data = training_data(name) if config.data is not None else None
    alone = [
        Config.from_dict({**declared, "groups": [group]})
        for group in declared["groups"]
    ]
    return Surrogate(config, [fit_group(c, c.groups[0], data) for c in alone])


def _dc(
    target: str,
    value: float = 3.0,
    duration: float = 40.0,
    comps: list[str] | None = None,
) -> SimSpec:
    return SimSpec(
        target=target,
        current_type="lin&steady",
        dt=0.01,
        current_params={"silence_duration": 10.0, "duration": duration, "value": value},
        comps=comps,
    )


def _soma(value: float = 3.0, duration: float = 40.0) -> SimSpec:
    """Traub の 19 区画から soma だけを抜き出した単一区画への DC 注入。"""
    return _dc("traub19", value=value, duration=duration, comps=["soma"])


# --- 恒等サロゲート: 圧縮を恒等、右辺を真の式にすると元のモデルと一致する --------


class _Identity:
    """encode・decode が素通しの圧縮器。"""

    def __init__(self, gate_inits: list[float]) -> None:
        self.gate_inits = gate_inits

    def encode(self, x):
        return x

    def decode(self, z):
        return z

    def opcost(self) -> OpCost:
        return OpCost()


class _Exact:
    """群のゲートの真の微分を返す右辺。ゲートは自分の値と V だけで動くものに限る。"""

    def __init__(self, cell: str, gates: list[str], params) -> None:
        self.derivs = [CELLS[cell].derivs[g] for g in gates]
        self.gates = gates
        self.params = params

    def rhs(self):
        def dz(z, v, s, p):
            own = {g: z[j] for j, g in enumerate(self.gates)}
            return jnp.stack([d(self.params, v, own) for d in self.derivs])

        return dz

    def opcost(self) -> OpCost:
        return OpCost()


# 区画の型 → その型の soma 1 区画 (ネットと抜き出す区画)。
# Traub は 19 区画から soma を抜き出す。
_SINGLE: dict[str, tuple[str, list[str] | None]] = {
    "HodgkinHuxley": ("hh", None),
    "Traub": ("traub19", ["soma"]),
}


def _identity_surrogate(cell: str, groups: list[list[str]]) -> Surrogate:
    target, comps = _SINGLE[cell]
    data = {"target": target, "current_type": "train", "dt": 0.01, "comps": comps}
    config = Config.from_dict(
        {
            "cell": cell,
            "form": "hybrid",
            "data": data,
            "groups": [{"gates": g, "compressor": "pca", "d": len(g)} for g in groups],
        }
    )
    node = (NETS[target].sub(comps) if comps else NETS[target]).nodes[0]
    init = node.init
    parts = []
    for gates in groups:
        inits = [init[1 + CELLS[cell].states.index(g)] for g in gates]
        parts.append((_Identity(inits), _Exact(cell, gates, node.resolved_params)))
    return Surrogate(config, parts)


@pytest.mark.parametrize(
    ("cell", "groups"),
    [
        ("HodgkinHuxley", [["M", "H", "N"]]),
        ("HodgkinHuxley", [["H"], ["N", "M"]]),
        ("Traub", [["M", "N", "C", "A", "H", "B", "S", "R"]]),
        ("Traub", [["M", "N", "C", "A", "H", "B"]]),
        ("Traub", [["N", "H"]]),
        ("Traub", [["N", "H"], ["A", "C"], ["B"]]),
    ],
)
def test_any_grouping_with_exact_parts_reproduces_the_original(cell, groups) -> None:
    """どんな群分けでも、恒等の圧縮と真の右辺なら元のモデルと同じ電位になる。
    群の並べ直しと、元の式で解く状態の組み立てにずれが無いことの担保。"""
    s = _identity_surrogate(cell, groups)
    target, comps = _SINGLE[cell]
    spec = _dc(target, value=10.0, comps=comps)
    original = potential(simulate(spec.run_input()), 0)
    replaced = potential(simulate(replace(s, spec.run_input(), ["soma"])), 0)
    np.testing.assert_allclose(replaced, original, rtol=0, atol=1e-9)


def test_exact_parts_give_the_slope_of_the_original() -> None:
    """恒等の圧縮と真の右辺なら、学習器の右辺は元のモデルの潜在の傾き (前進差分) と
    一致する。右辺へ渡す状態の組み立てと潜在の並びの担保。"""
    s = _identity_surrogate("Traub", [["N", "H"], ["A", "C"]])
    spec = _soma(value=10.0)
    original = simulate(spec.run_input())
    waves = latents_on(s, original, 0, spec.net.nodes[0].resolved_params)
    assert set(waves) == {"projected", "slope", "predicted"}
    slope, predicted = (gate_matrix(waves[k], 0) for k in ("slope", "predicted"))
    assert slope.shape == predicted.shape and slope.shape[1] == 4
    np.testing.assert_allclose(predicted[:-1], slope[:-1], rtol=0, atol=1e-9)
    assert np.isnan(slope[-1]).all()


# --- 宣言したテスト専用の学習 ------------------------------------------------------


@pytest.mark.parametrize(
    "name",
    [
        "_test_hh_sindy",
        "_test_hh_hybrid",
        "_test_hh_ae",
        "_test_traub_hybrid",
        "_test_traub_hybrid_sr_physics",
        "_test_traub_hybrid_hn",
        "_test_traub_two_groups",
        "_test_traub_kam",
    ],
)
def test_declared_fit_and_replace_finitely(name: str) -> None:
    """学習した入力 (学習しない KAM は短い定常電流) で置き換えて回すと有限に走る
    (短い学習の質までは見ない)。"""
    s = fit_declared(name)
    spec = (
        s.config.data
        if s.config.data is not None
        else _dc("traub19", value=5.0, duration=100.0)
    )
    run = replace(s, spec.run_input(), ["soma"])
    assert np.isfinite(potential(simulate(run), 0)).all()
    cell = surrogate_cell(s)
    rest = [] if s.config.form == "sindy" else s.config.physics
    assert cell.states == s.config.latents + rest


def test_library_gates_keep_only_those_rates() -> None:
    rhs = fit_declared("_test_traub_hybrid_hn").parts[0][1]
    assert isinstance(rhs, SINDy)
    rates = {str(f.func) for e in rhs.feature_exprs for f in e.atoms(AppliedUndef)}
    assert rates == {"alpha_n_traub", "beta_n_traub", "alpha_h_traub", "beta_h_traub"}


def test_each_group_keeps_only_its_own_rates() -> None:
    """gates を書かなければ、群の右辺のレート項は群の状態のものだけになる。"""
    (_, first), (_, second) = fit_declared("_test_traub_two_groups").parts
    for rhs, gates in [(first, "nh"), (second, "ac")]:
        assert isinstance(rhs, SINDy)
        rates = {str(f.func) for e in rhs.feature_exprs for f in e.atoms(AppliedUndef)}
        assert rates == {f"{k}_{g}_traub" for g in gates for k in ["alpha", "beta"]}


def test_two_groups_keep_their_latents_apart() -> None:
    """群の右辺は自分の潜在と V だけを使い、潜在の名前は学習器ごとに z1 から。"""
    s = fit_declared("_test_traub_two_groups")
    (_, first), (_, second) = s.parts
    for rhs in (first, second):
        assert [str(t) for t in rhs.targets] == ["z1"]
        assert all("z2" not in str(e) for e in rhs.feature_exprs)
    assert s.config.physics == ["M", "B", "S", "R", "Q", "XI"]


def test_kam_keeps_the_rest_state_and_the_spike_count() -> None:
    """KAM は静止状態で ψ = V かつ動かず、DC 入力で元のモデルと同じ回数発火する。"""
    s = fit_declared("_test_traub_kam")
    spec = _soma(value=5.0, duration=100.0)
    rest = CELLS["Traub"].inits(spec.net.nodes[0].resolved_params)
    for (compressor, rhs), group in zip(s.parts, s.config.groups, strict=True):
        assert compressor.gate_inits == pytest.approx([rest[0]], abs=1e-6)
        state = dict(zip(CELLS["Traub"].states, rest[1:], strict=True))
        p = spec.net.nodes[0].resolved_params
        assert float(rhs.rhs()(jnp.asarray([rest[0]]), rest[0], state, p)[0]) == (
            pytest.approx(0.0, abs=1e-9)
        )
        gates = np.array([[state[g] for g in group.gates]])
        decoded = np.asarray(compressor.decode(jnp.asarray(compressor.encode(gates))))
        assert decoded == pytest.approx(gates, abs=1e-6)

    def count(v: np.ndarray) -> int:
        return int(np.sum((v[:-1] < 0) & (v[1:] >= 0)))

    original = potential(simulate(spec.run_input()), 0)
    reduced = potential(simulate(replace(s, spec.run_input(), ["soma"])), 0)
    assert count(original) > 0 and count(reduced) == count(original)


def test_config_rejects_bad_groups() -> None:
    base = declared_config("_test_traub_hybrid")
    group = base["groups"][0]
    for groups, message in [
        ([{**group, "gates": ["X"]}], "無い状態"),
        ([{**group, "gates": ["N"]}, {**group, "gates": ["N", "H"]}], "重なって"),
        ([{**group, "compressor": "kam"}], "kam か closure"),
        (
            [{**group, "gates": ["N"], "compressor": "kam", "rhs": "kam", "d": 1}],
            "2 つ以上",
        ),
    ]:
        with pytest.raises(ValueError, match=message):
            Config.from_dict({**base, "groups": groups})
    with pytest.raises(ValueError, match="全状態"):
        Config.from_dict({**base, "form": "sindy"})


# --- 置換の可否 -----------------------------------------------------------------


def test_hybrid_transplants_to_every_traub19_compartment() -> None:
    """hybrid は params を入力で受けるので、密度の違う全区画へ当てられる。"""
    s = fit_declared("_test_traub_hybrid_hn")
    net = NETS["traub19"]
    assert rejections(s.config, net, net.names) == []
    run = _dc("traub19", value=10.0, duration=60.0).run_input()
    assert np.isfinite(simulate(replace(s, run, net.names))["vars"].to_numpy()).all()


def test_rejections_name_each_target_and_reason() -> None:
    sindy = fit_declared("_test_hh_sindy")  # form=sindy は params が一致する区画だけ
    traub = fit_declared("_test_traub_hybrid")
    assert "存在しない" in rejections(sindy.config, NETS["hh"], ["nowhere"])[0]
    assert "種類" in rejections(traub.config, NETS["hh"], ["soma"])[0]
    assert rejections(sindy.config, NETS["hh"], ["soma"]) == []
    assert "名前で挙げる" in rejections(sindy.config, NETS["hh"], [])[0]
    with pytest.raises(ValueError, match="名前で挙げる"):
        replace(sindy, _dc("hh").run_input(), [])


def test_replace_swaps_only_the_named_compartments() -> None:
    s = fit_declared("_test_traub_hybrid")
    run = replace(
        s,
        SimSpec(target="traub19", current_type="train", dt=0.01).run_input(),
        ["soma", "c09"],
    )
    swapped = [c.name for c in run.net.nodes if c.type.name != "Traub"]
    assert swapped == ["soma", "c09"]
    assert [c.area for c in run.net.nodes] == [c.area for c in NETS["traub19"].nodes]


# --- 書き出し -------------------------------------------------------------------


def test_a_learner_describes_itself_and_lines_up() -> None:
    s = fit_declared("_test_hh_sindy")
    [group] = s.config.groups
    files = describe_group(s.config, group, s.parts[0], training_data("_test_hh_sindy"))
    json.dumps(files)
    rhs = files["rhs/own.json"]
    assert rhs["kind"] == "sindy"
    assert np.shape(rhs["xi"]) == (len(rhs["targets"]), len(rhs["features"]))
    assert files["compressor/own.json"]["kind"] == "pca"
    decode = files["compressor/decode.json"]
    assert [axis["latent"] for axis in decode["axes"]] == group.latents
    assert np.shape(decode["axes"][0]["gates"]) == (len(group.gates), 201)
    assert "compressor/plane.json" not in files  # PCA の等高線は軸に垂直な直線
    assert "rhs/field.json" not in files  # 膜電位も同定する形は右辺が電流を読む
    assert files["fit.json"] == {"comps": ["soma"]}


def test_a_hybrid_learner_reads_its_rhs_and_the_original_on_one_grid() -> None:
    """hybrid の学習器は、学習器の右辺と元のモデルの潜在の速さを (V, z) の同じ格子で
    書く。どちらも有限で、V を固定すると z の増える向きに正から負へ 0 を横切る
    (z が落ち着く先がある) 列を持つ。"""
    s = fit_declared("_test_traub_hybrid_hn")
    [group] = s.config.groups
    data = training_data("_test_traub_hybrid_hn")
    files = describe_group(s.config, group, s.parts[0], data)
    field = files["rhs/field.json"]
    assert [f["latent"] for f in field["latents"]] == group.latents
    for f in field["latents"]:
        shape = (len(f["z"]), len(field["V"]))
        for name in ("learned", "original"):
            grid = np.asarray(f[name])
            assert grid.shape == shape and np.all(np.isfinite(grid))
            falls = (grid[:-1] > 0) & (grid[1:] <= 0)
            assert falls.any(axis=0).any()


def test_an_ae_grid_covers_every_gate_on_one_common_range() -> None:
    """AE の等高線の格子は、群のゲート 2 本ずつの平面ごとに、縦横が同じ範囲で、群の
    全ゲートの学習データの値を両端の外まで覆う (図を縦横同じ縮尺で描くため)。"""
    s = fit_declared("_test_hh_ae")
    [group] = s.config.groups
    data = training_data("_test_hh_ae")
    files = describe_group(s.config, group, s.parts[0], data)
    planes = files["compressor/plane.json"]["planes"]
    assert len(planes) == 3  # M・H・N の 2 本ずつ
    values = np.concatenate(s.config.train_gates(group, data))
    for plane in planes:
        assert plane["xs"] == plane["ys"]
        assert plane["xs"][0] < values.min() and plane["xs"][-1] > values.max()
        assert len(plane["latents"]) == group.d


def test_groups_that_name_their_compartments_replace_only_those() -> None:
    """群が当てる区画を持てば、区画ごとに当たる群だけで型を組み、当たる群の無い区画は
    元のまま残す。同じゲートの群も、区画が重ならなければ並べられる。"""
    kam = {"compressor": "kam", "d": 1, "rhs": "kam"}
    config = Config.from_dict(
        {
            "cell": "Traub",
            "form": "hybrid",
            "data": None,
            "groups": [
                {"gates": ["H", "N", "C"], **kam, "comps": ["c05", "c07"]},
                {"gates": ["H", "N", "A", "C"], **kam, "comps": ["soma"]},
            ],
        }
    )
    parts = [fit_group(config, g, None) for g in config.groups]
    s = Surrogate(config, parts)
    assert s.at("c09") is None
    soma = s.at("soma")
    assert soma is not None
    assert [g.gates for g in soma.config.groups] == [["H", "N", "A", "C"]]
    run = _dc("traub19", value=5.0, duration=40.0).run_input()
    net = replace(s, run, ["c05", "c07", "soma", "c09"]).net
    types = {n.name: n.type.name for n in net.nodes}
    assert types["c05"] == types["c07"] != types["soma"]
    assert types["c09"] == run.net.nodes[run.net.index("c09")].type.name
    with pytest.raises(ValueError, match="重なっている"):
        Config.from_dict(
            {
                **config.to_dict(),
                "groups": [{**g.__dict__, "comps": ["soma"]} for g in config.groups],
            }
        )


def test_a_kam_learner_describes_itself_without_training_data() -> None:
    """KAM の学習器は学習データを読まずに書き出す。

    圧縮器は群ごとの式(10)の左辺だけを持ち、decode は ψ の範囲を掃く。右辺は学習しない
    ので、右辺の格子も学習区画も書かない。
    """
    s = fit_declared("_test_traub_kam")
    for group, part in zip(s.config.groups, s.parts, strict=True):
        alone = Config.from_dict(
            {**s.config.to_dict(), "data": None, "groups": [group.__dict__]}
        )
        files = describe_group(alone, group, part, None)
        assert "fit.json" not in files
        own = files["compressor/own.json"]
        assert set(own) == {"kind", "criterion"}
        assert own["criterion"] >= 0
        [axis] = files["compressor/decode.json"]["axes"]
        assert (axis["z"][0], axis["z"][-1]) == part[0].psi_range
        assert "rhs/field.json" not in files


def test_a_learner_does_not_depend_on_the_other_groups() -> None:
    """2 つの群の学習器は、その群だけの設定で学習したものと同じ (潜在も z1 から)。"""
    s = fit_declared("_test_traub_two_groups")
    data = training_data("_test_traub_two_groups")
    for group, part in zip(s.config.groups, s.parts, strict=True):
        alone = Config.from_dict({**s.config.to_dict(), "groups": [group.__dict__]})
        files = describe_group(alone, group, part, data)
        assert [axis["latent"] for axis in files["compressor/decode.json"]["axes"]] == [
            f"{group.label}.z1"
        ]
        refit = describe_group(alone, group, fit_group(alone, group, data), data)
        assert refit["rhs/own.json"] == files["rhs/own.json"]
    assert [g.gates for g in s.config.groups] == [["N", "H"], ["A", "C"]]
    assert surrogate_cell(s).states[:2] == ["n+h.z1", "a+c.z1"]


def test_the_cost_counts_the_decode_and_the_physics() -> None:
    s = fit_declared("_test_traub_hybrid_hn")
    compressor, rhs = s.parts[0]
    cell = CELLS["Traub"]
    expected = compressor.opcost() + rhs.opcost() + cell.dv_cost
    for state in s.config.physics:
        expected = expected + cell.costs[state]
    assert surrogate_cost(s) == expected


def test_spike_features_count_the_spikes_of_one_trace() -> None:
    spec = _dc("hh", value=10.0)
    v = potential(simulate(spec.run_input()), 0)
    features = spike_features(v, spec.dt)
    assert set(features) == set(FEATURES)
    # 発火は 0 mV の上向きの横切りで数え、山は元の刻みの波形の最大そのもの
    starts = np.flatnonzero((v[:-1] < 0) & (v[1:] >= 0)) + 1
    ends = [*starts[1:], len(v)]
    tops = [v[a:b].max() for a, b in zip(starts, ends, strict=True)]
    np.testing.assert_allclose(features["peak_voltage"], tops, atol=1e-6)
    assert spike_features(np.full_like(v, -65.0), spec.dt)["peak_time"] == []


def test_features_of_the_onset_are_dropped_when_a_spike_has_no_onset() -> None:
    """ゆっくり 0 mV を越えた山には始まりが無い。eFEL はそのとき始まりを隣の山と
    組むので、始まりに依る特徴量は全部 nan にし、どの特徴量も山と同じ数で返す。"""
    dt = 0.01
    time = np.arange(0, 200, dt)
    fast = 90 * np.exp(-(((time[:, None] - [60, 160]) / 0.5) ** 2)).sum(axis=1)
    slow = 80 * np.exp(-(((time - 110) / 15) ** 2))
    features = spike_features(-65 + fast + slow, dt)
    assert len(features["peak_time"]) == 3
    assert {len(values) for values in features.values()} == {3}
    assert np.isnan(features["AP_begin_voltage"]).all()
    assert np.isfinite(features["peak_voltage"]).all()


def test_spike_features_cut_the_stdin_into_traces(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """標準入力の波形を header の長さで切り、波形ごとの特徴量を JSON で書く。"""
    spec = _dc("hh", value=10.0)
    v = potential(simulate(spec.run_input()), 0)
    flat = np.full(50, -65.0)
    raw = np.concatenate([v, flat]).astype("<f8").tobytes()
    monkeypatch.setattr("sys.stdin", io.TextIOWrapper(io.BytesIO(raw)))
    header = [{"dt": spec.dt, "n": len(v)}, {"dt": spec.dt, "n": len(flat)}]
    spikes_main(json.dumps(header))
    found = json.loads(capsys.readouterr().out)
    assert found[0]["peak_time"] == spike_features(v, spec.dt)["peak_time"]
    assert found[1]["peak_time"] == []


def test_resolved_series_resolve() -> None:
    """送る評価の spec (resolved/ の sim/<系列>/<列>/<点>.json) は、電流と置換する
    区画まで名前で解ける。"""
    files = sorted(TESTS.parent.glob("*/sim/*/*/*.json"))
    assert files
    for file in files:
        sim = json.loads(file.read_text())
        spec = SimSpec.from_dict(sim["input"]["spec"])
        targets = sim["model"]["replace_targets"] if sim["model"] else []
        assert len(spec.current()) > 0
        assert set(targets) <= set(spec.net.names)


@pytest.mark.parametrize(
    "name",
    [
        "_test_traub_kam",
        "_test_traub_two_groups",
        "_test_traub_kam_network",
        "_test_traub_closure",
        "_test_traub_kam_closure",
    ],
)
def test_the_column_kernel_matches_the_cell_kernel(name: str) -> None:
    """GPU 用の右辺 (名前 → 値) は、置換に使う区画の右辺と同じ値を返す。"""
    s = fit_declared(name)
    spec = _soma(value=5.0, duration=50.0)
    run = replace(s, spec.run_input(), ["soma"])
    comp = run.net.nodes[0]
    column = surrogate_column_cell(s, comp)
    x = np.asarray(comp.init[1:], dtype=np.float64) * 1.01
    v, u = float(comp.init[0]) + 3.0, 5.0
    dv, ds = comp.type.kernel(comp.resolved_params, u, v, jnp.asarray(x))
    states = dict(zip(column.states, x, strict=True))
    cdv, cds = column.kernel(comp.resolved_params, u, v, states)
    assert float(cdv) == pytest.approx(float(dv), rel=1e-12)
    got = [float(cds[n]) for n in column.states]
    assert got == pytest.approx(np.asarray(ds).tolist(), rel=1e-10, abs=1e-14)
    assert column.latent == column.states[: len(column.latent)]
    assert column.latent
    # 作り直すゲートは持ち越さない
    assert column.decoded and not set(column.decoded) & set(column.states)


def test_a_learner_without_a_column_form_is_refused_on_the_gpu() -> None:
    """GPU のカーネル用の口を持たない学習器は、どれが載らないかを名前で言って断る。"""
    s = fit_declared("_test_hh_ae")
    comp = _soma().net.nodes[0]
    with pytest.raises(NotImplementedError, match="GPU のカーネルに載らない"):
        surrogate_column_cell(s, comp)


def test_a_column_does_not_carry_states_that_its_channels_do_not_use() -> None:
    """19 区画では、最大コンダクタンスが 0 の電流の状態を持ち越さない。
    それを動かしても膜電位は変わらない。"""
    net = NETS["traub19"]
    idle = {node.name: column_cell(node).idle for node in net.nodes}
    assert idle["soma"] == []
    assert sorted(idle["c05"]) == ["A", "B"]
    assert sorted(idle["c01"]) == ["A", "B", "H", "M", "N"]
    assert sorted(idle["c00"]) == sorted(column_cell(net.nodes[0]).states)
    for node in net.nodes:
        column = column_cell(node)
        base = dict(zip(column.states, node.init[1:], strict=True))
        moved = {n: (x * 0.5 + 0.3 if n in column.idle else x) for n, x in base.items()}
        v, u = float(node.init[0]) + 3.0, 5.0
        dv, _ = column.kernel(node.resolved_params, u, v, base)
        moved_dv, _ = column.kernel(node.resolved_params, u, v, moved)
        assert float(moved_dv) == float(dv), node.name


def test_the_state_count_is_what_the_column_carries() -> None:
    """細胞の状態の数は、GPU のカーネルが VRAM に置く数と同じ規則で数える。"""
    for node in NETS["traub19"].nodes:
        assert carried_count(None, node) == 1 + len(column_cell(node).carried)


def test_the_original_column_kernel_matches_the_cell_kernel() -> None:
    """元のモデルの GPU 用の右辺は、区画の右辺と同じ値を返し、潜在を持たない。"""
    comp = NETS["traub19"].sub(["soma"]).nodes[0]
    column = column_cell(comp)
    x = np.asarray(comp.init[1:], dtype=np.float64)
    dv, ds = comp.type.kernel(comp.resolved_params, 5.0, -50.0, jnp.asarray(x))
    states = dict(zip(column.states, x, strict=True))
    cdv, cds = column.kernel(comp.resolved_params, 5.0, -50.0, states)
    assert float(cdv) == pytest.approx(float(dv), rel=1e-12)
    assert [float(cds[n]) for n in column.states] == pytest.approx(
        np.asarray(ds).tolist()
    )
    assert column.latent == []
    assert column.decoded == []


# --- 補正 (Galerkin の項か KAM の右辺に足す) --------------------------------------


def test_closure_starts_from_galerkin_and_learns_finitely() -> None:
    """係数 0 の補正を足した右辺は、decode したゲートを元の式で動かして PCA の向きへ
    射影した Galerkin の項そのもの。学習した係数と窓の損失は有限で、置き換えても
    有限に解ける。"""
    s = fit_declared("_test_traub_closure")
    compressor, rhs = s.parts[0]
    assert isinstance(rhs, Closure)
    assert np.all(np.isfinite(rhs.xi)) and rhs.xi.shape[0] == 1
    assert all(np.isfinite(v) for v in rhs.losses.values())
    node = s.config.train_node()
    params, derivs = node.resolved_params, CELLS["Traub"].derivs
    z, v = jnp.asarray([0.1]), jnp.asarray(-50.0)
    full = dict(zip(CELLS["Traub"].states, node.init[1:], strict=True))
    st = {**full, **dict(zip(rhs.gates, compressor.decode(z), strict=True))}
    galerkin = jnp.asarray(rhs.components) @ jnp.stack(
        [derivs[g](params, v, st) for g in rhs.gates]
    )
    zero = rhs.with_xi(np.zeros_like(rhs.xi)).rhs()(z, v, st, params)
    assert np.allclose(np.asarray(zero), np.asarray(galerkin))
    run = replace(s, _soma(value=5.0).run_input(), ["soma"])
    assert np.all(np.isfinite(simulate(run)["vars"].to_numpy()))


def test_the_window_loss_is_zero_for_exact_parts_and_grows_with_the_error() -> None:
    """恒等の圧縮と真の右辺なら、窓ごとに元のモデルの状態から走らせた膜電位は元と同じ。
    KAM では 0 にならない。"""
    spec = _soma(value=10.0)
    run = spec.run_input()
    original = simulate(run)
    exact = _identity_surrogate("Traub", [["N", "H"], ["A", "C"]])
    assert window_loss(exact, run, original, ["soma"], 10.0) < 1e-18
    kam = window_loss(fit_declared("_test_traub_kam"), run, original, ["soma"], 10.0)
    assert np.isfinite(kam) and kam > 1e-9


def test_kam_closure_starts_from_kam() -> None:
    """KAM ＋ 補正は、係数 0 なら KAM の dψ/dt そのもの。学習しても有限に解ける。"""
    s = fit_declared("_test_traub_kam_closure")
    compressor, rhs = s.parts[0]
    assert isinstance(compressor, KamCompressor) and isinstance(rhs, Closure)
    assert rhs.describe()["base"] == "kam" and rhs.components is None
    assert all(np.isfinite(v) for v in rhs.losses.values())
    # 項は学習データの上の大きさで割ってそろえ、書き出す係数は元の項に掛かるもの
    assert np.all(rhs.scale > 0)
    assert np.allclose(rhs.describe()["xi"], np.asarray(rhs.xi) / np.asarray(rhs.scale))
    node = s.config.train_node()
    z, v = jnp.asarray([-60.0]), jnp.asarray(-50.0)
    full = dict(zip(CELLS["Traub"].states, node.init[1:], strict=True))
    st = {**full, **dict(zip(rhs.gates, compressor.decode(z), strict=True))}
    p = node.resolved_params
    zero = rhs.with_xi(np.zeros_like(rhs.xi)).rhs()(z, v, st, p)
    kam = KamRhs("Traub", rhs.gates).rhs()(z, v, st, p)
    assert np.allclose(np.asarray(zero), np.asarray(kam))
    run = replace(s, _soma(value=5.0).run_input(), ["soma"])
    assert np.all(np.isfinite(simulate(run)["vars"].to_numpy()))


def test_kam_matched_psi_keeps_the_ionic_current() -> None:
    """電流が合う ψ は、群のゲートを x̄(ψ) に置き直しても、
    区画のイオン電流を元の状態と同じに保つ。"""
    p = _soma().net.nodes[0].resolved_params
    gates = ["H", "N", "A", "C"]
    compressor = KamCompressor("Traub", gates, CELLS["Traub"].param_cls())
    rest = CELLS["Traub"].inits(p)
    states = np.tile(np.asarray(rest[1:], dtype=float), (3, 1))
    names = CELLS["Traub"].states
    states[1, names.index("H")] -= 0.1
    states[2, names.index("N")] += 0.1
    v = np.array([rest[0], -55.0, -45.0])
    psi = compressor.matched(states, v, p)
    dv = CELLS["Traub"].dv
    for row, vv, ps in zip(states, v, psi, strict=True):
        s = dict(zip(names, row, strict=True))
        moved = {
            **s,
            **dict(zip(gates, compressor.decode(jnp.asarray([ps])), strict=True)),
        }
        assert np.isclose(
            float(dv(p, 0.0, vv, moved)), float(dv(p, 0.0, vv, s)), atol=1e-6
        )


def test_anchored_kam_closure_vanishes_where_psi_equals_v() -> None:
    """補正に (ψ − V) を掛けた KAM ＋ 補正は、ψ = V で係数によらず KAM と同じ dψ/dt。"""
    s = fit_declared("_test_traub_kam_closure")
    compressor, rhs = s.parts[0]
    node = s.config.train_node()
    p = node.resolved_params
    full = dict(zip(CELLS["Traub"].states, node.init[1:], strict=True))
    kam = KamRhs("Traub", rhs.gates).rhs()
    some = rhs.with_xi(np.ones_like(rhs.xi)).rhs()
    for psi, v in [(-50.0, -50.0), (-60.0, -50.0)]:
        z, vj = jnp.asarray([psi]), jnp.asarray(v)
        st = {**full, **dict(zip(rhs.gates, compressor.decode(z), strict=True))}
        same = np.allclose(
            np.asarray(some(z, vj, st, p)), np.asarray(kam(z, vj, st, p))
        )
        assert same == (psi == v)


@pytest.mark.parametrize("name", ["_test_traub_closure", "_test_traub_kam_closure"])
def test_the_native_closure_loss_is_the_window_loss(name: str) -> None:
    """C++ で下げる損失は、JAX で走らせた窓の損失と同じで、勾配はその差分。"""
    s = fit_declared(name)
    compressor, rhs = s.parts[0]
    assert isinstance(rhs, Closure)
    config, group, data = s.config, s.config.groups[0], training_data(name)
    assert config.data is not None
    run = config.data.run_input()
    names = [run.net.nodes[i].name for i in sorted(config.train_nodes())]
    windows = cut_windows(s, run, data, names, 5.0)
    gradient = closure_gradient(config, group, compressor, rhs, windows)
    every = np.arange(len(windows.currents))

    def loss(xi: np.ndarray) -> float:
        moved = Surrogate(config, [(compressor, rhs.with_xi(xi))])
        return window_loss(moved, run, data, names, 5.0)

    xi = np.asarray(rhs.xi) + 1e-3
    found, grad = gradient(xi, every)
    assert found == pytest.approx(loss(xi), rel=1e-6)
    k = np.unravel_index(int(np.argmax(np.abs(grad))), grad.shape)
    step = np.zeros_like(xi)
    step[k] = 1e-5
    slope = (loss(xi + step) - loss(xi - step)) / 2e-5
    assert grad[k] == pytest.approx(slope, rel=1e-3)


def test_a_diverged_closure_fit_raises() -> None:
    """発散した係数を、学習できたものとして残さない。"""
    config = copy.deepcopy(declared_config("_test_traub_closure"))
    for group in config["groups"]:
        group["rhs_params"].update(lr=1000.0, steps=5, window_ms=20.0)
    parsed = Config.from_dict(config)
    with pytest.raises(ValueError, match="発散"):
        fit_group(parsed, parsed.groups[0], training_data("_test_traub_closure"))


def test_thinning_a_long_training_keeps_the_sindy_equation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """長い学習データを間引いた回帰も、速さは元の刻みのものなので同じ式に着く。"""
    t = np.arange(0.0, 20.0, 0.001)
    x, v = np.exp(-0.5 * t), np.sin(t)

    def fitted() -> np.ndarray:
        return np.asarray(
            sindy_module.fit_sindy(
                ["x"],
                ["v"],
                [x[:, None]],
                [v[:, None]],
                t,
                sindy_module.Roles(V=1, g=[0]),
                library_specs=[{"type": "basis"}],
                optimizer={"type": "stlsq", "threshold": 0.01, "alpha": 0.0},
            ).xi
        )

    full = fitted()
    monkeypatch.setattr(sindy_module, "_FIT_TIMES", 1000)
    assert np.allclose(fitted(), full, atol=1e-4)
    assert np.isclose(full, -0.5, atol=1e-4).sum() == 1


@pytest.mark.parametrize("name", ["follow", "calcium"])
def test_a_following_gate_does_not_move_psi_but_is_not_carried(name: str) -> None:
    """従うゲートは状態から消えるが、ψ の速さには入らない。C++ と JAX は同じ計算。"""
    s = fit_declared(f"_test_traub_kam_network_{name}")
    compressor, rhs = s.parts[0]
    assert rhs.follow and set(rhs.lead) | set(rhs.follow) == set(rhs.gates)
    assert all(np.isfinite(v) for v in rhs.losses.values())
    config, group = s.config, s.config.groups[0]
    assert config.data is not None
    run, targets = config.data.run_input(), sorted(config.train_nodes())
    assert not set(group.gates) & set(surrogate_cell(s).states)
    native, carried = native_net(config, group, compressor, rhs, targets)
    moved = replace(s, run, [run.net.nodes[i].name for i in targets])
    current = np.full(300, 20.0)
    ds = simulate(dataclasses.replace(moved, current=current))
    volts = np.stack([potential(ds, i) for i in targets], axis=1)
    start = []
    for i, node in enumerate(run.net.nodes):
        init = dict(zip(CELLS["Traub"].states, node.init[1:], strict=True))
        start += [node.init[0], *(compressor.gate_inits if i in targets else [])]
        start += [init[n] for n in carried[i]]
    losses, grad = native.gradient(
        rhs.weights,
        np.array([start]),
        current[None],
        np.full((1, 300, len(targets)), -50.0),
        scale=1.0,
        cap=0,
        clip=0,
    )
    assert np.isclose(losses[0], np.mean((volts + 50.0) ** 2), rtol=1e-6)
    assert np.isfinite(grad).all() and np.abs(grad).max() > 0


def test_the_scaled_teacher_current_is_the_same_shape() -> None:
    plain, double = (
        CURRENTS["train&mixed"](duration=200, seed=0, silence_duration=20, scale=k)(0.1)
        for k in (1, 2)
    )
    assert np.allclose(double, 2 * plain) and np.abs(plain).max() > 0


def test_only_the_lead_gates_move_psi_and_one_gate_pulls_it_to_v() -> None:
    """ψ の速さは従うゲートを抜いた KAM。1 つのゲートなら k(V)(V − ψ)。"""
    s = fit_declared("_test_traub_kam_network_follow")
    compressor, rhs = s.parts[0]
    assert isinstance(rhs, KamNetwork) and isinstance(compressor, KamCompressor)
    assert rhs.follow == ("M", "S")
    p = s.config.train_node().resolved_params
    psi, v = -50.0, -20.0
    zero = dataclasses.replace(rhs, weights=np.zeros_like(rhs.weights))
    rest = s.config.train_node().init[1:]
    state = dict(zip(CELLS["Traub"].states, rest, strict=True))
    state |= dict(zip(rhs.gates, compressor.decode(jnp.asarray([psi])), strict=True))
    speed = float(zero.rhs_columns()([psi], v, state, p)[0])

    def kam(gates: list[str]) -> float:
        return float(KamRhs("Traub", gates).rhs_columns()([psi], v, state, p)[0])

    assert speed == pytest.approx(kam(["H", "N", "A", "C"]))
    assert speed != pytest.approx(kam(["H", "N", "A", "C", "M", "S"]), rel=0.01)
    rates = [
        float(CELLS["Traub"].derivs["C"](p, v, {**state, "C": c})) for c in (0.0, 1.0)
    ]
    expected = (rates[0] - rates[1]) * (v - psi)
    assert expected > 0
    assert kam(["C"]) == pytest.approx(expected)


def test_the_gpu_branch_of_the_network_equals_the_array_branch() -> None:
    """params が数 (GPU のカーネル) でも配列 (CPU) でも、区画に合う重みを使う。"""
    s = fit_declared("_test_traub_kam_network")
    _, rhs = s.parts[0]
    assert isinstance(rhs, KamNetwork)
    rng = np.random.default_rng(0)
    wild = dataclasses.replace(rhs, weights=rng.normal(size=rhs.weights.shape))
    p: Any = s.config.train_node().resolved_params
    found = []
    for g in (5.0, 0.0):
        number = wild._outputs(-50.0, -20.0, p._replace(g_K_A=g))
        array = wild._outputs(-50.0, -20.0, p._replace(g_K_A=jnp.asarray(g)))
        assert np.allclose(number, array, rtol=1e-12)
        found.append(np.asarray(array))
    assert not np.allclose(found[0], found[1])


def test_the_first_stage_brings_the_gates_closer() -> None:
    """前段だけで、戻したゲートの誤差が下がる。"""
    name = "_test_traub_kam_network_calcium"
    s = fit_declared(name)
    config, data = s.config, training_data(name)
    assert config.data is not None
    dt = config.data.dt
    compressor, rhs = s.parts[0]
    assert isinstance(rhs, KamNetwork) and isinstance(compressor, KamCompressor)
    start = dataclasses.replace(rhs, weights=_initial(rhs.width, rhs.heads, 0))

    def taught(steps: int) -> KamNetwork:
        stages = [[10, steps, 8, 0.02]]
        return teach_network(config, start, compressor, data, stages=stages, seed=0)

    def error(network: KamNetwork) -> float:
        """元の膜電位の上で ψ を走らせて戻したゲート s の、元との二乗誤差。"""
        i, node = next(iter(config.train_nodes().items()))
        p = node.resolved_params
        volts, gates = potential(data, i), gate_matrix(data, i)
        lead = KamCompressor("Traub", network.lead, compressor.params)
        states = CELLS["Traub"].states

        def step(z, row):
            v, x = row
            back = network.decode_columns_at(compressor)([z], v, p)[1]
            slope = network.rhs_columns()([z], v, dict(zip(states, x, strict=True)), p)
            return z + dt * slope[0], (back - x[states.index("S")]) ** 2

        z0 = lead.matched(gates[:1], volts[:1], p)[0]
        return float(jnp.mean(jax.lax.scan(step, z0, (volts, gates))[1]))

    assert error(taught(60)) < 0.5 * error(start)


def test_kam_network_starts_from_kam_and_the_native_loss_is_the_same_model() -> None:
    """重みの出力の段が 0 の network は KAM そのもの。C++ に写した計算は、JAX の
    ネットを同じ窓で走らせた損失と、その差分の勾配に一致する。"""
    s = fit_declared("_test_traub_kam_network")
    compressor, rhs = s.parts[0]
    assert isinstance(rhs, KamNetwork) and isinstance(compressor, KamCompressor)
    assert all(np.isfinite(v) for v in rhs.losses.values())
    config, group = s.config, s.config.groups[0]
    assert config.data is not None
    p = config.train_node().resolved_params
    zero = dataclasses.replace(rhs, weights=np.zeros_like(rhs.weights))
    z, v = jnp.asarray([-55.0]), jnp.asarray(-30.0)
    gates = compressor.decode(z)
    assert np.allclose(zero.decode_at(compressor)(z, v, p), gates)
    full = dict(zip(CELLS["Traub"].states, config.train_node().init[1:], strict=True))
    st = {**full, **dict(zip(group.gates, gates, strict=True))}
    kam = KamRhs("Traub", group.gates).rhs()(z, v, st, p)
    assert np.allclose(np.asarray(zero.rhs()(z, v, st, p)), np.asarray(kam))

    # どんな重みでも、ψ は V へ向かう
    for seed in range(5):
        drawn = np.random.default_rng(seed).normal(size=rhs.weights.shape) * 3
        wild = dataclasses.replace(rhs, weights=drawn)
        for psi, volt in ((-70.0, -20.0), (-20.0, -70.0), (-90.0, -50.0)):
            z, v = jnp.asarray([psi]), jnp.asarray(volt)
            opened = wild.decode_at(compressor)(z, v, p)
            here = {**full, "M": 0.1, "B": 0.1, "XI": 50.0}
            here.update(zip(group.gates, opened, strict=True))
            assert float(wild.rhs()(z, v, here, p)[0]) * (volt - psi) >= 0

    # 初期値からの窓 1 つを、JAX と C++ で走らせる
    run, targets = config.data.run_input(), sorted(config.train_nodes())
    names = [run.net.nodes[i].name for i in targets]
    rng = np.random.default_rng(1)
    some = dataclasses.replace(rhs, weights=rng.normal(size=rhs.weights.shape) * 0.1)
    steps, current = 300, np.full(300, 20.0)

    def loss(weights: np.ndarray) -> float:
        part = (compressor, dataclasses.replace(some, weights=weights))
        moved = replace(Surrogate(config, [part]), run, names)
        moved = dataclasses.replace(moved, current=current)
        ds = simulate(moved)
        volts = np.stack([potential(ds, i) for i in targets], axis=1)
        return float(np.mean((volts + 50.0) ** 2))

    native, carried = native_net(config, group, compressor, some, targets)
    start = []
    for i, node in enumerate(run.net.nodes):
        init = dict(zip(CELLS["Traub"].states, node.init[1:], strict=True))
        start += [node.init[0], *(compressor.gate_inits if i in targets else [])]
        start += [init[n] for n in carried[i]]
    windows = (
        np.array([start]),
        current[None],
        np.full((1, steps, len(targets)), -50.0),
    )
    losses, grad = native.gradient(some.weights, *windows, scale=1.0, cap=0, clip=0)
    assert np.isclose(losses[0], loss(some.weights), rtol=1e-6)
    k = np.unravel_index(int(np.argmax(np.abs(grad))), grad.shape)
    step = np.zeros_like(some.weights)
    step[k] = 1e-4
    slope = (loss(some.weights + step) - loss(some.weights - step)) / 2e-4
    assert np.isclose(grad[k], slope, rtol=1e-3)
