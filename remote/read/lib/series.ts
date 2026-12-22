// 系列（入力）を見せる口（compare・inputs）がどちらも使う、系列 1 つの引き方：見出し、点ごとの元のモデルの run、比べる区画、回し終えたモデルの列、元のモデルとの比べ。
// compare は実験の全部の系列に、inputs は選んだ系列 1 つに使うので、同じ区画の同じマスの値は両方で同じになる。
import type { Window } from '../../../shared/api/common.ts';
import type { ColumnView, InputView } from '../../../shared/api/inputs.ts';
import { type PlanEntry, type PlanSeries, pointsOf } from '../../../shared/spec.ts';
import { RUN, wavesOf } from '../../run/files.ts';
import type { PointRun, RunStatus } from '../../run/status.ts';
import type { SeriesMetrics } from './comparison.ts';
import { type Context, type Experiment, declared } from './context.ts';

/** 系列 1 つの見出しと、点ごとの元のモデルの run（宣言の点の順）。 */
export type Series = { input: InputView; originals: string[] };

/** 刺激が入る区間 [ms]（最初の点の入力で読む。duration を掃引しても決まる）。前後の silence_duration は電流が 0 の無刺激の区間で、掃引の 0 の点とは別のもの。 */
function stimulusOf(series: PlanSeries): Window {
  const { silence_duration: silence = 0, duration } = pointsOf(series)[0].input.spec.current_params;
  return [silence, duration - silence];
}

/** 点の run を宣言の点の順に並べる。宣言の点が resolved/ に無ければ投げる。 */
function ordered(plan: PlanEntry, name: string, points: PointRun[]): RunStatus[] {
  return pointsOf(plan.series[name]).map(({ name: point }) => {
    const found = points.find(p => p.point === point);
    return declared(found, `${plan.id} の ${name} の点 ${point}`).run;
  });
}

/** 系列 1 つ。宣言に無ければ投げ、元のモデルをまだ回していない点があれば null。 */
export function seriesOf(ctx: Context, { plan, status }: Experiment, name: string): Series | null {
  const series = plan.series[name];
  if (!series) throw new Error(`${plan.id} に入力 ${name} が無い`);
  const found = status.series.find(s => s.series === name);
  const originals = ordered(plan, name, declared(found, `${plan.id} の入力 ${name}`).points);
  if (originals.some(o => o.state !== 'done')) return null;
  const { spec, sweep } = series;
  const first = originals[0].id;
  const waves = wavesOf(ctx.files, first);
  const { units = {} } = ctx.files.json<{ units?: Record<string, string> }>(first, RUN.meta);
  const unit = sweep ? (units[sweep.param] ?? '') : '';
  const input: InputView = {
    name,
    param: sweep?.param ?? null,
    unit,
    values: sweep?.values ?? [],
    points: sweep ? sweep.values.map(v => `${sweep.param} = ${v} ${unit}`) : ['単発'],
    comps: Object.keys(waves.names),
    replaceTargets: series.replace_targets,
    stimulus: stimulusOf(series),
    duration: waves.duration,
    dt: waves.dt,
    spec: {
      target: spec.target,
      current_type: spec.current_type,
      stim: spec.stim ?? 'soma',
      current_params: spec.current_params,
    },
    original: originals.map(o => ({ state: o.state, run: o.id })),
    trained: status.models.filter(m => originals.some(o => o.id === m.train?.id)).map(m => m.model),
  };
  return { input, originals: originals.map(o => o.id) };
}

/** 比べる区画。頼まれた名前が無ければ投げ、省けば置き換えた区画のうち刺激する区画（発火を測る所）、無ければ最初に置き換える区画。 */
export function compOf(input: InputView, comp: string | undefined): string {
  const stim = input.replaceTargets.includes(input.spec.stim) ? input.spec.stim : undefined;
  const chosen = comp ?? stim ?? input.replaceTargets[0] ?? input.comps[0];
  if (!input.comps.includes(chosen))
    throw new Error(`${input.name} に区画 ${chosen} が無い（${input.comps.join('、')}）`);
  return chosen;
}

/** 系列を全部の点で回し終えたモデルの列（宣言の順）。runs は点ごとの run（宣言の点の順）。models で絞る。 */
function columnsOf({ plan, status }: Experiment, input: string, models?: string[]): ColumnView[] {
  return plan.pairs.flatMap(({ model, series }) => {
    if (series !== input || (models && !models.includes(model))) return [];
    const pair = status.pairs.find(p => p.series === input && p.model === model);
    return pair?.state === 'done' ? [{ model, runs: ordered(plan, input, pair.points).map(r => r.id) }] : [];
  });
}

/** 系列 1 つの、区画 comp での、回し終えたモデルの列（models で絞る）と元のモデルとの比べ。 */
export function comparedOf(
  ctx: Context,
  experiment: Experiment,
  { input, originals }: Series,
  comp: string,
  models?: string[],
): { columns: ColumnView[]; metrics: SeriesMetrics } {
  const columns = columnsOf(experiment, input.name, models);
  const runs = Object.fromEntries(columns.map(c => [c.model, c.runs]));
  return { columns, metrics: ctx.metrics({ originals, columns: runs, comp, values: input.values }) };
}
