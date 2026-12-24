// 研究報告のスライドの、学習に使っていない「時間で変わる電流」9 本と、その一致率 Γ の引き方。表 gamma.svelte と groups.svelte が使う。
import type { CompareReply } from '../../../shared/api/compare.ts';

/** 電流 1 本。input は系列、point は掃引の点。span は見出しの波形に描く長さ [ms]（形が見える長さを電流ごとに選ぶ）。 */
export type Varying = { input: string; point: number; span: number; label: string };

/** ランダム電流（乱数の種を変えた 4 本）と、そのほかの 5 本。 */
export const RANDOM: Varying[] = [
  { input: 'kistler', point: 0, span: 200, label: 'ランダム' },
  { input: 'kistler-seeds', point: 0, span: 200, label: 'ランダム' },
  { input: 'kistler-seeds', point: 1, span: 200, label: 'ランダム' },
  { input: 'kistler-seeds', point: 2, span: 200, label: 'ランダム' },
];
export const OTHERS: Varying[] = [
  { input: 'quasi', point: 0, span: 600, label: '準周期' },
  { input: 'synapse', point: 0, span: 400, label: 'シナプス' },
  { input: 'chirp', point: 0, span: 900, label: 'チャープ' },
  { input: 'pulse', point: 0, span: 400, label: '矩形' },
  { input: 'dendrite-kistler', point: 0, span: 200, label: '樹状突起' },
];
export const VARYING = [...RANDOM, ...OTHERS];

/** モデル model の、9 本の Γ。まだ無い値は NaN。 */
export function gammasOf(reply: CompareReply, model: string): number[] {
  return VARYING.map(c => reply.series.find(s => s.input === c.input)?.cells[model]?.[c.point]?.gamma ?? NaN);
}

/** 平均。 */
export function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** 標本の標準偏差（n − 1 で割る）。 */
export function deviation(values: number[]): number {
  const center = mean(values);
  return Math.sqrt(values.reduce((sum, v) => sum + (v - center) ** 2, 0) / (values.length - 1));
}
