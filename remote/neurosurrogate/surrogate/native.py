"""置き換えたネットの膜電位の損失と勾配を、C++ に書き出して CPU で速く求める。

区画の右辺は cells.py と kam.py の式そのもので、JAX のスカラーの式 (jaxpr) とその VJP を
1 命令ずつ C++ (8 本並びのベクトル) に写す。刻みを進める所と逆にたどる所は native.cpp。
JAX で窓を走らせると 1 刻みごとの呼び出しの手間が計算を上回るので、窓を長く、回数を多く
学ぶために使う。式の正本は JAX の側だけで、合うことは test_surrogate.py が確かめる。
"""

import ctypes
import functools
import hashlib
import platform
import re
import subprocess
import tempfile
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

import jax
import jax.numpy as jnp
import numpy as np
from jax.extend.core import Literal

from ..physics.cells import CELLS
from ..physics.columns import idle_states
from .config import Config, Group

_RUNTIME = Path(__file__).with_name("native.cpp")
_CACHE = Path(tempfile.gettempdir()) / "neurosurrogate-native"
_FLAGS = ["-O2", "-march=native", "-ffast-math", "-fno-finite-math-only", "-w"]
_LINUX = ["-mprefer-vector-width=512", "-fopenmp"]
DIVERGED = 1e9  # 発散した窓の損失に native.cpp が入れる値 (勾配は 0 になる)

_SAME = {"convert_element_type", "broadcast_in_dim", "stop_gradient", "copy", "reshape", "squeeze", "copy_p"}  # noqa: E501  # fmt: skip
_CALLS = {"exp": "vexp({0})", "tanh": "vtanh({0})", "expm1": "vexpm1({0})", "neg": "(-{0})", "abs": "vmax({0},-{0})", "not": "(~{0})", "square": "({0}*{0})", "max": "vmax({0},{1})", "min": "vmin({0},{1})"}  # noqa: E501  # fmt: skip
_INFIX = {"add": "+", "add_any": "+", "sub": "-", "mul": "*", "div": "/", "lt": "<", "gt": ">", "le": "<=", "ge": ">=", "eq": "==", "ne": "!=", "and": "&", "or": "|"}  # noqa: E501  # fmt: skip
_ZERO, _ONE = "all(0.0)", "all(1.0)"

# 1 種類の区画: (右辺, 持ち越す状態の数)。右辺は (重み, 定数, 流入電流, 状態) → 微分。
Kind = tuple[Callable[[Any, Any, Any, list], list], int]


def _literal(value: Any) -> str:
    x = np.asarray(value)
    if x.dtype == bool:
        return "(all(0.0)==all(0.0))" if x else "(all(0.0)!=all(0.0))"
    return f"all({float(x)!r})"


def _trivial(name: str, a: list[str]) -> str | None:
    """0 と 1 の足し引きと掛け算を畳む。VJP の種の 0 が式を膨らませないように。"""
    if name in ("add", "add_any"):
        return a[1] if a[0] == _ZERO else a[0] if a[1] == _ZERO else None
    if name == "mul":
        if _ZERO in a:
            return _ZERO
        return a[1] if a[0] == _ONE else a[0] if a[1] == _ONE else None
    return a[0] if name == "sub" and a[1] == _ZERO else None


def _expression(name: str, a: list[str], params: dict) -> str:
    if name in _CALLS:
        return _CALLS[name].format(*a)
    if name in _INFIX:
        return f"({a[0]}{_INFIX[name]}{a[1]})"
    if name == "select_n":
        return f"sel({a[0]},{a[2]},{a[1]})"
    if name == "integer_pow":
        power = int(params["y"])
        product = "*".join([a[0]] * abs(power)) or _ONE
        return f"({product})" if power >= 0 else f"({_ONE}/({product}))"
    raise NotImplementedError(f"C++ に写せない命令: {name}")


