// スライド kepler-abbott-marder（../kepler-abbott-marder.svx）の計算。標準の HH（静止 −65 mV の目盛り）のゲートと等価電位（原著 §2・式(1)）、
// ランプ電流で発火する元のモデル（原著の図1・図2 にあたる）、等価電位による 2 変数の縮約（§3 の式(6)・(9) の重み）と抑制後リバウンド（図3・図4 にあたる）。

export type Gate = 'm' | 'h' | 'n';
export type Point = { x: number; y: number };

/** 定常値曲線を描く電位の範囲（mV）。 */
export const V_DOMAIN: [number, number] = [-120, 80];

/** ξ/(1 − e^{−ξ})。ξ = 0 では極限値 1 のまわりの展開を返す。 */
export function oneWayFlux(xi: number): number {
  if (Math.abs(xi) < 1e-6) return 1 + xi / 2;
  return xi / (1 - Math.exp(-xi));
}

/** 開く速さ α（1/ms）。静止電位 −65 mV の目盛りの標準の HH。 */
export function alpha(gate: Gate, v: number): number {
  if (gate === 'm') return oneWayFlux((v + 40) / 10);
  if (gate === 'h') return 0.07 * Math.exp(-(v + 65) / 20);
  return 0.1 * oneWayFlux((v + 55) / 10);
}

/** 閉じる速さ β（1/ms）。 */
export function beta(gate: Gate, v: number): number {
  if (gate === 'm') return 4 * Math.exp(-(v + 65) / 18);
  if (gate === 'h') return 1 / (1 + Math.exp(-(v + 35) / 10));
  return 0.125 * Math.exp(-(v + 65) / 80);
}

/** 定常値 x̄(V) = α/(α+β)。 */
export function steady(gate: Gate, v: number): number {
  const a = alpha(gate, v);
  const b = beta(gate, v);
  return a / (a + b);
}

/** 緩和の速さ k(V) = α + β = 1/τ。 */
export function rate(gate: Gate, v: number): number {
  return alpha(gate, v) + beta(gate, v);
}

/** 定常値曲線の傾き x̄'(v)。中心差分で求める。 */
export function slope(gate: Gate, v: number): number {
  const dv = 1e-4;
  return (steady(gate, v + dv) - steady(gate, v - dv)) / (2 * dv);
}

