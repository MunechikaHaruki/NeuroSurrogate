// 1 組（元のモデルと、置き換えたモデルの列 1 本の、掃引の点 1 つ）の、縮約の系統によらない部分：見る run と区画と時間の範囲と、実際に置き換えた区画と、見る区画に当たる学習器。系統ごとの中身は ./learned.ts と ./kam.ts。
import type { Spec } from '../../../shared/spec.ts';
import { type CompressorJson, type DecodeJson, RUN, type Waves } from '../../run/files.ts';
import type { Compressor } from '../lib/compress.ts';
import type { Context } from '../lib/context.ts';
import type { Span } from '../lib/waves.ts';

/** 1 組。区画は名前 comp と、波形の中の番号 id で引く。 */
export type Pair = {
  /** 列のモデルの宣言の名前と、その run。 */
  model: string;
  run: string;
  comp: string;
  id: number;
  original: Waves;
  replaced: Waves;
  /** 列がこの点で発散したか。発散した波形は描かない。 */
  diverged: boolean;
  /** 軌道を描く範囲と、時系列を拡大して描く範囲。 */
  span: Span;
  zoom: Span;
};

/** 列 run の spec が指す、置き換える区画 targets（宣言の順）と、モデルが並べた学習器の run とそれを当てる区画（群の順）。targets のうち、どの群も当てないものは元のまま残る。 */
function placedOf(ctx: Context, run: string): { targets: string[]; parts: { part: string; comps: string[] }[] } {
  const sim = ctx.files.json<Spec>(run, RUN.spec);
  if (sim.kind !== 'sim' || sim.model === null) throw new Error(`${run} は置き換えたモデルの run でない`);
  const { surrogate, replace_targets: targets } = sim.model;
  const model = ctx.files.json<Spec>(`models/${surrogate}`, RUN.spec);
  if (model.kind !== 'model') throw new Error(`models/${surrogate} はモデルの run でない`);
  const parts = model.parts.map((hash, i) => {
    const own = model.comps?.[i];
    return { part: `parts/${hash}`, comps: own ? targets.filter(t => own.includes(t)) : targets };
  });
  return { targets, parts };
}

/** 列 run が実際に置き換えた区画（宣言の順）。 */
export function replacedOf(ctx: Context, run: string): string[] {
  const { targets, parts } = placedOf(ctx, run);
  return targets.filter(t => parts.some(p => p.comps.includes(t)));
}

/** 列 run の区画 comp に当たる学習器の圧縮器（群の順）。置き換えていない区画では空。 */
export function compressorsOf(ctx: Context, run: string, comp: string): Compressor[] {
  return placedOf(ctx, run)
    .parts.filter(p => p.comps.includes(comp))
    .map(({ part }) => ({
      part,
      decode: ctx.files.json<DecodeJson>(part, RUN.decode),
      own: ctx.files.json<CompressorJson>(part, RUN.compressor),
    }));
}