def _body(fn: Callable, inputs: list[str], results: list[str]) -> str:
    """スカラーの関数 fn を C++ の文にする。results は出力ごとの受け方 ("{}" に値)。"""
    closed = jax.make_jaxpr(fn)(*[jnp.asarray(0.5)] * len(inputs))
    lines: list[tuple[str, str]] = []
    known: dict[str, str] = {}

    def walk(jaxpr: Any, consts: Sequence, args: list[str]) -> list[str]:
        env = {
            **dict(zip(jaxpr.constvars, map(_literal, consts), strict=True)),
            **dict(zip(jaxpr.invars, args, strict=True)),
        }

        def read(atom: Any) -> str:
            return _literal(atom.val) if isinstance(atom, Literal) else env[atom]

        for eqn in jaxpr.eqns:
            name, a = eqn.primitive.name, [read(x) for x in eqn.invars]
            inner = eqn.params.get("jaxpr") or eqn.params.get("call_jaxpr")
            if inner is not None:
                found = walk(getattr(inner, "jaxpr", inner), getattr(inner, "consts", []), a)  # noqa: E501  # fmt: skip
                env.update(zip(eqn.outvars, found, strict=True))
                continue
            value = a[0] if name in _SAME else _trivial(name, a)
            if value is None:
                text = _expression(name, a, eqn.params)
                if text not in known:
                    known[text] = f"t{len(known)}"
                    lines.append((known[text], text))
                value = known[text]
            env[eqn.outvars[0]] = value
        return [read(x) for x in jaxpr.outvars]

    outs = walk(closed.jaxpr, closed.consts, inputs)
    # 使わない途中の値を捨てる
    used = set(re.findall(r"\bt\d+\b", " ".join(outs)))
    kept = []
    for name, text in reversed(lines):
        if name in used:
            kept.append(f"  const auto {name}={text};")
            used |= set(re.findall(r"\bt\d+\b", text))
    ends = [f"  {r.format(o)};" for r, o in zip(results, outs, strict=True)]
    return "\n".join([*reversed(kept), *ends])


def _kernels(kinds: Sequence[Kind], n_weights: int, n_constants: int) -> str:
    """種類ごとの右辺 forward と VJP backward。"""
    w = [f"w[{i}]" for i in range(n_weights)]
    c = [f"c[{i}]" for i in range(n_constants)]
    ahead, behind = [], []
    for k, (rhs, n) in enumerate(kinds):
        x, y = [f"x[{i}]" for i in range(n)], [f"y[{i}]" for i in range(n)]
        cut = [n_weights, n_weights + n_constants, n_weights + n_constants + 1]

        def flat(*a, rhs=rhs, cut=cut):
            return rhs(a[: cut[0]], a[cut[0] : cut[1]], a[cut[1]], list(a[cut[2] :]))

        def pulled(*a, rhs=rhs, cut=cut, n=n):
            weights, consts, u = a[: cut[0]], a[cut[0] : cut[1]], a[cut[1]]
            state, seed = list(a[cut[2] : cut[2] + n]), list(a[cut[2] + n :])
            _, pull = jax.vjp(lambda w, u, s: rhs(w, consts, u, s), weights, u, state)
            on_weights, on_u, on_state = pull(seed)
            return [*on_state, on_u, *on_weights]

        ahead.append(
            f"case {k}: {{\n{_body(flat, [*w, *c, 'u', *x], [f'd[{i}]={{}}' for i in range(n)])}\n  return; }}"  # noqa: E501
        )
        results = [f"d[{i}]={{}}" for i in range(n)] + ["into={}"]
        results += [f"g[{i}]+={{}}" for i in range(n_weights)]
        behind.append(
            f"case {k}: {{\n{_body(pulled, [*w, *c, 'u', *x, *y], results)}\n  return; }}"  # noqa: E501
        )
    return (
        "static inline void forward(int kind, const Vec* w, const Vec* c, Vec u, const Vec* x, Vec* d) {\nswitch (kind) {\n"  # noqa: E501
        + "\n".join(ahead)
        + "\n}}\nstatic inline void backward(int kind, const Vec* w, const Vec* c, Vec u, const Vec* x, const Vec* y, Vec* d, Vec& into, Vec* g) {\nswitch (kind) {\n"  # noqa: E501
        + "\n".join(behind)
        + "\n}}\n"
    )


