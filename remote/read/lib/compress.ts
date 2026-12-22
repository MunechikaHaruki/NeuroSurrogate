// 学習器の圧縮器を列に当てる：群のゲートを潜在に（encode）、潜在を群のゲートに（decode）、戻したゲートと元のゲートの差。学習データの上（model）でも入力の上（inputs）でも同じ関数を使う。
import { join } from 'node:path';
import type { CompressorJson, DecodeJson } from '../../run/files.ts';
import type { Context } from './context.ts';
import { decodeAt } from './decode.ts';
import { compressorOf } from './python.ts';

/** 学習器の run と、その圧縮器の書き出し（固有の中身 own と、潜在 → ゲートの曲線 decode）。 */
export type Compressor = { part: string; own: CompressorJson; decode: DecodeJson };

/** PCA の主成分の向き（潜在 × 群のゲート）と平均。 */
export type Pca = { components: number[][]; mean: number[] };

/** PCA の encoder（compress.py の encode：z = (g − mean)·componentsᵀ）を、群のゲートの列に当てた潜在の列。 */
export function pcaLatents(gates: Float64Array[], { components, mean }: Pca): Float64Array[] {
  return components.map(axis => {
    const z = new Float64Array(gates[0].length);
    gates.forEach((gate, g) => {
      for (let i = 0; i < z.length; i++) z[i] += axis[g] * (gate[i] - mean[g]);
    });
    return z;
  });
}

/** PCA の decoder（compress.py の decode：g = mean + z·components）を、潜在の列に当てた群のゲートの列。 */
export function pcaRebuilt(latents: Float64Array[], { components, mean }: Pca): Float64Array[] {
  return mean.map((center, g) => {
    const x = new Float64Array(latents[0].length).fill(center);
    latents.forEach((z, k) => {
      for (let i = 0; i < x.length; i++) x[i] += components[k][g] * z[i];
    });
    return x;
  });
}

/** 学習器の run（parts/<学習器>）の圧縮器で、群のゲートの列（群の順）を潜在の列にする。run に式の無い AE は、学習器そのものを Python で起こす。 */
export function encoded(ctx: Context, { part, own }: Omit<Compressor, 'decode'>, gates: Float64Array[]): Float64Array[] {
  return own.kind === 'pca' ? pcaLatents(gates, own) : compressorOf(join(ctx.runs, part), 'encode', gates);
}

/** 学習器の run の圧縮器で、潜在の列を群のゲートの列に戻す。PCA は式で、KAM は decode の曲線（ψ の取りうる範囲を全部覆う）の補間で計算する。
 * AE の曲線は学習データの上の潜在の範囲と、1 本の軸の上しか持たないので、学習器そのものを Python で起こす。 */
export function decoded(ctx: Context, { part, own, decode }: Compressor, latents: Float64Array[]): Float64Array[] {
  if (own.kind === 'pca') return pcaRebuilt(latents, own);
  if (own.kind === 'ae') return compressorOf(join(ctx.runs, part), 'decode', latents);
  const [axis] = decode.axes;
  return axis.gates.map(values => latents[0].map(psi => decodeAt(axis.z, values, psi)));
}

/** 元のゲート gate と戻したゲート rebuilt の差の RMSE と、元のゲートの振れ幅（有限な時刻だけ）。 */
export function errorOf(gate: Float64Array, rebuilt: Float64Array): { rmse: number | null; range: number } {
  let sum = 0;
  let count = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < gate.length; i++) {
    const g = gate[i];
    if (!Number.isFinite(g)) continue;
    min = Math.min(min, g);
    max = Math.max(max, g);
    if (!Number.isFinite(rebuilt[i])) continue;
    sum += (g - rebuilt[i]) ** 2;
    count += 1;
  }
  return { rmse: count === 0 ? null : Math.sqrt(sum / count), range: max - min };
}
