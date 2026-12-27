// 発火の比べ。run は生データ（波形）だけを持つので、波形から先の統計量は全部ここが頼まれるたびに計算する：
// 波形 1 本の特徴量（eFEL・発火の線の上向きの横切り・発散・張り付き）と、元のモデルと列（置き換えたモデル）の点ごとの比べ（発火の数・山の差・Γ）と、列ごとのまとめ（発火の始まり）。
// 数え方（発火の線、許容幅、張り付きの線）は宣言の写しから受け取る（./context.ts の measures）。run は書き換わらないので、特徴量は run・区画ごとに、答えは頼み方ごとに覚えておく。
import type { Coincidence, CrossingRow, InputsReply, SpikeTrain } from '../../../shared/api/inputs.ts';
import type { Measures } from '../../../shared/spec.ts';
import { type RunFiles, wavesOf } from '../../run/files.ts';
import { measures } from './context.ts';
import { type Spikes, efel } from './python.ts';

/** |V| [mV] の発散の閾値（生理的な範囲は ±200 程度）。 */
const DIVERGE_V = 1e3;

// ---- 波形 1 本

/** 発火の線を上向きにまたいだ時刻 [ms] と、そのスパイクの山 [mV]。 */
export type Crossings = { times: number[]; peaks: number[] };
/** 波形 1 本の特徴量。duration は波形の長さ [ms]。 */
export type TraceFeatures = {
  spikes: Spikes;
  crossings: Crossings;
  diverged: boolean;
  stuck: number;
  duration: number;
};

/** 電位が NaN・無限大を含むか、生理的にあり得ない大きさへ振り切れたか。 */
export function diverged(v: Float64Array): boolean {
  return v.some(x => !Number.isFinite(x) || Math.abs(x) > DIVERGE_V);
}

/** 張り付いていた時間の合計 [ms]。膜電位が stuckLine を越えたまま stuckTime より長く続いた区間の長さを足す（崩れた縮約が発火のあと高い電位に留まるのを数える）。 */
export function stuck(
  v: ArrayLike<number>,
  dt: number,
  { stuckLine, stuckTime }: Pick<Measures, 'stuckLine' | 'stuckTime'>,
): number {
  let total = 0;
  let run = 0;
  for (let i = 0; i <= v.length; i++) {
    if (i < v.length && v[i] > stuckLine) {
      run++;
      continue;
    }
    if (run * dt > stuckTime) total += run * dt;
    run = 0;
  }
  return total;
}

/** 電位 line を上向きにまたいだ時刻と山。 */
export function crossings(v: ArrayLike<number>, dt: number, line: number): Crossings {
  const times: number[] = [];
  const peaks: number[] = [];
  for (let i = 1; i < v.length; i++) {
    if (!(v[i - 1] < line && v[i] >= line)) continue;
    times.push(i * dt);
    let top = v[i];
    for (let j = i; j < v.length && v[j] >= line; j++) top = Math.max(top, v[j]);
    peaks.push(top);
  }
  return { times, peaks };
}

/** eFEL の特徴量を、AP の山の時刻と AP ごとの特徴量に分けたもの。 */
function trainOf({ peak_time, ...features }: Spikes): SpikeTrain {
  return { times: peak_time.filter(t => t !== null), features };
}

// ---- 元のモデルと列

function mean(values: number[]): number {
  return values.reduce((sum, x) => sum + x, 0) / values.length;
}

/** coincidence factor Γ（Kistler et al. 1997 の式(4.1)、https://doi.org/10.1162/neco.1997.9.5.1015）。±Δ 以内で一致した発火の数を偶然の一致で補正する。
 * 1 が完全一致、0 が偶然と同じ。全体を幅 2Δ のビン K 個に分け、偶然の一致を N_model N_original / K、正規化を 1 − N_original / K とする。
 * どちらにも発火が無ければ決まらないので null。duration は波形の長さ [ms]、delta は許容幅 Δ [ms]。 */
export function coincidence(original: number[], model: number[], duration: number, delta: number): Coincidence | null {
  if (original.length + model.length === 0) return null;
  let matched = 0;
  let j = 0;
  for (const t of original) {
    while (j < model.length && model[j] < t - delta) j++;
    if (j < model.length && model[j] <= t + delta) {
      matched++;
      j++;
    }
  }
  const bins = duration / (2 * delta);
  const expected = (model.length * original.length) / bins;
  const normalization = 1 - original.length / bins;
  const value = (matched - expected) / (0.5 * (original.length + model.length)) / normalization;
  return { value, matched, bins, expected, normalization };
}

