// model の画面の答え。モデル 1 本の run（runs/models/<モデル>/）の組み立てと演算の回数と、その学習器 1 本（組み立ては ./model/learner.ts）。
// 読むのはモデルの run と、モデルが組んだ学習器の run（runs/parts/<学習器>/）と、学習器が指す学習の入力の元のモデルの run（学習しない KAM は持たない）だけ。
import { basename } from 'node:path';
import type { ModelReply, ModelRequest, ModelView } from '../../shared/api/model.ts';
import { type PlanModel, type PlanSeries, replacedIn } from '../../shared/spec.ts';
import { type Context, declared, experimentOf, modelOf } from './lib/context.ts';
import { kindsOf } from './lib/kinds.ts';
import { costsOf } from './lib/python.ts';
import { learnerOf } from './model/learner.ts';

/** モデルの 1 刻みの演算の回数を、区画の種類ごとに区画 1 つで数えたものと、系列 series の細胞 1 つの状態の数（頼まなければ null）。run は models/<ハッシュ>。 */
function costOf(ctx: Context, model: PlanModel, run: string, series: PlanSeries | null): ModelView['cost'] {
  const kinds = kindsOf(model);
  const net = series && { target: series.spec.target, comps: series.spec.comps, replace_targets: replacedIn(model.config, series.spec) };
  const { original, replaced, states } = costsOf(
    ctx.runs,
    basename(run),
    kinds.map(k => k.comps[0]),
    net,
  );
  return { original, kinds: kinds.map((kind, i) => ({ ...kind, ops: replaced[i] })), states };
}

/** モデル 1 本の組み立てと演算の回数と、その学習器 1 本（part。省けば最初の学習器、null なら中身を組まない）。まだ回していなければ、演算の回数と学習器は null。 */
export function model(ctx: Context, request: ModelRequest): ModelReply {
  const { plan, status } = experimentOf(ctx.runs, request.experiment);
  const entry = modelOf(plan, request.model);
  const { name, config } = entry;
  const series = request.net ? declared(plan.series[request.net], `${plan.id} の入力 ${request.net}`) : null;
  const { run, parts, train } = declared(
    status.models.find(m => m.model === name),
    `${plan.id} のモデル ${name}`,
  );
  const part = request.part ? parts.find(p => p.name === request.part) : parts[0];
  if (!part) throw new Error(`${name} は学習器 ${request.part} を組んでいない`);
  return {
    model: {
      model: name,
      run: { state: run.state, run: run.id },
      cell: config.cell,
      form: config.form,
      parts: parts.map(p => p.name),
      cost: run.state === 'done' ? costOf(ctx, entry, run.id, series) : null,
    },
    learner: request.part !== null && part.state === 'done' ? learnerOf(ctx, part.id, train?.name ?? null, request) : null,
  };
}