/** 等価電位 v = x̄⁻¹(x)。x̄ は単調なので二分法で解く。 */
export function equivalentPotential(gate: Gate, x: number): number {
  let low = -150;
  let high = 100;
  const rising = steady(gate, high) > steady(gate, low);
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    const below = steady(gate, middle) < x;
    if (below === rising) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** 原著式(1)の右辺 f(V, v) = k(V)[x̄(V) − x̄(v)] / x̄'(v)。 */
export function equivalentVelocity(gate: Gate, membrane: number, v: number): number {
  const gap = steady(gate, membrane) - steady(gate, v);
  return (rate(gate, membrane) * gap) / slope(gate, v);
}

/** 定常値曲線 x̄(v) を範囲 domain で 0.5 mV ごとに取る。 */
export function steadyPoints(gate: Gate, domain: [number, number]): Point[] {
  const points: Point[] = [];
  for (let v = domain[0]; v <= domain[1]; v += 0.5) points.push({ x: v, y: steady(gate, v) });
  return points;
}

/** 標準の HH の定数。膜容量 C（µF/cm²）、最大コンダクタンス g（mS/cm²）、逆転電位 E（mV）。 */
export const HH = { C: 1, gNa: 120, gK: 36, gL: 0.3, ENa: 50, EK: -77, EL: -54.387 } as const;

/** 膜電流 I(V, m, h, n)（µA/cm²）。 */
export function current(v: number, m: number, h: number, n: number): number {
  return HH.gNa * m ** 3 * h * (v - HH.ENa) + HH.gK * n ** 4 * (v - HH.EK) + HH.gL * (v - HH.EL);
}

/** 縮約の膜電流 F(φ, ψ)。電位群の等価電位をすべて φ、回復群をすべて ψ に置いた I。 */
export function reducedCurrent(phi: number, psi: number): number {
  return current(phi, steady('m', phi), steady('h', psi), steady('n', psi));
}

/** 静止電位。F(V, V) = 0 をニュートン法で解く。 */
function restingPotential(): number {
  let v = -65;
  for (let i = 0; i < 50; i++) {
    const dv = 1e-4;
    const f = reducedCurrent(v, v);
    v -= f / ((reducedCurrent(v + dv, v + dv) - f) / dv);
  }
  return v;
}

/** 静止電位（mV）。 */
export const REST = restingPotential();

/** 電流の感度 D = ∂F/∂v。φ の群の V（D0）と v_m（Dm）、ψ の群の v_h（Dh）と v_n（Dn）について、v_μ = φ、v_i = ψ で測る。 */
export function sensitivities(phi: number, psi: number): { d0: number; dm: number; dh: number; dn: number } {
  const m = steady('m', phi);
  const h = steady('h', psi);
  const n = steady('n', psi);
  return {
    d0: HH.gNa * m ** 3 * h + HH.gK * n ** 4 + HH.gL,
    dm: HH.gNa * 3 * m ** 2 * slope('m', phi) * h * (phi - HH.ENa),
    dh: HH.gNa * m ** 3 * slope('h', psi) * (phi - HH.ENa),
    dn: HH.gK * 4 * n ** 3 * slope('n', psi) * (phi - HH.EK),
  };
}

/** 縮約の重み。電位群 {V, m} の α₀（式(9) の根のうち k_m → ∞ で 1 になるもの）と、回復群 {h, n} の α_h, α_n（式(6)）。 */
export function weights(phi: number, psi: number): { a0: number; ah: number; an: number } {
  const { d0, dm, dh, dn } = sensitivities(phi, psi);
  // 式(9) は a = α₀(D₀ + D_m) の 2 次式 a² − (Ck + D₀)a + Ck(D₀ + D_m) = 0。小さい根を、D₀ + D_m で割らない形で取る
  const ck = HH.C * rate('m', phi);
  const a0 = (2 * ck) / (ck + d0 + Math.sqrt((ck - d0) ** 2 - 4 * ck * dm));
  return { a0, ah: dh / (dh + dn), an: dn / (dh + dn) };
}

/** まとめてよい条件の左辺。回復群の h と n の式(10)（速さのそろい）と、電位群の m の式(11)（膜の時定数より速いか）。速さは φ で測る。 */
export function consistency(phi: number, psi: number): { h: number; n: number; m: number } {
  const { dm } = sensitivities(phi, psi);
  const { ah, an } = weights(phi, psi);
  const kh = rate('h', phi);
  const kn = rate('n', phi);
  const mean = ah * kh + an * kn;
  return { h: Math.abs(mean - kh) / (kh + kn), n: Math.abs(mean - kn) / (kh + kn), m: Math.abs(dm / (HH.C * rate('m', phi))) };
}

/** 元の 4 変数 [V, m, h, n] の右辺。 */
function fullField([v, m, h, n]: number[], input: number): number[] {
  return [
    (input - current(v, m, h, n)) / HH.C,
    rate('m', v) * (steady('m', v) - m),
    rate('h', v) * (steady('h', v) - h),
    rate('n', v) * (steady('n', v) - n),
  ];
}

/** 縮約の 2 変数 [φ, ψ] の右辺。Cφ̇ = α₀(I − F)、ψ̇ = α_h f_h + α_n f_n。 */
function reducedField([phi, psi]: number[], input: number): number[] {
  const w = weights(phi, psi);
  return [
    (w.a0 * (input - reducedCurrent(phi, psi))) / HH.C,
    w.ah * equivalentVelocity('h', phi, psi) + w.an * equivalentVelocity('n', phi, psi),
  ];
}

/** 積分の刻み（ms）と、書き出す間隔（刻みの数）。 */
const DT = 0.01;
const EVERY = 5;

/** 古典的な 4 段の Runge–Kutta で、時刻 0 から duration（ms）まで積分し、EVERY 刻みごとの状態を返す。stimulus は時刻 → 注入電流（µA/cm²）。 */
function integrate(
  field: (state: number[], input: number) => number[],
  init: number[],
  stimulus: (t: number) => number,
  duration: number,
): { t: number; state: number[] }[] {
  let state = init.slice();
  const out: { t: number; state: number[] }[] = [];
  const steps = Math.round(duration / DT);
  const shift = (base: number[], slopes: number[], by: number) => base.map((x, j) => x + by * slopes[j]!);
  for (let i = 0; i <= steps; i++) {
    const t = i * DT;
    if (i % EVERY === 0) out.push({ t, state: state.slice() });
    const k1 = field(state, stimulus(t));
    const k2 = field(shift(state, k1, DT / 2), stimulus(t + DT / 2));
    const k3 = field(shift(state, k2, DT / 2), stimulus(t + DT / 2));
    const k4 = field(shift(state, k3, DT), stimulus(t + DT));
    state = state.map((x, j) => x + (DT / 6) * (k1[j]! + 2 * k2[j]! + 2 * k3[j]! + k4[j]!));
  }
  return out;
}

/** 静止状態の元のモデル [V, m, h, n]。 */
const restState = () => [REST, steady('m', REST), steady('h', REST), steady('n', REST)];

/** ランプ電流：0 から top（µA/cm²）まで duration（ms）で上げる。 */
export const RAMP = { top: 60, duration: 25 } as const;

/** ランプ電流での元のモデルの 1 時刻。ゲート m, h, n と、その等価電位 vm, vh, vn（mV）。 */
export type RampSample = { t: number; V: number; m: number; h: number; n: number; vm: number; vh: number; vn: number };

/** ランプ電流で繰り返し発火する元のモデルを、ゲートと等価電位で返す（原著の図1・図2 にあたる）。 */
export function rampRun(): RampSample[] {
  const stimulus = (t: number) => (RAMP.top * t) / RAMP.duration;
  return integrate(fullField, restState(), stimulus, RAMP.duration).map(({ t, state: [V, m, h, n] }) => ({
    t,
    V: V!,
    m: m!,
    h: h!,
    n: n!,
    vm: equivalentPotential('m', m!),
    vh: equivalentPotential('h', h!),
    vn: equivalentPotential('n', n!),
  }));
}

/** 過分極の電流：start（ms）から length（ms）の間だけ amplitude（µA/cm²）を入れ、duration（ms）まで見る。 */
export const REBOUND = { amplitude: -5, start: 5, length: 15, duration: 50 } as const;

/** 過分極の電流の時刻 t の値（µA/cm²）。 */
export function reboundStimulus(t: number): number {
  return t >= REBOUND.start && t < REBOUND.start + REBOUND.length ? REBOUND.amplitude : 0;
}

/** 抑制後リバウンドの、元のモデルの膜電位 V と縮約の φ, ψ（mV）。 */
export type ReboundSample = { t: number; V: number; phi: number; psi: number };

/** 過分極の電流を入れて外したときの、元のモデルと縮約（原著の図3・図4 にあたる）。どちらも静止状態から始める。 */
export function reboundRun(): ReboundSample[] {
  const full = integrate(fullField, restState(), reboundStimulus, REBOUND.duration);
  const reduced = integrate(reducedField, [REST, REST], reboundStimulus, REBOUND.duration);
  return full.map(({ t, state }, i) => ({ t, V: state[0]!, phi: reduced[i]!.state[0]!, psi: reduced[i]!.state[1]! }));
}

/** 時刻の並びで膜電位が 0 mV を下から越えた時刻（ms）。 */
export function spikeTimes(samples: { t: number; v: number }[]): number[] {
  return samples.filter((s, i) => i > 0 && s.v > 0 && samples[i - 1]!.v <= 0).map(s => s.t);
}
