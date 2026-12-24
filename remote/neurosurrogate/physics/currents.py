"""注入電流の名前 → 波形 (SimSpec.current_type が引く選択肢)。"""

import functools
import math
from collections.abc import Callable
from typing import Literal

import numpy as np


def _current_generator(fn: Callable) -> Callable:
    """active な区間を埋める関数 apply(active, dt) を返す fn を、前後に無刺激の区間
    silence_duration [ms] を置いた全長 duration [ms] の波形 build(dt) を返す関数にする。
    """

    @functools.wraps(fn)
    def wrapper(
        *args, silence_duration: float = 10.0, duration: float = 120.0, **kwargs
    ) -> Callable[[float], np.ndarray]:
        apply = fn(*args, **kwargs)

        def build(dt: float) -> np.ndarray:
            iteration = int(duration / dt)
            silence_steps = int(silence_duration / dt)
            if iteration - silence_steps <= silence_steps:
                raise ValueError(
                    f"無刺激の区間 {silence_duration} が長さ {duration} に収まらない"
                )
            current = np.zeros(iteration)
            apply(current[silence_steps : iteration - silence_steps], dt)
            return current

        return build

    return wrapper


# ---------------------------------------------------------------------------
# 線形の電流
# ---------------------------------------------------------------------------


@_current_generator
def _generate_steady(value: float = 10):
    """一定の電流を生成する。value [μA/cm²]"""

    def apply(active: np.ndarray, _dt: float) -> None:
        active[:] = value

    return apply


@_current_generator
def _generate_ramp(amplitude: float = 30, direction: Literal["up", "down"] = "up"):
    """線形に増加・減少する電流を生成する。amplitude [μA/cm²]"""

    def apply(active: np.ndarray, _dt: float) -> None:
        lo, hi = (amplitude, 0.0) if direction == "down" else (0.0, amplitude)
        active[:] = np.linspace(lo, hi, len(active))

    return apply


# ---------------------------------------------------------------------------
# 周期性の電流
# ---------------------------------------------------------------------------


@_current_generator
def _generate_sinousoidal(
    amplitude: float = 7.5,
    frequency: float = 10.0,
    baseline: float = 7.5,
):
    """サイン波電流を生成する。baseline ± amplitude で振動。amplitude/baseline [μA/cm²]
    frequency [Hz]"""

    def apply(active: np.ndarray, dt: float) -> None:
        t = np.arange(len(active)) * dt * 1e-3  # ms → s
        active[:] = baseline + amplitude * np.sin(2 * np.pi * frequency * t)

    return apply


@_current_generator
def _generate_chirp(
    amplitude: float = 7.5,
    f_start: float = 1.0,
    f_stop: float = 100.0,
    baseline: float = 7.5,
):
    """周波数が時間とともに変化するサイン波電流を生成する。
    amplitude[μA/cm²]、f_start/f_stop[Hz]"""

    def apply(active: np.ndarray, dt: float) -> None:
        n_active = len(active)
        t = np.arange(n_active) * dt * 1e-3  # ms → s
        total_time = n_active * dt * 1e-3
        phase = 2 * np.pi * (f_start * t + (f_stop - f_start) * t**2 / (2 * total_time))
        active[:] = baseline + amplitude * np.sin(phase)

    return apply


@_current_generator
def _generate_pulse_train(
    amplitude: float = 20.0,
    frequency: float = 20.0,
    baseline: float = 0.0,
):
    """周期的な矩形パルス列。**流れる幅 = 流れない幅** (1 周期の半分ずつ = duty 50%)
    なので波形の自由度は frequency だけ = 掃引軸に取ると進むほどパルスが詰まる。
    amplitude/baseline [μA/cm²]、frequency [Hz]"""

    def apply(active: np.ndarray, dt: float) -> None:
        half = 500.0 / frequency  # 周期 (1000/f [ms]) の半分 = ON 幅 = OFF 幅
        active[:] = np.where(
            (np.arange(len(active)) * dt) % (2 * half) < half, amplitude, baseline
        )

    return apply