/** 1 点の、元のモデルと列の発火の比べ。delta は Γ の許容幅 Δ [ms]。どちらかが発散した点の Γ は、発散するまでの発火で数えても比べにならないので null。 */
export function crossingRow(original: TraceFeatures, model: TraceFeatures, delta: number): CrossingRow {
  const [o, m] = [original.crossings, model.crossings];
  const shared = Math.min(o.times.length, m.times.length);
  return {
    count: [o.times.length, m.times.length],
    stuck: [original.stuck, model.stuck],
    gamma:
      original.diverged || model.diverged ? null : coincidence(o.times, m.times, original.duration, delta),
    peak: o.peaks.length > 0 && m.peaks.length > 0 ? mean(m.peaks) - mean(o.peaks) : null,
    lastShift: shared > 0 ? Math.abs(m.times[shared - 1] - o.times[shared - 1]) : null,
    diverged: model.diverged,
  };
}

/** 発火の始まり（rheobase）。掃引の値を小さい順に見て、初めて発火した値。掃引しないか、どこでも発火しなければ null。 */
export function rheobase(values: number[], counts: number[]): number | null {
  const fired = values.filter((_, k) => counts[k] > 0);
  return fired.length === 0 ? null : Math.min(...fired);
}

// ---- 系列 1 つ

/** 系列の頼み方。originals は点ごとの元のモデルの run、columns は列の名前 → 点ごとの run（どちらも掃引の点の順）、values は掃引の値（掃引しなければ空）。 */
export type SeriesRequest = {
  originals: string[];
  columns: Record<string, string[]>;
  comp: string;
  values: number[];
};
/** 系列の区画 1 つの比べ。crossings・summaries・spikes は inputs の答えの欄そのもの。lost は点ごとの元のモデルが発散したか、fired は点ごとの元のモデルの発火の数。 */
export type SeriesMetrics = Pick<InputsReply, 'crossings' | 'summaries' | 'spikes'> & {
  lost: boolean[];
  fired: number[];
};

/** 系列の、列ごと・点ごとの元のモデルとの比べと、列ごとのまとめ。 */
export function seriesMetrics(
  original: TraceFeatures[],
  columns: Record<string, TraceFeatures[]>,
  values: number[],
  delta: number,
): SeriesMetrics {
  const fired = original.map(o => o.crossings.times.length);
  const each = <T>(of: (column: TraceFeatures[]) => T): Record<string, T> =>
    Object.fromEntries(Object.entries(columns).map(([name, column]) => [name, of(column)]));
  const trains = (traces: TraceFeatures[]) => traces.map(f => trainOf(f.spikes));
  return {
    lost: original.map(o => o.diverged),
    fired,
    crossings: each(column => column.map((f, k) => crossingRow(original[k], f, delta))),
    summaries: each(column => ({
      rheobase: [
        rheobase(values, fired),
        rheobase(
          values,
          column.map(f => f.crossings.times.length),
        ),
      ],
    })),
    spikes: { original: trains(original), columns: each(trains) },
  };
}

/** 系列の比べを、読み方 files で組む。 */
export function seriesComparison(files: RunFiles): (request: SeriesRequest) => SeriesMetrics {
  const known = new Map<string, TraceFeatures>();
  const answers = new Map<string, SeriesMetrics>();

  /** run ごとの、区画 comp の膜電位の特徴量を知っている状態にする。まだ無い run だけ、刻みごとに eFEL を一度起こす。 */
  function learn(runs: string[], comp: string): void {
    const counting = measures();
    const missing = [...new Set(runs)].filter(run => !known.has(`${run} ${comp}`));
    const traces = missing.map(run => {
      const waves = wavesOf(files, run);
      return { run, v: waves.column(waves.comp(comp), 'V'), dt: waves.dt, duration: waves.duration };
    });
    for (const [dt, group] of Map.groupBy(traces, t => t.dt)) {
      const spikes = efel(
        group.map(t => t.v),
        dt,
        counting.spikeLine,
      );
      group.forEach(({ run, v, duration }, i) => {
        const own = { crossings: crossings(v, dt, counting.spikeLine), diverged: diverged(v), stuck: stuck(v, dt, counting) };
        known.set(`${run} ${comp}`, { spikes: spikes[i], ...own, duration });
      });
    }
  }

  return request => {
    const key = JSON.stringify(request);
    const hit = answers.get(key);
    if (hit) return hit;
    const { originals, columns, comp, values } = request;
    learn([...originals, ...Object.values(columns).flat()], comp);
    const features = (runs: string[]) => runs.map(run => known.get(`${run} ${comp}`)!);
    const own = Object.fromEntries(Object.entries(columns).map(([name, runs]) => [name, features(runs)]));
    const result = seriesMetrics(features(originals), own, values, measures().coincidenceWindow);
    answers.set(key, result);
    return result;
  };
}
