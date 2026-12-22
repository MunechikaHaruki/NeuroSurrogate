// 1 組のうち、KAM の分：元のゲートの等価電位と、置き換えたモデルの ψ（Kepler 1992 の図 2 の形の時系列と、図 4 の形の (V, 電位) の軌道）。
import type { KamPair } from '../../../shared/api/inputs.ts';
import type { Context } from '../lib/context.ts';
import { equivalentOf } from '../lib/decode.ts';
import { line, trajectory } from '../lib/waves.ts';
import { type Pair, compressorsOf, replacedOf } from './pair.ts';

/** 区画に当たる群ごとに、群のゲートの元の値を decode の曲線 x̄_i(ψ) を逆に読んで等価電位にし、置き換えたモデルを回した ψ と同じ mV の軸に並べる。 */
export function kamPairOf(
  ctx: Context,
  { model, run, comp, id, original, replaced, diverged, span, zoom }: Pair,
): KamPair {
  const compressors = compressorsOf(ctx, run, comp);
  const voltage = original.column(id, 'V');
  return {
    family: 'kam',
    model,
    replaced: replacedOf(ctx, run),
    zoom: [zoom.start, zoom.end],
    order: compressors[0]?.decode.order ?? [],
    voltage: line(voltage, zoom),
    groups: compressors.map(({ decode, own }) => {
      if (own.kind !== 'kam') throw new Error(`${model} の学習器 ${decode.gates.join('・')} は KAM でない`);
      const [{ latent, z, gates }] = decode.axes;
      const psi = diverged ? null : replaced.column(id, latent);
      return {
        latent,
        criterion: own.criterion,
        gates: decode.gates.map((gate, g) => {
          const potential = equivalentOf(z, gates[g], original.column(id, gate));
          return { gate, potential: line(potential, zoom), phase: trajectory(voltage, potential, span) };
        }),
        psi: psi && line(psi, zoom),
        psiPhase: psi && trajectory(replaced.column(id, 'V'), psi, span),
      };
    }),
  };
}