@_current_generator
def _generate_quasiperiodic(
    mean: float = 5.0, amplitude: float = 10.0, period: float = 80.0
):
    """Kepler 1992 の図8 のような準周期の電流 (式は原典に無いので、
    周期の比を無理数にした 2 つのサインの和で作る)。I = mean +
    (amplitude/1.5)[sin(2πt/T) + ½ sin(2π√2 t/T)]。mean/amplitude [μA/cm²]、
    period [ms]"""

    def apply(active: np.ndarray, dt: float) -> None:
        t = np.arange(len(active)) * dt
        slow = np.sin(2 * np.pi * t / period)
        fast = 0.5 * np.sin(2 * np.pi * math.sqrt(2) * t / period)
        active[:] = mean + amplitude * (slow + fast) / 1.5

    return apply


# ---------------------------------------------------------------------------
# ランダムな電流
# ---------------------------------------------------------------------------


@_current_generator
def _generate_rand_pulse(
    max_val: int = 20,
    pulse_step: int = 2000,
    flow_rate: float = 0.5,
    baseline: float = 0.0,
    seed: int = 0,
):
    """ランダムなパルス電流を生成する。max_val [μA/cm²]、pulse_step [steps]"""

    def apply(active: np.ndarray, _dt: float) -> None:
        rng = np.random.default_rng(seed)
        n_active = len(active)
        for n in range(math.floor(n_active / pulse_step)):
            v = rng.integers(0, max_val) if rng.random() < flow_rate else baseline
            active[n * pulse_step : (n + 1) * pulse_step] = v

    return apply


@_current_generator
def _generate_discretized(
    pulse_step: int = 2000,
    options: list = [-5, 6.2, 6.3, 5],  # noqa: B006
    weights: list = [1, 1, 1, 1],  # noqa: B006
    sigma: float = 0.1,
    seed: int = 0,
):
    """離散値からランダムに選んだパルス電流を生成する。
    options [μA/cm²]、pulse_step [steps]、sigma [μA/cm²]"""

    def apply(active: np.ndarray, _dt: float) -> None:
        rng = np.random.default_rng(seed)
        p = np.array(weights) / sum(weights)
        n_active = len(active)
        for n in range(math.floor(n_active / pulse_step)):
            chosen = rng.choice(options, p=p) + rng.normal(0, sigma)
            active[n * pulse_step : (n + 1) * pulse_step] = chosen

    return apply


@_current_generator
def _generate_poisson_synapse(
    rate: float = 20.0,
    amplitude: float = 20.0,
    tau_rise: float = 0.5,
    tau_decay: float = 5.0,
    seed: int = 0,
):
    """Poisson過程スパイク列 由来 シナプス電流を生成。
    2重指数 (α-like) カーネルで rise/decay。
    rate [Hz]、amplitude [μA/cm²] (単一スパイクピーク)、tau_rise/tau_decay [ms]"""

    def apply(active: np.ndarray, dt: float) -> None:
        rng = np.random.default_rng(seed)
        n_active = len(active)
        prob_per_step = rate * dt * 1e-3
        spikes = (rng.random(n_active) < prob_per_step).astype(np.float64)

        kernel_len = max(2, int(5 * tau_decay / dt))
        t_k = np.arange(kernel_len) * dt
        kernel = np.exp(-t_k / tau_decay) - np.exp(-t_k / tau_rise)
        kernel /= kernel.max()  # peak = 1
        kernel *= amplitude

        active[:] += np.convolve(spikes, kernel, mode="full")[:n_active]

    return apply


@_current_generator
def _generate_kistler(sigma: float = 3.0, mean: float = 0.0, seed: int = 0):
    """Kistler 1997 (doi:10.1162/neco.1997.9.5.1015) 3.1 のランダム電流。2 ms ごとに
    平均 mean・標準偏差 sigma のガウス乱数を引き、間を線形補間する。
    mean/sigma [μA/cm²]"""

    def apply(active: np.ndarray, dt: float) -> None:
        rng = np.random.default_rng(seed)
        t = np.arange(len(active)) * dt
        knots = np.arange(0.0, t[-1] + 2.0 + 1e-9, 2.0)
        values = mean + sigma * rng.standard_normal(len(knots))
        active[:] = np.interp(t, knots, values)

    return apply


# ---------------------------------------------------------------------------
# 段と学習の電流
# ---------------------------------------------------------------------------


