// Python だけが持つ計算（../../neurosurrogate/ の spikes.py・curves.py・costs.py・compressor.py）を、頼まれたときに子プロセスで起こす口。run には書かない。
import type { OpCounts, StateCounts } from '../../../shared/api/model.ts';
import { PROJECT, PYTHON } from '../../run/places.ts';

/** neurosurrogate の module を 1 回起こす。頼み header は JSON の引数、波形は標準入力で渡し、標準出力の JSON を返す。 */
function python<T>(module: string, header: unknown, input: Uint8Array | null = null): T {
  const done = Bun.spawnSync([...PYTHON, '-m', `neurosurrogate.${module}`, JSON.stringify(header)], {
    cwd: PROJECT,
    stdin: input,
    env: { ...process.env, JAX_PLATFORMS: 'cpu' },
  });
  if (done.exitCode !== 0) throw new Error(`neurosurrogate.${module} が落ちた：${done.stderr.toString()}`);
  return JSON.parse(done.stdout.toString()) as T;
}

/** 列の並びを、続けて並べたバイト列にする。 */
function joined(columns: Float64Array[]): Uint8Array {
  const input = new Uint8Array(columns.reduce((sum, v) => sum + v.byteLength, 0));
  let at = 0;
  for (const v of columns) {
    input.set(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), at);
    at += v.byteLength;
  }
  return input;
}

/** 波形 1 本の eFEL の特徴量：AP の山の時刻 [ms] と、AP ごとの特徴量（名前 → 値の並び。どれも山と同じ数）。null は値が無い（nan）。 */
export type Spikes = { peak_time: (number | null)[]; [feature: string]: (number | null)[] };

/** 刻み dt の波形の並びの eFEL の特徴量。threshold は発火とみなす電位 [mV]。 */
export function efel(traces: Float64Array[], dt: number, threshold: number): Spikes[] {
  if (traces.length === 0) return [];
  return python<Spikes[]>(
    'spikes',
    traces.map(v => ({ dt, n: v.length, threshold })),
    joined(traces),
  );
}

/** ゲート 1 本の、膜電位の格子の上の定常値 x̄(V) と時定数 τ(V) [ms]。 */
export type GateCurve = { steady: number[]; tau: number[] };

/** 区画の型・ゲート・格子ごとの曲線。式だけで決まるので、API が立っている間は覚えておく。 */
const curves = new Map<string, GateCurve>();

/** 区画の型 cell のゲートごとの、膜電位の格子 V の上の曲線（gates の順）。まだ知らない分だけ一度に起こす。 */
export function gateCurvesOf(cell: string, gates: string[], V: number[]): GateCurve[] {
  const key = (gate: string) => `${cell}|${gate}|${V.length}|${V[0]}|${V.at(-1)}`;
  const unknown = [...new Set(gates)].filter(gate => !curves.has(key(gate)));
  if (unknown.length > 0) {
    const found = python<GateCurve[]>(
      'curves',
      unknown.map(gate => ({ cell, gate, V })),
    );
    unknown.forEach((gate, i) => curves.set(key(gate), found[i]));
  }
  return gates.map(gate => curves.get(key(gate))!);
}

/** 状態を数える細胞：適用先と、抜き出す区画（省けば全部）と、置き換える区画。 */
export type CountedNet = { target: string; comps?: string[]; replace_targets: string[] };
/** 1 刻みの費用。original は元の区画、replaced は頼んだ区画ごとの置き換えた後（頼んだ順）の演算の回数、states は頼んだ細胞 1 つの持ち越す状態の数（頼まなければ null）。 */
export type Costs = { original: OpCounts; replaced: OpCounts[]; states: StateCounts | null };

/** モデルと区画と細胞ごとの費用。run は書き換わらないので、API が立っている間は覚えておく。 */
const costs = new Map<string, Costs>();

/** 置き場 runs のモデル model（models/ の下のハッシュ）の、区画 comps の演算の回数と、細胞 net の状態の数。 */
export function costsOf(runs: string, model: string, comps: string[], net: CountedNet | null): Costs {
  const ask = { runs, model, comps, net };
  const key = JSON.stringify(ask);
  const found = costs.get(key) ?? python<Costs>('costs', ask);
  costs.set(key, found);
  return found;
}

/** 学習器の run の置き場 part の圧縮器そのものを、列の並び（encode なら群のゲート、decode なら潜在）に当てた列。 */
export function compressorOf(part: string, op: 'encode' | 'decode', columns: Float64Array[]): Float64Array[] {
  const ask = { part, op, columns: columns.length };
  return python<number[][]>('compressor', ask, joined(columns)).map(values => Float64Array.from(values));
}
