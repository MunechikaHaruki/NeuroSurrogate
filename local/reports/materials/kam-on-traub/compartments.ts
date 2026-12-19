// Traub 19 区画の区画の種類ごとに、KAM でまとめるゲートの組を式(10)で順位付ける。DOM に触らない。
// 区画ごとの最大コンダクタンスと寸法は原著の表 3 と p.637（研究コードの Python の traub19 と同じ値）。
// 判定は ./traub.ts と同じく、全状態が静止電位で定常な点で、効きの符号がそろう組の式(10)の左辺の最大を見る。
// 読む電位は、どの区画も細胞の静止電位として soma の平衡点（./traub.ts の equilibria(0)[0]、約 −69 mV）にそろえる。
// 区画を切り離して求めると、Na と Ca を持つ樹状突起は脱分極した電位でしか釣り合わず、つながった細胞の静止状態を表さないため。
// 種類の中で区画ごとに値が違うので、種類の値はその中で一番悪い区画の値にする。
// m は膜電位の側に残し、q は定常値が膜電位でなく Ca 濃度 χ で決まる（原著の対象外）ので、どちらも組に入れない。
import { type GateName, equilibria, rates, sensitivity, speed, steady, steadySlope } from './traub.ts';
import spec from '../../../../remote/neurosurrogate/physics/traub.json';

/** まとめる候補のゲート。定常値が膜電位だけで決まる、m 以外のゲート。 */
export type Gate = Exclude<GateName, 'm'>;
/** 1 つの区画の最大コンダクタンス（mS/cm²）と、Ca の流入から χ への係数 φ·面積。 */
type Compartment = { Na: number; DR: number; A: number; C: number; Ca: number; kappa: number };

