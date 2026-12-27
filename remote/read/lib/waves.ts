// 回線に出す線：1 列の波形を表示の範囲で間引いた線と、2 列の軌跡にし、表示に要る桁に丸める。どれも列（Float64Array）を受ける純粋関数で、run は知らない（列を引くのは ../../run/files.ts）。
import type { Point, Window } from '../../../shared/api/common.ts';
import { SPIKE_V } from './comparison.ts';

/** 時間の線を間引くときの区間の数。1 本あたり最大でこの 2 倍の点になる。 */
const BUCKETS = 400;
/** 軌跡の 1 本あたりの点の上限。形が見える数に留め、回線に出す量を抑える。 */
const PATH_POINTS = 2000;
/** 時系列を拡大して見せる範囲の既定の幅 [ms] と、最初の発火の前に空ける時間 [ms]。 */
const ZOOM = { width: 50, before: 5 };

/** 時刻の並び（t0 と dt）と、時間の範囲 [start, end] ms。 */
export type Span = { t0: number; dt: number; start: number; end: number };

/** 波形の時刻の並びの、範囲 window（省けば全体）。 */
export function spanOf(waves: { t0: number; dt: number; duration: number }, window?: Window): Span {
  const [start, end] = window ?? [0, waves.duration];
  return { t0: waves.t0, dt: waves.dt, start, end };
}

/** 長さ length の列の、範囲 span に入る添字の最初と最後。 */
export function indexRange(length: number, span: Span): [number, number] {
  return [
    Math.max(0, Math.ceil((span.start - span.t0) / span.dt)),
    Math.min(length - 1, Math.floor((span.end - span.t0) / span.dt)),
  ];
}

/** 1 列の、範囲 span の線。 */
export function line(values: Float64Array, span: Span): Point[] {
  return rounded(decimate(values, span, BUCKETS));
}

/** 2 列の、範囲 span の軌跡。 */
export function trajectory(xs: Float64Array, ys: Float64Array, span: Span): Point[] {
  return rounded(path(xs, ys, span, PATH_POINTS));
}

/** 表示に要る桁だけに丸める（時刻は 0.01 ms の刻みが 1 万 ms まで残る 7 桁、値は 6 桁）。 */
function rounded(points: Point[]): Point[] {
  return points.map(p => ({ x: Number(p.x.toPrecision(7)), y: Number(p.y.toPrecision(6)) }));
}

/**
 * 表示用に間引く。範囲を buckets 個に区切り、区間ごとに最小と最大を時刻順に残す。
 * スパイクの山と谷は潰れずに残り、点の数は 2 × buckets 以下になる。有限でない値は捨てる。
 */
export function decimate(values: Float64Array, span: Span, buckets: number): Point[] {
  const points: Point[] = [];
  const [first, last] = indexRange(values.length, span);
  const width = (last - first + 1) / buckets;
  for (let b = 0; b < buckets; b++) {
    const from = first + Math.floor(b * width);
    // 最後の区間は last まで（width の丸めで最後の点が落ちないように）
    const to = b === buckets - 1 ? last : Math.min(last, first + Math.floor((b + 1) * width) - 1);
    let low = -1;
    let high = -1;
    for (let i = from; i <= to; i++) {
      if (!Number.isFinite(values[i])) continue;
      if (low < 0 || values[i] < values[low]) low = i;
      if (high < 0 || values[i] > values[high]) high = i;
    }
    if (low < 0) continue;
    const earlier = Math.min(low, high);
    const later = Math.max(low, high);
    points.push({ x: span.t0 + earlier * span.dt, y: values[earlier] });
    if (later !== earlier) points.push({ x: span.t0 + later * span.dt, y: values[later] });
  }
  return points;
}

/** 相平面の軌跡。時刻順に結ぶので、範囲から等間隔に max 点まで取る。どちらかが有限でない点は捨てる。 */
export function path(xs: Float64Array, ys: Float64Array, span: Span, max: number): Point[] {
  const points: Point[] = [];
  const [first, last] = indexRange(Math.min(xs.length, ys.length), span);
  const stride = Math.max(1, Math.floor((last - first) / max));
  for (let i = first; i <= last; i += stride)
    if (Number.isFinite(xs[i]) && Number.isFinite(ys[i])) points.push({ x: xs[i], y: ys[i] });
  return points;
}

/** 時系列を拡大して見せる範囲。頼まれた zoom があればそれを span に収め、無ければ span の中で膜電位 v が最初に SPIKE_V を上向きに横切る時刻の少し前から（発火が無ければ span の頭から）。 */
export function zoomOf(v: Float64Array, span: Span, zoom: Window | undefined): Window {
  const clip = (start: number, width: number): Window => {
    const from = Math.max(span.start, Math.min(start, span.end - width));
    return [from, Math.min(span.end, from + width)];
  };
  if (zoom) return clip(zoom[0], zoom[1] - zoom[0]);
  const [first, last] = indexRange(v.length, span);
  for (let i = Math.max(1, first); i <= last; i++)
    if (v[i - 1] < SPIKE_V && v[i] >= SPIKE_V) return clip(span.t0 + i * span.dt - ZOOM.before, ZOOM.width);
  return clip(span.start, ZOOM.width);
}
