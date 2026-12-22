// GPU の実測（runs/bench/<実測>/）の答え。実験の実測を宣言の順に 1 本ずつ、run の <細胞の数>/ に置いたツールの出力の目録と、
// そこから抜き出した 1 ステップの VRAM への書き込みと 1 細胞あたりの VRAM の表（./bench/summary.ts）。ファイルの中身は頼まれた 1 つだけを加工せずに返す。
import type { BenchReply, BenchRequest } from '../../shared/api/bench.ts';
import { BENCH } from '../run/files.ts';
import { summaries } from './bench/summary.ts';
import { type Context, declared, experimentOf } from './lib/context.ts';

/** 実験の GPU の実測の一覧。宣言の順に、系列とモデルと run と、済んでいればその生のファイルの目録（細胞の数/ファイルの名前と大きさ。無いものは出さない）とまとめ。
 * open を頼めば、そのファイルの中身も返す。 */
export function bench(ctx: Context, request: BenchRequest): BenchReply {
  const { plan, status } = experimentOf(ctx.runs, request.experiment);
  let opened: BenchReply['opened'] = null;
  const benches = plan.benches.map(({ name, series, model, cells }) => {
    const { state, run } = declared(
      status.benches.find(b => b.bench === name),
      `${plan.id} の実測 ${name}`,
    );
    const done = state === 'done';
    const paths = done ? cells.flatMap(count => Object.values(BENCH).map(file => `${count}/${file}`)) : [];
    const files = paths.flatMap(path => {
      const text = ctx.files.text(run.id, path);
      if (text === null) return [];
      if (request.open?.bench === name && request.open.path === path) opened = { bench: name, path, text };
      return [{ path, bytes: Buffer.byteLength(text) }];
    });
    const summary = done ? summaries(ctx.files, run.id, cells, request.detail) : [];
    return { name, input: series, model, run: { state, run: run.id }, files, summary };
  });
  return { benches, opened };
}
