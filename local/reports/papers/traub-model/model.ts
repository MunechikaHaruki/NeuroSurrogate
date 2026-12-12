/** 電位で動く 8 個のゲート。AHP ゲート q は Ca 濃度で動くので含めない。 */
export type Gate = 'm' | 'h' | 'n' | 'a' | 'b' | 's' | 'r' | 'c';
export type Point = { x: number; y: number };
/** 開く速さ α と閉じる速さ β（1/ms）。 */
export type Rates = { alpha: number; beta: number };

export const GATES: Gate[] = ['m', 'h', 'n', 'a', 'b', 's', 'r', 'c'];
/** 相対電位 u = V + 60（「電位の目盛り」）。 */
export const REST = -60;

/** L(z) = z/(e^z − 1)、L(0) = 1（「Na と K のレート」）。0 の近くは展開 1 − z/2 を返す。 */
export function lFunction(z: number): number {
  if (Math.abs(z) < 1e-9) return 1 - z / 2;
  return z / (Math.exp(z) - 1);
}

/** Na の m,h と K の n,a,b のレート（原著表1,2）。 */
export function fastRates(gate: Gate, u: number): Rates {
  if (gate === 'm') return { alpha: 1.28 * lFunction((13.1 - u) / 4), beta: 1.4 * lFunction((u - 40.1) / 5) };
  if (gate === 'h') return { alpha: 0.128 * Math.exp((17 - u) / 18), beta: 4 / (1 + Math.exp((40 - u) / 5)) };
  if (gate === 'n') return { alpha: 0.08 * lFunction((35.1 - u) / 5), beta: 0.25 * Math.exp((20 - u) / 40) };
  if (gate === 'a') return { alpha: 0.2 * lFunction((13.1 - u) / 10), beta: 0.175 * lFunction((u - 40.1) / 10) };
  return { alpha: 0.0016 * Math.exp((-13 - u) / 18), beta: 0.05 / (1 + Math.exp((10.1 - u) / 5)) };
}

/** Ca チャネルの s,r と Ca 依存 K の c のレート（原著表1,2）。r と c は枝で式が変わる。 */
export function calciumRates(gate: Gate, u: number): Rates {
  if (gate === 's') return { alpha: 1.6 / (1 + Math.exp(-0.072 * (u - 65))), beta: 0.1 * lFunction((u - 51.1) / 5) };
  if (gate === 'r') {
    if (u <= 0) return { alpha: 0.005, beta: 0 };
    const alphaR = 0.005 * Math.exp(-u / 20);
    return { alpha: alphaR, beta: 0.005 - alphaR };
  }
  const sum = 2 * Math.exp(-(u - 6.5) / 27);
  if (u > 50) return { alpha: sum, beta: 0 };
  const alphaC = Math.exp((u - 10) / 11 - (u - 6.5) / 27) / 18.975;
  return { alpha: alphaC, beta: sum - alphaC };
}

/** 絶対電位 V（mV）でのレート。表は u で書かれているので、ここで u = V + 60 に直す。 */
export function rates(gate: Gate, v: number): Rates {
  const u = v - REST;
  if (gate === 's' || gate === 'r' || gate === 'c') return calciumRates(gate, u);
  return fastRates(gate, u);
}

/** 行き先 x∞ = α/(α+β)（「ゲートの式」）。 */
export function steady(gate: Gate, v: number): number {
  const r = rates(gate, v);
  return r.alpha / (r.alpha + r.beta);
}

/** 時定数 τ = 1/(α+β)（ms、「ゲートの式」）。 */
export function timeConstant(gate: Gate, v: number): number {
  const r = rates(gate, v);
  return 1 / (r.alpha + r.beta);
}

// ---- 時定数の比較 ----
export const V_DOMAIN: [number, number] = [-80, 40];

/** V_DOMAIN を 0.5 mV 刻みで、x∞ か τ を描く点列（「時定数の比較」の図）。 */
export function gateCurve(gate: Gate, kind: 'steady' | 'tau'): Point[] {
  const points: Point[] = [];
  for (let v = V_DOMAIN[0]; v <= V_DOMAIN[1]; v += 0.5) {
    points.push({ x: v, y: kind === 'steady' ? steady(gate, v) : timeConstant(gate, v) });
  }
  return points;
}

/** AHP のゲート q の時定数 τ_q = 1/(α_q + 0.001) の範囲 [ms]。α_q = min(0.00002χ, 0.01) は χ = 0 で 0、χ ≥ 500 で上限（表1）。 */
export const Q_TAU: [number, number] = [1 / (0.01 + 0.001), 1 / 0.001];
/** Ca 濃度 χ の減衰の時定数 1/β_χ [ms]（Glossary）。 */
export const CHI_TAU = 1 / 0.075;