@_current_generator
def _generate_step(values: list, step_duration: int):
    """段階的に変化する電流を生成する。values [μA/cm²]、step_duration [steps]"""

    def apply(active: np.ndarray, _dt: float) -> None:
        n_active = len(active)
        for i, value in enumerate(values):
            start = i * step_duration
            end = min((i + 1) * step_duration, n_active)
            if start >= n_active:
                break
            active[start:end] = value

    return apply


@_current_generator
def _generate_release(value: float = -5.0, hold: float = 100.0):
    """過分極からの解放。最初の hold [ms] を value [μA/cm²] (負) で押さえ、
    そのあと 0 に戻す。"""

    def apply(active: np.ndarray, dt: float) -> None:
        active[: int(hold / dt)] = value

    return apply


@_current_generator
def _generate_switch(before: float = -6.0, after: float = 5.0, hold: float = 10.0):
    """値の切り替え (Kepler 1992 の図5 の、過分極から脱分極への切り替え)。
    最初の hold [ms] を before、そのあとを after [μA/cm²] にする。"""

    def apply(active: np.ndarray, dt: float) -> None:
        active[: int(hold / dt)] = before
        active[int(hold / dt) :] = after

    return apply


def train(duration: float = 9000, seed: int = 991927697):
    """学習時電流。波形パラメータ固定 (duration/seed のみ可変)。
    seed = 離散値パルス列の乱数実現 (同分布の別サンプルで頑健性を見る)。"""
    return _generate_discretized(
        options=[-5, 1.3, 6.3, 20],
        weights=[0.3, 1, 1, 1],
        sigma=1,
        seed=seed,
        silence_duration=80,
        duration=duration,
    )


# 種類を混ぜた学習電流の区間: (長さの割合, 1 つの値が続く ms, 値の候補 [μA/cm²])
_MIXED = (
    (0.40, 20.0, (-5.0, 1.3, 6.3, 20.0)),
    (0.30, 200.0, (0.0, 4.0, 8.0, 12.0, 17.0, 22.0)),
    (0.15, 4.0, (-25.0, -5.0, 10.0, 25.0, 45.0)),
    (0.15, 20.0, (-5.0, 1.3, 6.3, 20.0, 30.0, 45.0)),
)


@_current_generator
def _generate_mixed(seed: int = 0, scale: float = 1.0):
    """続く長さと強さの違う矩形の列を順につないだ学習電流。train の 20 ms ごとの値に、
    200 ms 続く値 (発火の様式が現れる長さ)、4 ms ごとの速い揺らぎ、強い値を足す。
    値には標準偏差 1 μA/cm² の揺らぎを加え、最後に scale を掛ける。"""

    def apply(active: np.ndarray, dt: float) -> None:
        rng = np.random.default_rng(seed)
        start = 0
        for share, hold, options in _MIXED:
            end = min(len(active), start + round(len(active) * share))
            width = round(hold / dt)
            for at in range(start, end, width):
                value = rng.choice(options) + rng.normal(0, 1)
                active[at : min(at + width, end)] = scale * value
            start = end

    return apply


# 名前は spec に入り run の鍵になる。同じ spec が同じ波形になるよう、
# 乱数は種を引数に持つ。
CURRENTS: dict[str, Callable[..., Callable[[float], np.ndarray]]] = {
    "train": train,
    "train&mixed": _generate_mixed,
    "step": _generate_step,
    "release": _generate_release,
    "switch": _generate_switch,
    "lin&steady": _generate_steady,
    "lin&ramp": _generate_ramp,
    "random": _generate_rand_pulse,
    "random&discretized": _generate_discretized,
    "random&poisson_synapse": _generate_poisson_synapse,
    "random&kistler": _generate_kistler,
    "periodic&quasi": _generate_quasiperiodic,
    "periodic&sinousoidal": _generate_sinousoidal,
    "periodic&chirp": _generate_chirp,
    "periodic&pulse": _generate_pulse_train,
}


PARAM_UNITS: dict[str, str] = {
    "value": "μA/cm²",
    "amplitude": "μA/cm²",
    "baseline": "μA/cm²",
    "max_val": "μA/cm²",
    "sigma": "μA/cm²",
    "mean": "μA/cm²",
    "before": "μA/cm²",
    "after": "μA/cm²",
    "frequency": "Hz",
    "period": "ms",
    "hold": "ms",
    "f_start": "Hz",
    "f_stop": "Hz",
    "rate": "Hz",
}
