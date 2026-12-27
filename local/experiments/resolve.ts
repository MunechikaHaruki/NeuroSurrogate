// 手元の側の出口。宣言（./config/）から、実験ごとに送る spec.json を組んで resolved/ に置く。計算する機械（../../remote/）は宣言を読まず、resolved/ だけを受け取って回す。
// パスは識別のための名前で、run の同一性は中身だけで決まる：
//   <実験>/parts/<モデル>.<ゲート h+n+c>.json   学習器。モデルをまたいで中身が同じなら、先に出た名前の 1 ファイルだけ
//   <実験>/models/<モデル>.json                 学習器の並びと、それぞれを当てる区画
//   <実験>/sim/<系列>/<original かモデル>/<点>.json   点は掃引の <パラメータ>=<値> か single
//   <実験>/bench/<original かモデル>.json
//   plans.json（宣言の写し。API が並びと名前を引く）、tests.json（テスト専用のモデル。pytest が読む）
// 学習データは、実験の先頭の学習の系列の元のモデルの run で、学習器はその入力を鍵で指す。
// 起こすのは ../cli.ts の write・check・names。
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashOf, inputKey } from '../../shared/hash.ts';
import { FORMATS, type Group, type Input, type PlanBench, type PlanEntry, type PlanSeries, type Spec, type SurrogateConfig, pointsOf, replacedIn } from '../../shared/spec.ts';
import { EXPERIMENTS } from './config/experiments.ts';
import { MEASURES } from './config/measures.ts';
import { TEST_MODELS } from './config/test-models.ts';
import { ORIGINAL, planOf } from './plan.ts';

/** 送る spec.json の置き場。 */
const RESOLVED = fileURLToPath(new URL('./resolved', import.meta.url));

/** 入力 1 本を回す spec。model が null なら元のモデル。1 細胞を順に進めるので CPU（GPU は 1 刻みの命令の往復で遅い）。 */
export function simSpec(input: Input, model: SurrogateConfig | null): Extract<Spec, { kind: 'sim' }> {
  return { format: FORMATS.sim, device: 'cpu', kind: 'sim', input, model: model && replacedBy(model, input) };
}

/** 学習器 1 つの spec。KAM は学習しないので、学習の入力も区画も持たない。学習する学習器の device は gpu（GPU を使うのはネットワークの前段だけ。device は同一性に入るので、方式で分けない）。 */
export function partSpec({ cell, form, data }: SurrogateConfig, { comps, ...group }: Group): Spec {
  const base = { format: FORMATS.part, kind: 'part' as const, cell, form, group };
  if (data === null) return { ...base, device: 'cpu' };
  return { ...base, device: 'gpu', input: inputKey(simSpec({ spec: data }, null)), train_comps: comps };
}

/** モデルの spec。組むだけなので CPU。 */
export function modelSpec(model: SurrogateConfig): Spec {
  const { cell, form, groups } = model;
  const parts = groups.map(group => hashOf(partSpec(model, group)));
  return { format: FORMATS.model, device: 'cpu', kind: 'model', cell, form, parts, comps: groups.map(g => g.comps) };
}

/** 入力の細胞の、どの区画をどのモデルで置き換えるか。 */
const replacedBy = (model: SurrogateConfig, { spec }: Input) => ({ surrogate: hashOf(modelSpec(model)), replace_targets: replacedIn(model, spec) });

/** GPU の実測の spec。系列の点を細胞に順に割り当てる。 */
function benchSpec(series: PlanSeries, model: SurrogateConfig | null, { cells, ncu }: PlanBench): Spec {
  const inputs = pointsOf(series).map(p => p.input);
  return { format: FORMATS.bench, device: 'gpu', kind: 'bench', inputs, model: model && replacedBy(model, inputs[0]!), cells, ncu };
}

/** 実験 1 つの、送る spec.json のパス → 中身。 */
export function resolved({ id, models, series, pairs, benches }: PlanEntry): Record<string, Spec> {
  const files: Record<string, Spec> = {};
  const configs = new Map(models.map(m => [m.name, m.config]));
  const learners = new Set<string>();
  for (const { name, config } of models) {
    for (const group of config.groups) {
      const spec = partSpec(config, group);
      if (learners.has(hashOf(spec))) continue;
      learners.add(hashOf(spec));
      const path = `${id}/parts/${name}.${group.gates.join('+').toLowerCase()}.json`;
      if (path in files) throw new Error(`${path} に違う中身の学習器が二つ来た`);
      files[path] = spec;
    }
    files[`${id}/models/${name}.json`] = modelSpec(config);
  }
  const put = (name: string, model: string | null) => {
    for (const point of pointsOf(series[name]!))
      files[`${id}/sim/${name}/${model ?? ORIGINAL}/${point.name}.json`] = simSpec(point.input, model === null ? null : configs.get(model)!);
  };
  for (const name of Object.keys(series)) put(name, null);
  for (const p of pairs) put(p.series, p.model);
  for (const b of benches) files[`${id}/bench/${b.name}.json`] = benchSpec(series[b.series]!, b.model === null ? null : configs.get(b.model)!, b);
  return files;
}

/** resolved/ に置く全部。パス → 中身。 */
function expected(): Record<string, unknown> {
  const experiments = EXPERIMENTS.map(planOf);
  const files: Record<string, unknown> = { 'tests.json': TEST_MODELS, 'plans.json': { measures: MEASURES, experiments } };
  for (const e of experiments) Object.assign(files, resolved(e));
  return files;
}

/** resolved/ のうち、今の宣言と違うファイル（足りない・余分・中身が違う）。空なら新しい。 */
export function stale(): string[] {
  const want = expected();
  const have = existsSync(RESOLVED)
    ? readdirSync(RESOLVED, { recursive: true, withFileTypes: true })
        .filter(f => f.isFile())
        .map(f => relative(RESOLVED, join(f.parentPath, f.name)))
    : [];
  const found = have.filter(path => !(path in want)).map(path => `余分 ${path}`);
  for (const [path, value] of Object.entries(want)) {
    if (!have.includes(path)) found.push(`足りない ${path}`);
    else if (JSON.stringify(JSON.parse(readFileSync(join(RESOLVED, path), 'utf8'))) !== JSON.stringify(value)) found.push(`古い ${path}`);
  }
  return found.sort();
}

/** resolved/ を今の宣言から書き直す。宣言に無いファイルは消す。 */
export function write(): void {
  const files = Object.entries(expected());
  rmSync(RESOLVED, { recursive: true, force: true });
  for (const [path, value] of files) {
    mkdirSync(dirname(join(RESOLVED, path)), { recursive: true });
    writeFileSync(join(RESOLVED, path), `${JSON.stringify(value, null, 2)}\n`);
  }
}

/** resolved/ が今の宣言と違えば、違うファイルを挙げて投げる。 */
export function check(): void {
  const found = stale();
  if (found.length > 0) throw new Error(`resolved/ が宣言と違う（bun local/cli.ts write で書き直す）:\n  ${found.join('\n  ')}`);
}

/** 実験ごとのモデルと入力の名前を書く。 */
export function names(): void {
  for (const { id, models, inputs } of EXPERIMENTS) console.log(`${id}: モデル ${Object.keys(models).join(' ')}／入力 ${Object.keys(inputs).join(' ')}`);
}