/** 電位で動くゲートの時定数の、V_DOMAIN の中での最小と最大 [ms]（電流と時定数の図）。 */
export function tauRange(gate: Gate): [number, number] {
  const taus = gateCurve(gate, 'tau').map(p => p.y);
  return [Math.min(...taus), Math.max(...taus)];
}

// ---- 区画ごとの密度（原著表3、CA3、mS/cm²）----
/** 行は g_Na, g_Ca, g_DR, g_A, g_AHP, g_C の順、列は区画 1〜19（1〜8 基底側、9 細胞体、10〜19 尖端側）。 */
export const DENSITY = [
  [0, 0, 0, 0, 0, 20, 0, 15, 30, 15, 0, 20, 0, 0, 0, 0, 0, 0, 0],
  [0, 5, 5, 12, 12, 12, 5, 8, 4, 8, 5, 17, 17, 17, 10, 10, 5, 5, 0],
  [0, 0, 0, 0, 0, 20, 0, 5, 15, 5, 0, 20, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0],
  [0, 5, 5, 10, 10, 10, 5, 20, 10, 20, 5, 15, 15, 15, 15, 15, 5, 5, 0],
];

// ---- 19 区画を解く（式(1)〜(4)、表1〜3、寸法は p.637、φ は Glossary）----
/** 区画の数と、細胞体の添字（原著の区画 9。添字は 0 始まりで、0〜7 が基底側、9〜18 が尖端側）。 */
export const COMPARTMENTS = 19;
export const SOMA = 8;
/** 区画の半径と長さ [cm]、面積 [cm²]（p.637）。 */
const RADIUS: number[] = [];
const LENGTH: number[] = [];
const AREA: number[] = [];
for (let k = 0; k < COMPARTMENTS; k++) {
  const part = k < SOMA ? 'basal' : k === SOMA ? 'soma' : 'apical';
  RADIUS.push(part === 'basal' ? 2.42e-4 : part === 'soma' ? 4.23e-4 : 2.89e-4);
  LENGTH.push(part === 'basal' ? 1.1e-2 : part === 'soma' ? 1.25e-2 : 1.2e-2);
  AREA.push(part === 'basal' ? 1.673e-5 : part === 'soma' ? 3.32e-5 : 2.188e-5);
}
/** Ca 電流を濃度 χ に直す係数 φ（Glossary）。細胞体とその両隣が大きい。 */
const PHI = [
  7769, 7769, 7769, 7769, 7769, 7769, 7769, 34530, 17402, 26404, 5941, 5941, 5941, 5941, 5941, 5941, 5941, 5941, 5941,
];
/** 内部抵抗率 [kΩ·cm]、膜容量 [µF/cm²]、χ の減衰 β_χ [1/ms]、漏れ [mS/cm²]。 */
const R_I = 0.1;
const C_M = 3;
const BETA_CHI = 0.075;
const G_LEAK = 0.1;
/** 逆転電位（静止からの相対電位 u、Glossary）。漏れは静止の 0。 */
const E_NA = 115;
const E_CA = 140;
const E_K = -15;

/** 隣どうしの軸方向コンダクタンス [mS]。k と k+1 の中心どうしの抵抗 r_k/2 + r_{k+1}/2 の逆数。 */
export function axialConductance(k: number): number {
  const r = (i: number) => (R_I * LENGTH[i]) / (Math.PI * RADIUS[i] ** 2);
  return 2 / (r(k) + r(k + 1));
}

/** 表引きする u の範囲と刻み [mV]。ゲートの行き先と、刻み dt での緩和の割合 e^{−dt/τ} を持つ。 */
const U_MIN = -100;
const U_MAX = 200;
const U_STEP = 0.05;

/** dt ごとに、8 個のゲートの行き先と緩和の割合の表を作る。 */
function gateTables(dt: number): { steady: Float64Array; decay: Float64Array }[] {
  const size = Math.round((U_MAX - U_MIN) / U_STEP) + 1;
  return GATES.map(gate => {
    const steadyTable = new Float64Array(size);
    const decay = new Float64Array(size);
    for (let i = 0; i < size; i++) {
      const v = U_MIN + i * U_STEP + REST;
      steadyTable[i] = steady(gate, v);
      decay[i] = Math.exp(-dt / timeConstant(gate, v));
    }
    return { steady: steadyTable, decay };
  });
}

