// 実験の状態。resolved/ の実験ごとに、モデル（とその学習器・学習の入力）・系列と組・GPU の実測の置き場と状態を組んで返す。並びは名前の順で、宣言の順には答えを組む側（../read/）が宣言の写しで並べる。
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { State } from '../../shared/api/common.ts';
import type { Spec } from '../../shared/spec.ts';
import { dirOf, pointsTo, resolvedDir, runState, specAt } from './places.ts';

/** resolved/ の spec 1 つの名前・場所・状態。id は runs/ の下の置き場、spec は resolved/ の下のパス。 */
export type RunStatus = { name: string; id: string; spec: string; state: State };
/** 系列の掃引の点 1 つの run。point は点の名前（shared/spec.ts の pointsOf）。 */
export type PointRun = { point: string; run: RunStatus };
/** 実験（resolved/ の下のディレクトリ）1 つの状態。どの state も、回っている run（書きかけ）も見た状態。 */
export type ExperimentStatus = {
  /** モデルごとの組み立ての run と、組んだ学習器（群の順）と、学習した入力の元のモデル（name は学習の系列の名前。学習しない KAM のモデルは null）。state は学習器と学習の入力も見た状態。 */
  models: { model: string; state: State; run: RunStatus; parts: RunStatus[]; train: RunStatus | null }[];
  /** 系列ごとの、掃引の点ごとの元のモデル。 */
  series: { series: string; points: PointRun[] }[];
  /** 系列 × モデルごとの、掃引の点ごとの置き換えたモデル。state は点を合わせた状態（pairState）。 */
  pairs: { series: string; model: string; state: State; points: PointRun[] }[];
  benches: { bench: string; state: State; run: RunStatus }[];
};

/** resolved/ の spec 1 つと、その名前・置き場・状態。 */
function read(runs: string, path: string, name: string): { spec: Spec; run: RunStatus } {
  const spec = specAt(path);
  const id = dirOf(spec);
  return { spec, run: { name, id, spec: path, state: runState(runs, id) } };
}

/** resolved/ の下のディレクトリ dir の、.json の名前（.json を除いたもの）を名前の順に。無ければ空。 */
function specNames(dir: string): string[] {
  const path = join(resolvedDir(), dir);
  if (!existsSync(path)) return [];
  return readdirSync(path)
    .filter(f => f.endsWith('.json'))
    .map(f => f.slice(0, -'.json'.length))
    .sort();
}

/** resolved/ の下のディレクトリ dir の、ディレクトリの名前を名前の順に。無ければ空。 */
function subdirs(dir: string): string[] {
  const path = join(resolvedDir(), dir);
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true })
    .filter(e => e.isDirectory())
    .map(e => e.name)
    .sort();
}

/** モデルと GPU の実測の状態。run があれば済み、それか先に要る run（before）のどれかが回っていれば計算中。 */
function stateWith(run: RunStatus, before: State[]): State {
  if (run.state === 'done') return 'done';
  return [run.state, ...before].includes('running') ? 'running' : run.state;
}

/** 組の点を合わせた状態。点か、先に要る run（before）のどれかが回っていれば計算中、どれかが置換できなければ置換できない（置換できるかはモデルと区画だけで決まる）、全部済めば済み。 */
function pairState(points: PointRun[], before: State[]): State {
  const states = points.map(p => p.run.state);
  if ([...states, ...before].includes('running')) return 'running';
  if (states.includes('unreplaceable')) return 'unreplaceable';
  return states.every(s => s === 'done') ? 'done' : 'todo';
}

/** resolved/<実験>/ の spec の、置き場と状態。学習器は parts/、モデルは models/、系列は sim/<系列>/ の original とモデルの名前の下の点ごとの spec、GPU の実測は bench/。 */
export function experimentStatus(runs: string, name: string): ExperimentStatus {
  /** sim/<系列>/<列>/ の点ごとの run（点の名前の順）。 */
  const pointRuns = (series: string, column: string): PointRun[] => {
    const dir = `${name}/sim/${series}/${column}`;
    return specNames(dir).map(point => ({ point, run: read(runs, `${dir}/${point}.json`, series).run }));
  };
  const parts = specNames(`${name}/parts`).map(part => read(runs, `${name}/parts/${part}.json`, part));
  const series = subdirs(`${name}/sim`).map(s => ({ series: s, points: pointRuns(s, 'original') }));
  const originals = series.flatMap(s => s.points.map(p => p.run));

  const models = specNames(`${name}/models`).map(model => {
    const path = `${name}/models/${model}.json`;
    const { spec, run } = read(runs, path, model);
    const own = pointsTo(spec).map(id => {
      const part = parts.find(p => p.run.id === id);
      if (!part) throw new Error(`resolved/${path} の学習器 ${id} が ${name}/parts/ に無い`);
      return part;
    });
    // 同じモデルの学習器は同じ学習の入力で学習する。学習しない KAM は学習の入力を指さない
    const [input] = own.flatMap(p => pointsTo(p.spec));
    const train = originals.find(o => o.id === input) ?? null;
    if (input !== undefined && train === null) throw new Error(`resolved/${path} の学習の入力を回す系列が無い`);
    const pointed = own.map(p => p.run);
    const before = [...pointed, ...(train ? [train] : [])].map(r => r.state);
    return { model, state: stateWith(run, before), run, parts: pointed, train };
  });

  const pairs = series.flatMap(s =>
    subdirs(`${name}/sim/${s.series}`)
      .filter(column => column !== 'original')
      .map(model => {
        const points = pointRuns(s.series, model);
        const before = [...models.filter(m => m.model === model).map(m => m.state), ...s.points.map(p => p.run.state)];
        return { series: s.series, model, state: pairState(points, before), points };
      }),
  );
  const benches = specNames(`${name}/bench`).map(bench => {
    const { spec, run } = read(runs, `${name}/bench/${bench}.json`, `${name} ${bench}`);
    const before = models.filter(m => pointsTo(spec).includes(m.run.id)).map(m => m.state);
    return { bench, state: stateWith(run, before), run };
  });
  return { models, series, pairs, benches };
}
