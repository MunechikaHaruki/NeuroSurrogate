// 元のモデルの全区画の図：区画ごとの膜電位・内部電流・ゲートと、ゲートでない状態。
import type { WholeWaves } from '../../../shared/api/inputs.ts';
import type { Waves } from '../../run/files.ts';
import { type Span, line } from '../lib/waves.ts';

/** 1 列の有限な値がどれも 0〜1 に収まるか（ゲートの開いている割合か）。目録の gate の印は Traub の Ca 濃度 XI のような状態にも付くので、ゲートの図に載せるかは値で分ける。 */
export function isFraction(values: Float64Array): boolean {
  const slack = 1e-6;
  return values.every(v => !Number.isFinite(v) || (v >= -slack && v <= 1 + slack));
}

/** 元のモデルの波形 waves の、区画 comps（持たない名前は飛ばす）の線。 */
export function wholeOf(waves: Waves, comps: string[], span: Span): WholeWaves {
  const whole: WholeWaves = { voltage: [], internal: [], gates: [], states: [] };
  for (const comp of comps) {
    const id = waves.names[comp];
    if (id === undefined) continue;
    whole.voltage.push({ label: comp, points: line(waves.column(id, 'V'), span) });
    const internal = waves.internal(id);
    if (internal) whole.internal.push({ label: comp, points: line(internal, span) });
    for (const gate of waves.gates(id)) {
      const values = waves.column(id, gate);
      const drawn = { label: comps.length > 1 ? `${gate}（${comp}）` : gate, points: line(values, span) };
      (isFraction(values) ? whole.gates : whole.states).push(drawn);
    }
  }
  return whole;
}