/** 注入する区画（添字）と電流 [nA]。 */
export type Injection = { compartment: number; current: number };
/** 記録した時刻 [ms] と、区画ごとの膜電位 V [mV]・Ca のコンダクタンスの因子 s²r・AHP のゲート q。 */
export type Record = { time: number[]; v: number[][]; s2r: number[][]; q: number[][] };

/**
 * 静止から始めて、時刻 0 から一定の電流を duration [ms] 注入する。ゲートと q は指数で緩和させ（刻みの間は電位を一定とみなす）、
 * 膜電位と χ は前進 Euler で進める。刻み dt は原著と同じ 50 µs、every [ms] ごとに全区画を記録する（原著も 0.25 ms ごとに保存）。
 */
export function simulate(injection: Injection, duration: number, dt = 0.05, every = 0.25): Record {
  const tables = gateTables(dt);
  const conductance: number[] = [];
  for (let k = 0; k + 1 < COMPARTMENTS; k++) conductance.push(axialConductance(k));
  const u = new Float64Array(COMPARTMENTS);
  const x = GATES.map(gate => new Float64Array(COMPARTMENTS).fill(steady(gate, REST)));
  const chi = new Float64Array(COMPARTMENTS);
  const q = new Float64Array(COMPARTMENTS);
  const [m, h, n, a, b, s, r, c] = x;
  const record: Record = { time: [], v: [], s2r: [], q: [] };
  for (let k = 0; k < COMPARTMENTS; k++) {
    record.v.push([]);
    record.s2r.push([]);
    record.q.push([]);
  }
  const steps = Math.round(duration / dt);
  const stride = Math.round(every / dt);
  const injected = (injection.current * 1e-3) / AREA[injection.compartment];
  const next = new Float64Array(COMPARTMENTS);
  for (let step = 0; step <= steps; step++) {
    if (step % stride === 0) {
      record.time.push(step * dt);
      for (let k = 0; k < COMPARTMENTS; k++) {
        record.v[k].push(u[k] + REST);
        record.s2r[k].push(s[k] * s[k] * r[k]);
        record.q[k].push(q[k]);
      }
    }
    for (let k = 0; k < COMPARTMENTS; k++) {
      const at = Math.min(Math.max((u[k] - U_MIN) / U_STEP, 0), (U_MAX - U_MIN) / U_STEP - 1);
      const i = Math.floor(at);
      const f = at - i;
      for (let g = 0; g < GATES.length; g++) {
        const table = tables[g];
        const target = table.steady[i] + f * (table.steady[i + 1] - table.steady[i]);
        const decay = table.decay[i] + f * (table.decay[i + 1] - table.decay[i]);
        x[g][k] = target + (x[g][k] - target) * decay;
      }
      const alphaQ = Math.min(2e-5 * chi[k], 0.01);
      const tauQ = 1 / (alphaQ + 0.001);
      q[k] = alphaQ * tauQ + (q[k] - alphaQ * tauQ) * Math.exp(-dt / tauQ);
      const iCa = DENSITY[1][k] * s[k] * s[k] * r[k] * (u[k] - E_CA);
      const ionic =
        G_LEAK * u[k] +
        DENSITY[0][k] * m[k] * m[k] * h[k] * (u[k] - E_NA) +
        iCa +
        DENSITY[2][k] * n[k] * (u[k] - E_K) +
        DENSITY[3][k] * a[k] * b[k] * (u[k] - E_K) +
        DENSITY[4][k] * q[k] * (u[k] - E_K) +
        DENSITY[5][k] * c[k] * Math.min(1, chi[k] / 250) * (u[k] - E_K);
      let axial = 0;
      if (k > 0) axial += conductance[k - 1] * (u[k - 1] - u[k]);
      if (k + 1 < COMPARTMENTS) axial += conductance[k] * (u[k + 1] - u[k]);
      const outside = k === injection.compartment ? injected : 0;
      next[k] = u[k] + (dt / C_M) * (outside + axial / AREA[k] - ionic);
      chi[k] += dt * (-PHI[k] * AREA[k] * iCa - BETA_CHI * chi[k]);
    }
    u.set(next);
  }
  return record;
}

/** 区画 k の膜電位が level [mV] を下から越えた時刻 [ms]。Na の無い区画（尖端側 0.6λ など）では Ca スパイクの時刻になる。 */
export function crossings(record: Record, k: number, level = 0): number[] {
  const v = record.v[k];
  const times: number[] = [];
  for (let i = 1; i < v.length; i++) if (v[i - 1] < level && v[i] >= level) times.push(record.time[i]);
  return times;
}
