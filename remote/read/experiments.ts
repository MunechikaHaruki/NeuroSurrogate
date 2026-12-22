// 左の目次（実験の目次）と実験の見出し（実験 1 つ）の答え。宣言の写し（resolved/plans.json）と run の状態（../run/status.ts）から、宣言の順に組む。
// 宣言そのものは読まない（手元の local/ は import しない）。読むのは手元が書いて送った plans.json と resolved/ の spec と runs だけ。
import type { State } from '../../shared/api/common.ts';
import type { ExperimentView, Experiments, NamedRun, Progress, Rerun, RunKind } from '../../shared/api/experiments.ts';
import { type IndexEntry, scan } from '../run/places.ts';
import type { ExperimentStatus } from '../run/status.ts';
import { COINCIDENCE_WINDOW } from './lib/comparison.ts';
import { type Context, type Experiment, declared, experimentOf, plans } from './lib/context.ts';

/** Γ で「発火の時刻まで合う」とみなす線（見せ方の線で、比べ方の物差しではない）。 */
const GAMMA_LINE = 0.9;

/** 実験が回す計算（モデル・組・GPU の実測）の状態。進み具合と回っている数はこれで数える。 */
function statesOf({ status }: Experiment): State[] {
  return [...status.models, ...status.pairs, ...status.benches].map(r => r.state);
}

/** 実験の進み具合。置換できない組は済んだものとして数える。回す run が無ければ未着手。 */
function progressOf(experiment: Experiment): Progress {
  if (Object.keys(experiment.plan.series).length === 0) return '未着手';
  const states = statesOf(experiment);
  if (states.includes('running')) return '計算中';
  if (!states.includes('todo')) return '結果あり';
  return states.includes('done') ? '途中' : '未着手';
}

/** 実験が使う run（学習器・モデル・元のモデル（学習の入力も）・組・GPU の実測）を置き場（id の先頭）ごとに、回した数と全部の数と、回した run の計算にかかった秒の和。 */
function rerunCost(status: ExperimentStatus, index: IndexEntry[]): Rerun {
  const ids = new Set(
    [
      ...status.models.flatMap(m => [m.run, ...m.parts]),
      ...[...status.series, ...status.pairs].flatMap(s => s.points.map(p => p.run)),
      ...status.benches.map(b => b.run),
    ].map(run => run.id),
  );
  const places: Rerun['places'] = {
    parts: { done: 0, total: 0 },
    models: { done: 0, total: 0 },
    inputs: { done: 0, total: 0 },
    bench: { done: 0, total: 0 },
  };
  const elapsed = new Map(index.map(r => [r.id, r.elapsed]));
  let seconds = 0;
  for (const id of ids) {
    const place = places[id.split('/')[0] as RunKind];
    place.total += 1;
    const spent = elapsed.get(id);
    if (spent === undefined) continue;
    seconds += spent;
    place.done += 1;
  }
  return { seconds, places };
}

/** 実験のモデル（宣言の順）の状態。 */
function modelsOf({ plan, status }: Experiment): ExperimentStatus['models'] {
  return plan.models.map(m =>
    declared(
      status.models.find(s => s.model === m.name),
      `${plan.id} のモデル ${m.name}`,
    ),
  );
}

/** 実験のモデルが使う学習器（モデルの宣言の順に、重ねずに）。 */
function partsOf(experiment: Experiment): NamedRun[] {
  const parts = new Map(modelsOf(experiment).flatMap(m => m.parts.map(p => [p.name, p.state] as const)));
  return [...parts].map(([name, state]) => ({ name, state }));
}

/** 実験の目次。実験は宣言の順。 */
export function experiments({ runs }: Context): Experiments {
  const index = scan(runs);
  const all = plans().experiments.map(plan => experimentOf(runs, plan.id));
  return {
    experiments: all.map(experiment => {
      const { plan, status } = experiment;
      return {
        id: plan.id,
        description: plan.description,
        progress: progressOf(experiment),
        rerun: rerunCost(status, index),
        runs: {
          parts: partsOf(experiment).map(p => p.name),
          models: plan.models.map(m => m.name),
          inputs: Object.keys(plan.series),
          bench: plan.benches.map(b => b.name),
        },
      };
    }),
    running: all.flatMap(statesOf).filter(s => s === 'running').length,
    runs: index.length,
    measures: { coincidenceWindow: COINCIDENCE_WINDOW, gammaLine: GAMMA_LINE },
  };
}

/** 実験 1 つの設定と、回す組の状態。並びは宣言の順。 */
export function experiment({ runs }: Context, id: string): ExperimentView {
  const own = experimentOf(runs, id);
  const { plan, status } = own;
  return {
    id,
    description: plan.description,
    declared: plan.declared,
    inputs: Object.keys(plan.series),
    models: modelsOf(own).map((m, i) => ({
      name: m.model,
      train: m.train?.name ?? null,
      parts: m.parts.map(p => p.name),
      groups: plan.models[i].config.groups.map(({ gates, comps }) => ({ gates, comps: comps ?? null })),
    })),
    parts: partsOf(own),
    pairs: plan.pairs.map(({ series, model }) => {
      const pair = status.pairs.find(p => p.series === series && p.model === model);
      return { input: series, model, state: declared(pair, `${id} の組 ${series} × ${model}`).state };
    }),
    benches: plan.benches.map(({ name }) => {
      const bench = status.benches.find(b => b.bench === name);
      return { name, state: declared(bench, `${id} の実測 ${name}`).state };
    }),
  };
}
