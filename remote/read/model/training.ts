// 学習器の、学習データの分：学習の入力の元のモデルの run（inputs/<鍵>/original）から、学習に使った列の時系列と、ゲートの空間の軌道と、学習データの中身。
import type { Line, Window } from '../../../shared/api/common.ts';
import type { GateSpace, Learner, TrainingSet } from '../../../shared/api/model.ts';
import type { Spec } from '../../../shared/spec.ts';
import { type FitJson, RUN, wavesOf } from '../../run/files.ts';
import { originalOf } from '../../run/places.ts';
import { type Compressor, decoded, encoded } from '../lib/compress.ts';
import type { Context } from '../lib/context.ts';
import { type Span, indexRange, line, spanOf } from '../lib/waves.ts';

export type PartSpec = Extract<Spec, { kind: 'part' }>;

/** ゲートの空間の軌道に出す点の数の上限（区画ごと）。 */
const SPACE_POINTS = 6000;

/** 設定の値の並び（{ threshold: 0.1 } → threshold 0.1）。 */
export function params(values: Record<string, unknown>): string[] {
  return Object.entries(values).map(
    ([key, value]) => `${key} ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`,
  );
}

/** pysindy の既定の微分（FiniteDifference の 2 次）。中は中心差分、両端は 2 次の片側差分。SINDy の右辺はこれを当てる。 */
export function finiteDifference(x: Float64Array, dt: number): Float64Array {
  const n = x.length;
  const dx = new Float64Array(n);
  if (n < 3) return dx;
  for (let i = 1; i < n - 1; i++) dx[i] = (x[i + 1] - x[i - 1]) / (2 * dt);
  dx[0] = (-3 * x[0] + 4 * x[1] - x[2]) / (2 * dt);
  dx[n - 1] = (3 * x[n - 1] - 4 * x[n - 2] + x[n - 3]) / (2 * dt);
  return dx;
}

/** 列 columns（ゲートごと）の、範囲 span を上限 limit 点まで等間隔に間引いたゲートの空間の点。有限でない点は捨てる。 */
export function strided(columns: Float64Array[], span: Span, limit: number): number[][] {
  const [from, to] = indexRange(columns[0].length, span);
  const step = Math.max(1, Math.ceil((to - from + 1) / limit));
  const points: number[][] = [];
  for (let i = from; i <= to; i += step) {
    const point = columns.map(c => Number(c[i].toPrecision(6)));
    if (point.every(Number.isFinite)) points.push(point);
  }
  return points;
}

/** 学習データの分の欄。space はゲートの空間の軌道（区画ごと）。 */
export type TrainingParts = Pick<Learner, 'trail' | 'training' | 'dataset'> & { space: GateSpace['data'] };

/** 学習器の run の学習データの、区画 comps（省けば学習した最初の区画）の時間の範囲 window。学習しない KAM は学習データを持たないので、どの欄も空。
 * 圧縮器も学習したもの（KAM でないもの）なら、群のゲートを圧縮器に通した後と、潜在とその傾きの時系列も持つ。 */
export function trainingOf(
  ctx: Context,
  { spec, compressor }: { spec: PartSpec; compressor: Compressor },
  request: { comps?: string[]; window?: Window },
): TrainingParts {
  if (spec.input === undefined) return { trail: null, training: null, dataset: null, space: [] };
  const data = originalOf(spec.input);
  const waves = wavesOf(ctx.files, data);
  const { gates } = compressor.decode;
  const { comps } = ctx.files.json<FitJson>(compressor.part, RUN.fit);
  const shown = request.comps ?? comps.slice(0, 1);
  const span = spanOf(waves, request.window);
  const dataset: TrainingSet = { current: [], voltage: [], gates: [], rebuilt: [], latent: [], slope: [] };
  const space: GateSpace['data'] = [];
  for (const name of shown) {
    const id = waves.comp(name);
    const drawn = (label: string, values: Float64Array): Line => ({
      label: shown.length > 1 ? `${label}（${name}）` : label,
      points: line(values, span),
    });
    const columns = gates.map(gate => waves.column(id, gate));
    const labels = gates.map(gate => gate.toLowerCase());
    const internal = waves.internal(id);
    if (internal) dataset.current.push(drawn('I_internal', internal));
    dataset.voltage.push(drawn('V', waves.column(id, 'V')));
    dataset.gates.push(...columns.map((column, g) => drawn(labels[g], column)));
    space.push({ label: name, points: strided(columns, span, SPACE_POINTS) });
    if (compressor.own.kind === 'kam') continue;
    // 学習データ全体で z を作って微分し、描く範囲だけを間引く
    const latents = encoded(ctx, compressor, columns);
    dataset.rebuilt.push(...decoded(ctx, compressor, latents).map((gate, g) => drawn(`${labels[g]}（戻した）`, gate)));
    dataset.latent.push(...latents.map((z, k) => drawn(`z${k + 1}`, z)));
    dataset.slope.push(...latents.map((z, k) => drawn(`dz${k + 1}/dt`, finiteDifference(z, waves.dt))));
  }
  const sim = ctx.files.json<Spec>(data, RUN.spec);
  if (sim.kind !== 'sim') throw new Error(`${data} は入力の run でない`);
  const input = sim.input.spec;
  return {
    trail: { comps, shown, duration: waves.duration, window: [span.start, span.end] },
    training: {
      run: data,
      target: input.target,
      current: input.current_type,
      params: params(input.current_params),
      stim: input.stim ?? 'soma',
      dt: input.dt,
      duration: waves.duration,
      comps,
      chosen: (spec.train_comps ?? null) !== null,
    },
    dataset,
    space,
  };
}
