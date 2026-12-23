// run の中のファイル：何がどこにあるか（RUN・BENCH）と、小さい JSON の形と、波形の引き方。書くのは Python で、形の正本は ../neurosurrogate/run.py の docstring。
// 読むのは API（../read/）だけで、手元は run の形を知らない。
import { existsSync, readFileSync } from 'node:fs';
import { join, normalize } from 'node:path';
import type { ClosureBase, NetworkRhs } from '../../shared/api/model.ts';

/** run の中の置き場。compressor〜fit は学習器の run、waves 以下は入力の run の波形の置き場（中身は wavesOf が引く）。 */
export const RUN = {
  /** 回した条件。どの run も持つ。 */
  spec: 'spec.json',
  /** 名前・日時・かかった秒・電流の単位・回した環境。どの run も持つ。 */
  meta: 'meta.json',
  /** 圧縮器に固有の中身（CompressorJson）と、潜在 → ゲートの曲線（DecodeJson）と、ゲートの平面の上の encoder の格子（PlaneJson。AE だけ）。 */
  compressor: 'compressor/own.json',
  decode: 'compressor/decode.json',
  plane: 'compressor/plane.json',
  /** 右辺に固有の中身（RhsJson）と、(V, z) の格子（FieldJson。hybrid で学習したものだけ）。 */
  rhs: 'rhs/own.json',
  field: 'rhs/field.json',
  /** 学習に使った区画（FitJson。学習した学習器だけ）。 */
  fit: 'fit.json',
  /** 回した波形。元のモデルなら学習データにもなる。 */
  waves: 'waves',
  /** 区画ごとの、元のモデルの軌道を列の圧縮器で写した潜在と、その傾きの正解（前進差分）と、列の右辺が返す dz/dt。 */
  projected: (comp: string) => `projected/${comp}`,
  slope: (comp: string) => `slope/${comp}`,
  predicted: (comp: string) => `predicted/${comp}`,
};

/** GPU の実測の run の、細胞の数ごとのディレクトリに置くツールの出力（書いたツールの順。名前は ../neurosurrogate/bench.py と揃える）。
 * own は bench.py が自分で測ったもの、jaxPlaced と jaxAfter は入力を置いた後と回した後の JAX の memory_stats、smiApps と smiGpu は nvidia-smi の CSV、
 * ncu は Nsight Compute の CSV、ptxas と cuobjdump は 1 刻みのカーネルをコンパイルし直した報告とセクションの表。 */
export const BENCH = {
  own: 'bench.json',
  jaxPlaced: 'jax.memory_stats.placed.json',
  jaxAfter: 'jax.memory_stats.after.json',
  smiApps: 'nvidia-smi.apps.csv',
  smiGpu: 'nvidia-smi.gpu.csv',
  ncu: 'ncu.csv',
  ptxas: 'ptxas.txt',
  cuobjdump: 'cuobjdump.txt',
};

// ---- 小さい JSON

/** decode の曲線。gates は群のゲート、order は区画の型の状態の並び、axes は潜在の軸ごとの格子 z（増える順）と、ゲートごとの値（gates の順 × z の点）。 */
export type DecodeJson = {
  gates: string[];
  order: string[];
  axes: { latent: string; z: number[]; gates: number[][] }[];
};
/** 群のゲート 2 本 x・y ずつの、格子 xs × ys の上で encoder が返す潜在の値（潜在ごとに ys の行 × xs の列）。ほかのゲートは学習データの平均に置いたもの。 */
export type PlaneJson = {
  planes: {
    x: string;
    y: string;
    xs: number[];
    ys: number[];
    latents: { latent: string; values: (number | null)[][] }[];
  }[];
};
/** 右辺の格子。V は膜電位の格子、latents は潜在ごとの z の格子と、学習器の右辺 learned と元のモデルの潜在の速さ original（z の行 × V の列。有限でなければ null）。 */
export type FieldJson = {
  V: number[];
  latents: { latent: string; z: number[]; learned: (number | null)[][]; original: (number | null)[][] }[];
};
/** 圧縮器に固有の中身。KAM は Kepler 1992 の式(10)の左辺（区画の型の静止状態で読む）。 */
export type CompressorJson =
  | { kind: 'pca'; explained_variance_ratio: number[]; n_components: number; components: number[][]; mean: number[] }
  | { kind: 'ae'; hidden: number }
  | { kind: 'kam'; criterion: number };
/** 学習に使った区画の名前（区画の番号の順）。 */
export type FitJson = { comps: string[] };
/** 疎な係数の右辺：対象ごと（xi の行）に、項 features の係数。どちらも sympy の LaTeX。 */
export type Coefficients = { targets: string[]; features: string[]; xi: number[][] };
/** 右辺に固有の中身。補正を持つ右辺（closure）の土台の選び方は、既定の欄を書かない。closure の losses は、補正を学習する前（土台だけ。土台が KAM でも鍵は galerkin）と後（closure）の、全部の窓の損失。 */
export type RhsJson =
  | ({ kind: 'sindy' } & Coefficients)
  | { kind: 'ude'; layers: number[][]; losses: Record<string, number | null> }
  | ({ kind: 'closure'; losses: Record<'galerkin' | 'closure', number | null>; history: [number, number][] } & Coefficients &
      ClosureBase)
  | ({ kind: 'galerkin' } & ClosureBase)
  | NetworkRhs
  | { kind: 'kam' };

