/** スライド rackauckas-ude の図の計算。原著 補足 S11.1.1 の Lotka–Volterra を RK4 で解き、UDE のネットが学ぶべき欠けた項を軌道に沿って出す。 */

type Point = { x: number; y: number };
export type Trace = { label: string; points: Point[]; dash?: string };

/** 原著 補足 S11.1.1 のパラメータと初期値。 */
export const ALPHA = 1.3;
export const BETA = 0.9;
export const GAMMA = 0.8;
export const DELTA = 1.8;
export const START: [number, number] = [0.44249296, 4.6280594];

/** 式(2) の右辺。 */
function rhs([x, y]: [number, number]): [number, number] {
  return [ALPHA * x - BETA * x * y, GAMMA * x * y - DELTA * y];
}

/** 式(2) を刻み dt で t = 0 から end まで RK4 で解き、時刻と (x, y) を返す。 */
export function lotkaVolterra(end: number, dt = 0.01): { t: number[]; x: number[]; y: number[] } {
  const t = [0];
  const x = [START[0]];
  const y = [START[1]];
  let u = START;
  const step = (a: [number, number], k: [number, number], h: number): [number, number] => [
    a[0] + h * k[0],
    a[1] + h * k[1],
  ];
  for (let n = 1; n <= Math.round(end / dt); n++) {
    const k1 = rhs(u);
    const k2 = rhs(step(u, k1, dt / 2));
    const k3 = rhs(step(u, k2, dt / 2));
    const k4 = rhs(step(u, k3, dt));
    u = [
      u[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
      u[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
    ];
    t.push(n * dt);
    x.push(u[0]);
    y.push(u[1]);
  }
  return { t, x, y };
}

/** 式(3) で U に任せた欠けた項 U₁ = −βxy、U₂ = γxy を、式(2) の軌道に沿って。 */
export function missingTermFigure(end = 12): { missing: Trace[] } {
  const { t, x, y } = lotkaVolterra(end);
  const along = (f: (k: number) => number) => t.map((tk, k) => ({ x: tk, y: f(k) }));
  return {
    missing: [
      { label: 'U₁ = −βxy', points: along(k => -BETA * x[k] * y[k]) },
      { label: 'U₂ = γxy', points: along(k => GAMMA * x[k] * y[k]) },
    ],
  };
}
