// 宣言（./config/experiments.ts）を、送る宣言の写し（plans.json の PlanEntry）にする。学習の系列を足し、名前と中身の約束を確かめる。
import { digest } from '../../shared/hash.ts';
import { type PlanEntry, type PlanSeries, type SimSpec, pointsOf, replacedIn } from '../../shared/spec.ts';
import type { Experiment } from './config/experiments.ts';

/** 元のモデルの列の名前（モデルの名前に使わない）。 */
export const ORIGINAL = 'original';

/** 学習の系列の名前：電流の種類と長さ（train-9000）。 */
const trainName = ({ current_type, current_params, stim = 'soma' }: SimSpec): string => `${current_type.replaceAll('&', '-')}-${current_params.duration}${stim === 'soma' ? '' : `-${stim}`}`;

/** 中身が同じものが二つあれば投げる。 */
function distinct(what: string, items: [string, unknown][]): void {
  const seen = new Map<string, string>();
  for (const [name, value] of items) {
    const key = digest(value);
    const same = seen.get(key);
    if (same !== undefined) throw new Error(`${what} ${same} と ${name} は中身が同じ`);
    seen.set(key, name);
  }
}

/** 実験 1 つの写し。学習の入力は系列として先頭に足す（元のモデルの run が学習データになり、モデルはそこでは回さない）。 */
export function planOf({ id, models, inputs, bench }: Experiment): PlanEntry {
  const training: Record<string, PlanSeries> = {};
  for (const { data } of Object.values(models)) if (data) training[trainName(data)] ??= { spec: data, sweep: null };
  const series = { ...training, ...inputs };

  for (const name of [...Object.keys(models), ...Object.keys(series)])
    if (!/^[a-z0-9-]+$/.test(name) || name === ORIGINAL) throw new Error(`${id}：名前 ${name} は小文字と数字と - だけ（${ORIGINAL} は除く）`);
  for (const name of Object.keys(training)) if (name in inputs) throw new Error(`${id}：入力 ${name} は学習の系列の名前と重なる`);
  distinct(`${id} のモデル`, Object.entries(models));
  distinct(`${id} の入力の点`, [
    ...Object.entries(series).flatMap(([name, s]) => pointsOf(s).map((p): [string, unknown] => [`${name}/${p.name}`, p.input])),
  ]);
  for (const [name, { data }] of Object.entries(models))
    if (data && digest(training[trainName(data)]!.spec) !== digest(data)) throw new Error(`${id}：${name} の学習の入力が、同じ名前 ${trainName(data)} のほかの入力と違う`);
  for (const [model, config] of Object.entries(models))
    for (const [input, { spec }] of Object.entries(inputs))
      if (replacedIn(config, spec).length === 0) throw new Error(`${id}：${model} は ${input} の区画をどれも置き換えない`);
  if (bench && !(bench.input in inputs)) throw new Error(`${id}：実測の入力 ${bench.input} が無い`);
  for (const name of bench?.models ?? []) if (!(name in models)) throw new Error(`${id}：実測のモデル ${name} が無い`);

  return {
    id,
    models: Object.entries(models).map(([name, config]) => ({ name, config })),
    series,
    pairs: Object.keys(models).flatMap(model => Object.keys(inputs).map(name => ({ model, series: name }))),
    benches: bench
      ? [null, ...bench.models].map(model => ({ name: model ?? ORIGINAL, model, series: bench.input, cells: bench.cells, ncu: bench.ncu }))
      : [],
  };
}
