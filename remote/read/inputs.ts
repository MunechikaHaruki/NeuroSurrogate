// 入力（runs/inputs/<入力>/）の答え。実験の系列 1 つを、元のモデル original/ と回し終えたモデルの列 <モデル>@<区画>/ で並べる。系列の掃引の点は 1 点が入力 1 本。
// 返すのは、点ごとの電流と電位の線、元のモデルとの比べと発火、頼めば 1 組の中身（縮約の系統ごとに ./inputs/ の learned.ts と kam.ts）と、元のモデルの全区画の図（./inputs/whole.ts）。
import type { InputsReply, InputsRequest, PairCompare } from '../../shared/api/inputs.ts';
import { type Waves, wavesOf } from '../run/files.ts';
import { kamPairOf } from './inputs/kam.ts';
import { learnedPairOf } from './inputs/learned.ts';
import type { Pair } from './inputs/pair.ts';
import { wholeOf } from './inputs/whole.ts';
import { type Context, experimentOf, measures, modelOf } from './lib/context.ts';
import { compOf, comparedOf, seriesOf } from './lib/series.ts';
import { line, spanOf, zoomOf } from './lib/waves.ts';

/** 入力 1 つを、回し終えたモデルの列と比べた答え。元のモデルをまだ回していない点があれば投げる。点の番号は宣言の点の順。 */
export function inputs(ctx: Context, request: InputsRequest): InputsReply {
  const experiment = experimentOf(ctx.runs, request.experiment);
  const { plan } = experiment;
  const series = seriesOf(ctx, experiment, request.input);
  if (!series) throw new Error(`${plan.id} の ${request.input} の元のモデルをまだ回していない点がある`);
  const { input } = series;
  const comp = compOf(input, request.comp);
  const { columns, metrics } = comparedOf(ctx, experiment, series, comp, request.models);
  const originals = series.originals.map(run => wavesOf(ctx.files, run));
  const id = originals[0].comp(comp);
  const span = spanOf(originals[0], request.window);
  const divergedAt = (model: string, k: number) => metrics.crossings[model][k].diverged;
  const voltage = (waves: Waves) => line(waves.column(id, 'V'), span);

  /** 掃引の点 k の、注入電流と、元のモデルと発散していない列の電位。 */
  function pointAt(k: number): InputsReply['points'][number] {
    const facts = {
      diverged: columns.filter(c => divergedAt(c.model, k)).map(c => c.model),
      lost: metrics.lost[k],
      fired: metrics.fired[k],
    };
    if (request.waves === false) return { current: [], voltages: [], ...facts };
    const drawn = columns.filter(c => !divergedAt(c.model, k));
    return {
      current: line(originals[k].current(), span),
      voltages: [
        { label: '元のモデル', model: null, points: voltage(originals[k]) },
        ...drawn.map(c => ({ label: c.model, model: c.model, points: voltage(wavesOf(ctx.files, c.runs[k])) })),
      ],
      ...facts,
    };
  }

  /** 1 組の中身。KAM と学習した学習器を混ぜたモデルは組まないので、系統はモデルに 1 つ。 */
  function pairAt({ model, point, zoom }: NonNullable<InputsRequest['pair']>): PairCompare {
    const column = columns.find(c => c.model === model);
    if (!column) throw new Error(`${request.input} を ${model} でまだ回していない`);
    const k = clamped(point);
    const [start, end] = zoomOf(originals[k].column(id, 'V'), span, zoom, measures().spikeLine);
    const pair: Pair = {
      model,
      run: column.runs[k],
      comp,
      id,
      original: originals[k],
      replaced: wavesOf(ctx.files, column.runs[k]),
      diverged: divergedAt(model, k),
      span,
      zoom: { ...span, start, end },
    };
    const kam = modelOf(plan, model).config.groups.every(g => g.rhs === 'kam');
    return kam ? kamPairOf(ctx, pair) : learnedPairOf(ctx, pair);
  }

  /** 掃引の点の番号を、ある点の範囲に収める。 */
  const clamped = (point: number) => Math.min(Math.max(0, point), originals.length - 1);
  return {
    input,
    comp,
    columns,
    points: originals.map((_, k) => pointAt(k)),
    summaries: metrics.summaries,
    spikes: metrics.spikes,
    crossings: metrics.crossings,
    pair: request.pair ? pairAt(request.pair) : null,
    whole: request.whole ? wholeOf(originals[clamped(request.whole.point)], request.whole.comps, span) : null,
  };
}