def _table(kind: str, name: str, values: np.ndarray) -> str:
    shape = "".join(f"[{n}]" for n in values.shape)

    def braces(a: np.ndarray) -> str:
        if a.ndim == 0:
            return repr(a.item())
        return "{" + ",".join(braces(x) for x in a) + "}"

    return f"static const {kind} {name}{shape} = {braces(values)};\n"


@functools.cache
def _library(source: str) -> ctypes.CDLL:
    """C++ をコンパイルして開く。中身とコンパイルの設定が同じなら作り直さない。"""
    _CACHE.mkdir(parents=True, exist_ok=True)
    linux = platform.system() == "Linux"
    flags = [*_FLAGS, *(_LINUX if linux else [])]
    key = hashlib.sha256("\n".join([*flags, source]).encode()).hexdigest()[:20]
    found = _CACHE / f"{key}.so"
    if not found.exists():
        with tempfile.TemporaryDirectory(dir=_CACHE) as work:
            code, built = Path(work) / "native.cpp", Path(work) / "native.so"
            code.write_text(source)
            libraries = ["-lmvec", "-lm"] if linux else []
            command = ["c++", *flags, "-shared", "-fPIC", "-o", str(built), str(code)]
            subprocess.run([*command, *libraries], check=True)
            built.replace(found)
    return ctypes.CDLL(str(found))


def _doubles(a: np.ndarray) -> Any:
    return a.ctypes.data_as(ctypes.POINTER(ctypes.c_double))


class NativeNet:
    """区画の種類と、区画のつながりから組んだ、損失と勾配の計算。"""

    def __init__(
        self,
        kinds: Sequence[Kind],
        *,
        kind: list[int],  # 区画 → 種類
        weight_set: list[int],  # 区画 → 重みの組
        constants: np.ndarray,  # 区画 × 定数
        edges: list[tuple[int, int, float]],  # (区画, 区画, 軸方向のコンダクタンス)
        area: np.ndarray,
        stim: int,
        targets: list[int],
        sets: int,
        n_weights: int,
        dt: float,
    ) -> None:
        count = np.array([kinds[k][1] for k in kind])
        at = np.concatenate([[0], np.cumsum(count)[:-1]])
        self.at, self.count = at, count
        self.shape = (sets, n_weights)
        sizes = {
            "COMPS": len(kind),
            "EDGES": len(edges),
            "TARGETS": len(targets),
            "STIM": stim,
            "SETS": sets,
            "WEIGHTS": n_weights,
            "CONSTANTS": constants.shape[1],
            "TOTAL": int(count.sum()),
            "STATES": int(count.max()),
        }
        tables = "".join(f"#define {k} {v}\n" for k, v in sizes.items())
        tables += f"static const double DT = {dt!r};\n"
        for name, values in {
            "KIND": kind,
            "SET": weight_set,
            "AT": at,
            "COUNT": count,
            "TARGET": targets,
            "EDGE": np.array([e[:2] for e in edges], int).reshape(-1, 2),
        }.items():
            tables += _table("int", name, np.asarray(values))
        tables += _table("double", "CONSTANT", np.asarray(constants, float))
        tables += _table("double", "AXIAL", np.array([e[2] for e in edges], float))
        tables += _table("double", "AREA", np.asarray(area, float))
        kernels = _kernels(kinds, n_weights, constants.shape[1])
        source = _RUNTIME.read_text()
        source = source.replace("//TABLES//", tables, 1)
        self._library = _library(source.replace("//KERNELS//", kernels, 1))

    def gradient(
        self,
        weights: np.ndarray,
        starts: np.ndarray,  # 窓 × 状態
        currents: np.ndarray,  # 窓 × 時刻
        targets: np.ndarray,  # 窓 × 時刻 × 置き換えた区画
        *,
        scale: float,
        cap: float,
        clip: float,
    ) -> tuple[np.ndarray, np.ndarray]:
        """(窓ごとの損失, 重みでの勾配)。損失は二乗誤差の平均 × scale。"""
        n, steps = currents.shape
        losses, total = np.empty(n), np.zeros(self.shape)
        arrays = [
            np.ascontiguousarray(a, dtype=float)
            for a in (weights, starts, currents, targets)
        ]
        numbers = [ctypes.c_double(x) for x in (scale, cap, clip)]
        self._library.gradient(
            n,
            steps,
            *map(_doubles, arrays),
            *numbers,
            _doubles(total),
            _doubles(losses),
        )
        return losses, total


