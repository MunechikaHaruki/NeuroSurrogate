// 学習器の右辺を関数として見るもの：右辺の格子（rhs/field.json）と、潜在 1 本の学習器を元のゲートの言葉（定常値と時定数）で読んだ比べと、KAM + 補正の補正の項だけの格子。
import type { Line } from '../../../shared/api/common.ts';
import type { CorrectionField, RhsField } from '../../../shared/api/model.ts';
import type { DecodeJson, FieldJson, RhsJson } from '../../run/files.ts';
import { decodeAt } from '../lib/decode.ts';
import { type GateCurve, gateCurvesOf } from '../lib/python.ts';
import { factorOf, monomialOf, ratesOf } from './equations.ts';

/** 格子の値。有限でない所は null。 */
type Grid = (number | null)[][];

/** 右辺の 1 列（V を固定した z の並びの値 f）の、安定な 0（z の増える向きに正から負へ横切る所）の z と、そこでの傾き ∂f/∂z。
 * 安定な 0 が 2 つ以上あれば、前の列の z（near）に近いもの。無ければ null。 */
export function stableRoot(
  z: number[],
  f: (number | null)[],
  near: number | null,
): { z: number; slope: number } | null {
  let best: { z: number; slope: number } | null = null;
  for (let i = 0; i + 1 < z.length; i++) {
    const a = f[i];
    const b = f[i + 1];
    if (a === null || b === null || !(a > 0 && b <= 0)) continue;
    const root = z[i] + (a / (a - b)) * (z[i + 1] - z[i]);
    const slope = (b - a) / (z[i + 1] - z[i]);
    if (best === null || (near !== null && Math.abs(root - near) < Math.abs(best.z - near))) best = { z: root, slope };
  }
  return best;
}

/** 右辺の格子（z の行 × V の列）から、V ごとの z∞(V) と τ(V) = −1/(∂f/∂z) の線を求める。安定な 0 の無い V は飛ばす。 */
export function steadyOf(V: number[], z: number[], grid: Grid): Record<'steady' | 'tau', Line['points']> {
  const steady: Line['points'] = [];
  const tau: Line['points'] = [];
  let near: number | null = null;
  V.forEach((x, col) => {
    const root = stableRoot(
      z,
      grid.map(row => row[col]),
      near,
    );
    if (root === null) return;
    near = root.z;
    steady.push({ x, y: root.z });
    if (root.slope < 0) tau.push({ x, y: -1 / root.slope });
  });
  return { steady, tau };
}

/** 右辺の格子に、群のゲートごとの元のゲートとの比べを添える（潜在が 2 本以上なら null）。
 * 学習器の側は、右辺の格子から求めた z∞(V) を decode の曲線でゲートに戻したもの（曲線の範囲の外の z は戻せないので飛ばす）と τ(V)。元のゲートの側は区画の型の式の x̄(V) と τ(V)。 */
export function fieldOf({ V, latents }: FieldJson, decode: DecodeJson, cell: string): RhsField {
  if (latents.length !== 1) return { V, latents, gates: null };
  const learned = steadyOf(V, latents[0].z, latents[0].learned);
  const [axis] = decode.axes;
  const inside = learned.steady.filter(p => p.y >= axis.z[0] && p.y <= axis.z[axis.z.length - 1]);
  const curves = gateCurvesOf(cell, decode.gates, V);
  const pair = (original: number[], points: Line['points']): Line[] => [
    { label: '元のゲート', points: V.map((x, i) => ({ x, y: original[i] })) },
    { label: '学習器', points },
  ];
  const gates = decode.gates.map((gate, g) => ({
    gate,
    steady: pair(
      curves[g].steady,
      inside.map(p => ({ x: p.x, y: decodeAt(axis.z, axis.gates[g], p.y) })),
    ),
    tau: pair(curves[g].tau, learned.tau),
  }));
  return { V, latents, gates };
}

/** KAM + 補正の補正の項だけを、右辺の格子 (V, z) の上で計算する。土台が KAM の補正でなければ、潜在が 1 本でなければ、読めない項があれば null。 */
export function correctionOf(
  own: RhsJson,
  { V, latents }: FieldJson,
  cell: string,
  gates: string[],
): CorrectionField | null {
  if (own.kind !== 'closure' || own.base !== 'kam' || latents.length !== 1) return null;
  const terms = own.features.flatMap((feature, k) => {
    const factor = factorOf(feature);
    const [rates, monomial] = [ratesOf(factor.rate), monomialOf(factor.monomial)];
    return rates && monomial ? [{ xi: own.xi[0][k], rates, monomial }] : [];
  });
  if (terms.length < own.features.length) return null;
  const curves = new Map(gateCurvesOf(cell, gates, V).map((curve, g) => [gates[g].toLowerCase(), curve]));
  /** V の i 番目での、項のレートの因子の値（因子が無ければ 1）。 */
  const factorAt = (rates: (typeof terms)[number]['rates'], i: number): number =>
    rates.length === 0 ? 1 : rates.reduce((sum, r) => sum + rateAt(curves.get(r.gate), r.kind, i), 0);
  const anchor = own.anchor === true;
  const z = latents[0].z;
  const values = z.map(zz =>
    V.map((v, i) => {
      let sum = 0;
      for (const { xi, rates, monomial } of terms) sum += xi * factorAt(rates, i) * monomial(zz, v);
      if (!Number.isFinite(sum)) return null;
      return anchor ? (zz - v) * sum : sum;
    }),
  );
  return { V, z, values, anchor };
}

/** 格子の i 番目の V でのレート。定常値と時定数から α = x̄/τ、β = (1 − x̄)/τ で戻す。曲線の無いゲートは NaN。 */
function rateAt(curve: GateCurve | undefined, kind: 'alpha' | 'beta', i: number): number {
  if (!curve) return NaN;
  return (kind === 'alpha' ? curve.steady[i] : 1 - curve.steady[i]) / curve.tau[i];
}