// ---- 読み方

/** 覚えておく .f64 の合計の上限 [バイト]。超えたら古く使ったものから忘れる。 */
const BUDGET = 2 ** 31;

/** runs の置き場 1 つの読み方。run は runs/ の下のパス、file は run の下のパス。 */
export type RunFiles = {
  /** .f64 の 1 列（変数ごとに n 個ずつ続いて並んだうちの at 番目）。 */
  column: (run: string, file: string, at: number, n: number) => Float64Array;
  json: <T>(run: string, file: string) => T;
  /** ファイルのままの文字。無ければ null。 */
  text: (run: string, file: string) => string | null;
};

/** runs の置き場 runs を読む。読んだ .f64 はこの中で覚える。 */
export function runFiles(runs: string): RunFiles {
  const arrays = new Map<string, Float64Array>();
  let held = 0;

  /** run の下のファイルの絶対パス。runs/ の外を指すものは弾く。 */
  function inRuns(run: string, file: string): string {
    const relative = normalize(join(run, file));
    if (relative.startsWith('..') || relative.startsWith('/')) throw new Error(`${run}/${file} は runs の外`);
    return join(runs, relative);
  }

  /** .f64 を丸ごと。 */
  function f64(run: string, file: string): Float64Array {
    const key = `${run}/${file}`;
    const hit = arrays.get(key);
    if (hit) {
      arrays.delete(key);
      arrays.set(key, hit);
      return hit;
    }
    const bytes = readFileSync(inRuns(run, file));
    const values = new Float64Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    arrays.set(key, values);
    held += values.byteLength;
    for (const [old, array] of arrays) {
      if (held <= BUDGET || old === key) break;
      arrays.delete(old);
      held -= array.byteLength;
    }
    return values;
  }

  function column(run: string, file: string, at: number, n: number): Float64Array {
    const all = f64(run, file);
    if (at < 0 || n <= 0 || all.length % n !== 0 || all.length < (at + 1) * n)
      throw new Error(`${run}/${file}（${all.length} 個）に ${at} 列目（${n} 点ずつ）が無い`);
    return all.subarray(at * n, (at + 1) * n);
  }

  function text(run: string, file: string): string | null {
    const path = inRuns(run, file);
    return existsSync(path) ? readFileSync(path, 'utf8') : null;
  }

  return { column, json: (run, file) => JSON.parse(readFileSync(inRuns(run, file), 'utf8')), text };
}

/** run の .json。無ければ null。 */
export function jsonOrNull<T>(files: RunFiles, run: string, file: string): T | null {
  const text = files.text(run, file);
  return text === null ? null : (JSON.parse(text) as T);
}

/** 波形の目録（<置き場>/meta.json）。n は時刻の点の数（入力は 1 本なので 1 つ）、features は [区画の番号, 変数名, ゲートか] の並び、
 * nodes は内部電流を持つ区画の番号、names は区画の名前 → 番号（区画 1 つの射影と傾きは nodes も names も持たない）。 */
export type WaveMeta = {
  t0: number;
  dt: number;
  n: [number];
  features: [number, string, boolean][];
  nodes: number[] | null;
  names: Record<string, number> | null;
};

/** 波形 1 組。区画は番号（comp）で引く。 */
export type Waves = {
  t0: number;
  dt: number;
  /** 波形の長さ [ms]。 */
  duration: number;
  /** 区画の名前 → 番号。 */
  names: Record<string, number>;
  /** 区画の名前から番号を引く。無ければ投げる。 */
  comp: (name: string) => number;
  /** 区画の変数名（ファイルの中の並び順）と、そのうちのゲート。 */
  variables: (comp: number) => string[];
  gates: (comp: number) => string[];
  /** 区画の変数 1 つの列。無ければ投げる。 */
  column: (comp: number, variable: string) => Float64Array;
  /** 注入電流 I_ext と、区画の内部電流 I_internal（結合電流と、刺激した区画では注入電流の和。持たない区画は null）。 */
  current: () => Float64Array;
  internal: (comp: number) => Float64Array | null;
};

/** run の波形（置き場 root の下。省けば回した波形）。 */
export function wavesOf(files: RunFiles, run: string, root: string = RUN.waves): Waves {
  const meta = files.json<WaveMeta>(run, `${root}/meta.json`);
  const [n] = meta.n;
  const names = meta.names ?? {};
  const nodes = meta.nodes ?? [];
  const own = (comp: number) => meta.features.filter(([c]) => c === comp);
  const variables = (comp: number) => own(comp).map(([, name]) => name);
  const read = (file: string, at: number) => files.column(run, `${root}/0/${file}.f64`, at, n);
  return {
    t0: meta.t0,
    dt: meta.dt,
    duration: n * meta.dt,
    names,
    comp: name => {
      if (!(name in names)) throw new Error(`${run} に区画 ${name} が無い（${Object.keys(names).join('、')}）`);
      return names[name];
    },
    variables,
    gates: comp => own(comp).flatMap(([, name, gate]) => (gate ? [name] : [])),
    column: (comp, variable) => {
      const at = variables(comp).indexOf(variable);
      if (at < 0) throw new Error(`${run}/${root} の comp ${comp} に ${variable} が無い`);
      return read(`comp${comp}`, at);
    },
    current: () => read('I_ext', 0),
    internal: comp => (nodes.includes(comp) ? read('I_internal', nodes.indexOf(comp)) : null),
  };
}