const NA = [0, 0, 0, 0, 0, 20, 0, 15, 30, 15, 0, 20, 0, 0, 0, 0, 0, 0, 0];
const DR = [0, 0, 0, 0, 0, 20, 0, 5, 15, 5, 0, 20, 0, 0, 0, 0, 0, 0, 0];
const A = [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const C = [0, 5, 5, 10, 10, 10, 5, 20, 10, 20, 5, 15, 15, 15, 15, 15, 5, 5, 0];
const AHP = [0, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0];
const CA = [0, 5, 5, 12, 12, 12, 5, 8, 4, 8, 5, 17, 17, 17, 10, 10, 5, 5, 0];
const PHI = [
  7769, 7769, 7769, 7769, 7769, 7769, 7769, 34530, 17402, 26404, 5941, 5941, 5941, 5941, 5941, 5941, 5941, 5941, 5941,
];
const AREA = [
  1.673e-5, 1.673e-5, 1.673e-5, 1.673e-5, 1.673e-5, 1.673e-5, 1.673e-5, 1.673e-5, 3.32e-5, 2.188e-5, 2.188e-5, 2.188e-5,
  2.188e-5, 2.188e-5, 2.188e-5, 2.188e-5, 2.188e-5, 2.188e-5, 2.188e-5,
];

/** 区画 i（0〜18、8 が soma）。 */
function compartment(i: number): Compartment {
  return { Na: NA[i], DR: DR[i], A: A[i], C: C[i], Ca: CA[i], kappa: PHI[i] * AREA[i] };
}

/** 区画の種類。持つチャネルが同じ区画をまとめる。受動の 2 区画（c00、c18）はゲートを持たないので並べない。 */
export const compartmentTypes: { name: string; label: string; indices: number[] }[] = [
  { name: 'soma', label: 'soma', indices: [8] },
  { name: 'nadr', label: 'Na・DR（4 区画）', indices: [5, 7, 9, 11] },
  {
    name: 'ca',
    label: 'Ca だけ（12）',
    indices: [1, 2, 3, 4, 6, 10, 12, 13, 14, 15, 16, 17],
  },
];

/** 式(10)を読む電位（mV）。soma の平衡点。 */
export const REST = equilibria(0)[0];
const E = spec.reversal;

/** 電位 v で定常な χ。dχ/dt = −κ I_Ca − 0.075 χ = 0 の解。c の電流に掛かる因子 min(1, χ/250) に使う。 */
function steadyChi(c: Compartment, v: number): number {
  const r = rates(v);
  const s = steady(r.s);
  return (-c.kappa * c.Ca * s * s * steady(r.r) * (v - E.Ca)) / 0.075;
}
/** ∂I/∂x：全イオン電流のゲート x による偏微分。ほかのゲートは v での定常値に置く。 */
function currentSlope(c: Compartment, x: Gate, v: number): number {
  const r = rates(v);
  if (x === 'h') return c.Na * steady(r.m) ** 2 * (v - E.Na);
  if (x === 'n') return c.DR * (v - E.K);
  if (x === 'a') return c.A * steady(r.b) * (v - E.K);
  if (x === 'b') return c.A * steady(r.a) * (v - E.K);
  if (x === 's') return c.Ca * 2 * steady(r.s) * steady(r.r) * (v - E.Ca);
  if (x === 'r') return c.Ca * steady(r.s) ** 2 * (v - E.Ca);
  return c.C * Math.min(1, steadyChi(c, v) / 250) * (v - E.K);
}
/** 感度 D_x = (∂I/∂x) x̄'(v)。 */
function sensitivityOf(c: Compartment, x: Gate, v: number): number {
  return currentSlope(c, x, v) * steadySlope(x, v);
}

/** 区画 i が持つ候補のゲート。 */
export function gatesOf(i: number): Gate[] {
  const c = compartment(i);
  const gates: Gate[] = [];
  if (c.Na) gates.push('h');
  if (c.DR) gates.push('n');
  if (c.A) gates.push('a', 'b');
  if (c.Ca) gates.push('s', 'r');
  if (c.C) gates.push('c');
  return gates;
}

/** 組 1 つの式(10)の左辺の最大。効きの符号がそろわなければ Infinity（KAM の条件 1 を満たさない）。 */
export function groupValue(i: number, group: Gate[]): number {
  const c = compartment(i);
  const d = group.map(x => sensitivityOf(c, x, REST));
  const k = group.map(x => speed(rates(REST)[x]));
  if (!d.every(value => Math.sign(value) === Math.sign(d[0]) && value !== 0)) return Infinity;
  let total = 0;
  for (const value of d) total += value;
  let mean = 0;
  let speeds = 0;
  for (let j = 0; j < group.length; j++) {
    mean += (d[j] / total) * k[j];
    speeds += k[j];
  }
  let worst = 0;
  for (const value of k) worst = Math.max(worst, Math.abs(mean - value) / speeds);
  return worst;
}

/** gates を組に分ける分け方を全部並べる。組の中の並びと組の並びは問わない。1 つだけの組はまとめないゲート。 */
function partitions(gates: Gate[]): Gate[][][] {
  if (gates.length === 0) return [[]];
  const [head, ...tail] = gates;
  const out: Gate[][][] = [];
  for (const rest of partitions(tail)) {
    out.push([[head], ...rest]);
    for (let j = 0; j < rest.length; j++) out.push(rest.map((block, k) => (k === j ? [head, ...block] : block)));
  }
  return out;
}
/** 分け方で減る変数の数。組ごとに（ゲートの数 − 1）を足す。 */
function reductionOf(blocks: Gate[][]): number {
  let total = 0;
  for (const block of blocks) total += block.length - 1;
  return total;
}

/** 一番よい組。blocks はまとめる組（2 つ以上のもの）の並び、value は種類の中の一番悪い区画での式(10)の値。候補が無ければ null。 */
export type Best = { blocks: Gate[][]; value: number } | null;

/** 区画の種類ごとに、ちょうど reduce 変数を減らす分け方のうち、式(10)が一番よいものを選ぶ。 */
export function bestGroups(indices: number[], reduce: number): Best {
  let best: Best = null;
  for (const all of partitions(gatesOf(indices[0]))) {
    if (reductionOf(all) !== reduce) continue;
    const blocks = all.filter(block => block.length > 1);
    let value = 0;
    for (const i of indices) for (const group of blocks) value = Math.max(value, groupValue(i, group));
    if (!Number.isFinite(value)) continue;
    if (best === null || value < best.value) best = { blocks, value };
  }
  return best;
}

/** 区画の種類で減らせる変数の数の最大（効きの符号がそろう組だけで）。 */
export function maxReduction(indices: number[]): number {
  let most = 0;
  const gates = gatesOf(indices[0]);
  for (let reduce = 1; reduce < gates.length; reduce++) if (bestGroups(indices, reduce) !== null) most = reduce;
  return most;
}

// ---- ゲートの性質と、1 細胞の持ち越す状態の数（スライドの説明の表） ----

/** soma の静止電位でのゲート 1 つの性質。sign は膜電位への効き D の符号（0 は効かない）、speed は緩和の速さ k（ms⁻¹）。
 * invertible は定常値が膜電位だけで決まり、静止電位の近くで逆に解けるか（傾き x̄' が 0 でない）。 */
export type GateProperty = { gate: GateName | 'q'; sign: number; speed: number | null; invertible: boolean };

/** soma（区画 8）の静止電位での、全ゲートの性質。q は定常値が χ で決まるので、速さも逆に解けるかも持たない。 */
export function gateProperties(): GateProperty[] {
  const soma = compartment(8);
  const rate = rates(REST);
  const rows: GateProperty[] = [];
  rows.push({ gate: 'm', sign: Math.sign(sensitivity('m', REST)), speed: speed(rate.m), invertible: steadySlope('m', REST) !== 0 });
  for (const gate of gatesOf(8)) {
    const slope = steadySlope(gate, REST);
    rows.push({ gate, sign: Math.sign(currentSlope(soma, gate, REST) * slope), speed: speed(rate[gate]), invertible: slope !== 0 });
  }
  rows.push({ gate: 'q', sign: 1, speed: null, invertible: false });
  return rows;
}

/** 区画 i が刻みをまたいで持ち越す状態の数（V、持つチャネルのゲート、q、χ）から、groups でまとめて減る数を引いたもの。 */
export function stateCount(i: number, groups: Gate[][]): number {
  const c = compartment(i);
  let count = 1;
  if (c.Na) count += 2;
  if (c.DR) count += 1;
  if (c.A) count += 2;
  if (c.Ca) count += 3;
  if (c.C) count += 1;
  if (AHP[i]) count += 1;
  for (const group of groups) count -= group.length - 1;
  return count;
}

/** 状態の数を比べるモデル。groups は区画の種類の name ごとのまとめる組。 */
export const stateModels: { label: string; groups: Record<string, Gate[][]> }[] = [
  { label: '元のモデル', groups: {} },
  { label: '今のモデル', groups: { soma: [['h', 'n', 'a', 'c']], nadr: [['h', 'n', 'c']] } },
  { label: 'r も入れる', groups: { soma: [['h', 'n', 'a', 'r', 'c']], nadr: [['h', 'n', 'r', 'c']], ca: [['r', 'c']] } },
];

/** 1 細胞（19 区画）の持ち越す状態の数。区画の種類ごとの小計と、受動の 2 区画を含む合計。 */
export function cellStates(groups: Record<string, Gate[][]>): { byType: number[]; total: number } {
  const byType: number[] = [];
  let total = 2;
  for (const type of compartmentTypes) {
    let sum = 0;
    for (const i of type.indices) sum += stateCount(i, groups[type.name] ?? []);
    byType.push(sum);
    total += sum;
  }
  return { byType, total };
}