# --- 学習のネットを置き換えたもの --------------------------------------------------

# 群の学習中の右辺: (重み, 潜在, V) → (群のゲートの値, (状態, params) → 潜在の微分)。
LearnedPart = Callable[[Any, list, Any], tuple[list, Callable[[dict, Any], list]]]


def _carried(node: Any, cell: Any, group: Group | None) -> list[str]:
    """区画が持ち越す状態の名前。効かないものは除き、置き換えた区画は群のゲートも除く。"""
    states = [s for s in cell.states if group is None or s not in group.gates]
    idle = idle_states(cell, node.resolved_params, states)
    return [s for s in states if s not in idle]


def replaced_net(
    config: Config,
    group: Group,
    part: LearnedPart,
    targets: list[int],
    *,
    weight_set: list[int],
    n_weights: int,
) -> tuple[NativeNet, list[list[str]]]:
    """学習のネットの targets の群を part で置き換えた計算と、区画ごとの持ち越す状態。
    区画の状態は [V, (置き換えた区画なら潜在), 持ち越す状態] の順に並ぶ。"""
    assert config.data is not None
    cell, net = CELLS[config.cell], config.data.net
    param_cls = cell.param_cls
    order = {name: i for i, name in enumerate(cell.states)}
    n_params = len(param_cls._fields)  # type: ignore[attr-defined]

    def rhs_of(carried: list[str], replaced: bool) -> Callable:
        """(重み, 区画の定数と動かない状態の値, 流入電流, 状態の並び) → 微分。"""
        d = group.d if replaced else 0

        def rhs(w, constants, u, x):
            p = param_cls(*constants[:n_params])
            v, z = x[0], list(x[1 : 1 + d])
            state = {n: constants[n_params + i] for n, i in order.items()}
            state.update(zip(carried, x[1 + d :], strict=True))
            dz = []
            if replaced:
                gates, slopes = part(w, z, v)
                state.update(zip(group.gates, gates, strict=True))
                dz = slopes(state, p)
            rest = [cell.derivs[n](p, v, state) for n in carried]
            return [cell.dv(p, u, v, state), *dz, *rest]

        return rhs

    kinds: list[Kind] = []
    known: dict[tuple, int] = {}
    kind, constants, carried_all = [], [], []
    for i, node in enumerate(net.nodes):
        replaced = i in targets
        carried = _carried(node, cell, group if replaced else None)
        key = (replaced, *carried)
        if key not in known:
            known[key] = len(kinds)
            size = 1 + (group.d if replaced else 0) + len(carried)
            kinds.append((rhs_of(carried, replaced), size))
        kind.append(known[key])
        assert node.resolved_params is not None
        constants.append([*node.resolved_params, *node.init[1:]])
        carried_all.append(carried)
    native = NativeNet(
        kinds,
        kind=kind,
        weight_set=weight_set,
        constants=np.array(constants, dtype=float),
        edges=[(net.index(e.src), net.index(e.dst), e.weight) for e in net.edges],
        area=np.array([n.area for n in net.nodes]),
        stim=net.index(config.data.stim),
        targets=targets,
        sets=max(weight_set) + 1,
        n_weights=n_weights,
        dt=config.data.dt,
    )
    return native, carried_all
