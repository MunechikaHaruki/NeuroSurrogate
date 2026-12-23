// 1 組のうち、学習した縮約（圧縮器 PCA・AE と、KAM でない右辺）の分：潜在ごとの z と (V, z) の相平面、学習した右辺の傾きと正解の比べ、
// 圧縮で元のゲートに戻せるか（z から decoder で作り直したゲートと誤差）。
import type { LearnedPair, SlopeCompare } from '../../../shared/api/inputs.ts';
import type { Spec } from '../../../shared/spec.ts';
import { RUN, type Waves, wavesOf } from '../../run/files.ts';
import { type Compressor, decoded, errorOf } from '../lib/compress.ts';
import type { Context } from '../lib/context.ts';
import { line, trajectory } from '../lib/waves.ts';
import { type Pair, compressorsOf, replacedOf } from './pair.ts';

/** 2 列の、どちらも有限な時刻での差の RMSE と、1 列目（正解）の標準偏差。有限な時刻が無ければどちらも NaN。 */
function gapOf(truth: Float64Array, guess: Float64Array): { rmse: number; scale: number } {
  let count = 0;
  let sum = 0;
  let squares = 0;
  let gap = 0;
  for (let i = 0; i < truth.length; i++) {
    const t = truth[i];
    const g = guess[i];
    if (!Number.isFinite(t) || !Number.isFinite(g)) continue;
    count += 1;
    sum += t;
    squares += t * t;
    gap += (g - t) ** 2;
  }
  if (count === 0) return { rmse: NaN, scale: NaN };
  const mean = sum / count;
  return { rmse: Math.sqrt(gap / count), scale: Math.sqrt(Math.max(0, squares / count - mean * mean)) };
}

/** 潜在ごとの傾きの比べ。線と散布は拡大した範囲、ずれは全区間。膜電位も同定する形（form=sindy）は run に傾きを持たないので null。 */
function slopesOf(ctx: Context, { run, comp, id, zoom }: Pair, latents: string[]): SlopeCompare | null {
  if (ctx.files.text(run, `${RUN.slope(comp)}/meta.json`) === null) return null;
  const slope = wavesOf(ctx.files, run, RUN.slope(comp));
  const predicted = wavesOf(ctx.files, run, RUN.predicted(comp));
  const each = latents.map(latent => ({ latent, truth: slope.column(id, latent), rhs: predicted.column(id, latent) }));
  return {
    lines: Object.fromEntries(
      each.map(({ latent, truth, rhs }) => [
        latent,
        [
          { label: '正解', points: line(truth, zoom) },
          { label: '右辺', points: line(rhs, zoom) },
        ],
      ]),
    ),
    match: each.map(({ latent, truth, rhs }) => ({ label: latent, points: trajectory(truth, rhs, zoom) })),
    error: each.map(({ latent, truth, rhs }) => ({ latent, ...gapOf(truth, rhs) })),
  };
}

/** この入力の上での圧縮：学習器ごとに、群のゲートの元の時系列と、射影した z から作り直した時系列（拡大した範囲）と、全区間のゲートごとの再構成誤差。 */
function compressionOf(
  ctx: Context,
  { comp, id, original, zoom }: Pair,
  compressors: Compressor[],
  projected: Waves,
): Pick<LearnedPair, 'rebuilt' | 'errors'> {
  // 戻し方も学ぶ右辺（regate）は、ゲートが z だけでは決まらない（V も読む）ので、圧縮器の decode で戻したものは比べにならない
  const plain = compressors.filter(({ part }) => {
    const spec = ctx.files.json<Spec>(part, RUN.spec);
    return !(spec.kind === 'part' && spec.group.rhs === 'network' && spec.group.rhs_params.regate);
  });
  const gates = plain.flatMap(compressor => {
    const { gates, axes } = compressor.decode;
    const latents = axes.map(axis => projected.column(id, axis.latent));
    const rebuilt = decoded(ctx, compressor, latents);
    return gates.map((gate, g) => ({ gate, column: original.column(id, gate), rebuilt: rebuilt[g] }));
  });
  return {
    rebuilt: gates.map(({ gate, column, rebuilt }) => ({
      gate,
      comp,
      original: line(column, zoom),
      rebuilt: line(rebuilt, zoom),
    })),
    errors: gates.map(({ gate, column, rebuilt }) => ({ gate, ...errorOf(column, rebuilt) })),
  };
}

/** 区画に当たる学習器の潜在空間。どの学習器も当たらない区画では、潜在も圧縮も空。 */
export function learnedPairOf(ctx: Context, pair: Pair): LearnedPair {
  const { model, run, comp, id, replaced, diverged, span, zoom } = pair;
  const compressors = compressorsOf(ctx, run, comp);
  const found: LearnedPair = {
    family: 'learned',
    model,
    kam: compressors.length > 0 && compressors.every(c => c.own.kind === 'kam'),
    replaced: replacedOf(ctx, run),
    latents: {},
    phases: {},
    slopes: null,
    rebuilt: [],
    errors: [],
    zoom: [zoom.start, zoom.end],
    order: compressors[0]?.decode.order ?? [],
  };
  if (compressors.length === 0) return found;
  const projected = wavesOf(ctx.files, run, RUN.projected(comp));
  const names = compressors.flatMap(({ decode }) => decode.axes.map(axis => axis.latent));
  for (const name of names) {
    // 射影も列も [V, 潜在...] を同じ名前で持つ
    const lines = (waves: Waves, label: string) => {
      const z = waves.column(id, name);
      return {
        latent: { label, points: line(z, zoom) },
        phase: { label, points: trajectory(waves.column(id, 'V'), z, span) },
      };
    };
    const drawn = [lines(projected, '元のモデル')];
    if (!diverged) drawn.push(lines(replaced, '置き換えたモデル'));
    found.latents[name] = drawn.map(d => d.latent);
    found.phases[name] = drawn.map(d => d.phase);
  }
  return { ...found, slopes: slopesOf(ctx, pair, names), ...compressionOf(ctx, pair, compressors, projected) };
}
