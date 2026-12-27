// どの口も最初に引くもの：答えを組むのに要る読み方（Context）と、頼まれた実験の宣言の写し（resolved/plans.json）と状態。
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Measures, PlanEntry, PlanModel, Plans } from '../../../shared/spec.ts';
import type { RunFiles } from '../../run/files.ts';
import { resolvedDir } from '../../run/places.ts';
import { type ExperimentStatus, experimentStatus } from '../../run/status.ts';
import type { SeriesMetrics, SeriesRequest } from './comparison.ts';

/** 答えを組むのに要るもの。runs の置き場、run のファイルの読み方、系列の比べ（頼み方ごとに覚える）。 */
export type Context = { runs: string; files: RunFiles; metrics: (request: SeriesRequest) => SeriesMetrics };

/** 実験 1 つの、宣言の写し（並びは宣言の順）と run の状態（並びは名前の順）。 */
export type Experiment = { plan: PlanEntry; status: ExperimentStatus };

/** 宣言の写し。手元が resolved/ と一緒に送る。 */
export function plans(): Plans {
  const file = join(resolvedDir(), 'plans.json');
  if (!existsSync(file)) throw new Error('resolved/plans.json が無い（手元で bun local/cli.ts write して送る）');
  return JSON.parse(readFileSync(file, 'utf8')) as Plans;
}

/** 数え方と物差し（宣言が決めた値）。 */
export const measures = (): Measures => plans().measures;

/** 実験を id で引く。宣言に無ければ投げる。 */
export function experimentOf(runs: string, id: string): Experiment {
  const plan = plans().experiments.find(e => e.id === id);
  if (!plan) throw new Error(`実験 ${id} が宣言に無い`);
  return { plan, status: experimentStatus(runs, id) };
}

/** 宣言の名前で引いた状態。宣言にあって resolved/ に無ければ、what の名前で投げる。 */
export function declared<T>(entry: T | undefined, what: string): T {
  if (entry === undefined)
    throw new Error(`${what} の spec が resolved/ に無い（手元で bun local/cli.ts write して送る）`);
  return entry;
}

/** 実験のモデルを名前で引く。宣言に無ければ投げる。 */
export function modelOf(plan: PlanEntry, name: string): PlanModel {
  const model = plan.models.find(m => m.name === name);
  if (!model) throw new Error(`${plan.id} にモデル ${name} が無い`);
  return model;
}
