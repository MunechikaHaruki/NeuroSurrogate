// 実験の宣言（config/experiments.yaml）。frontmatter（description）の文書と、ネットの表 nets・電流の関数 currents・モデルの関数 models・実験 experiments を持つ本体の文書の二つ。
// 電流の関数 currents とモデルの関数 models は「<名前>(<引数>, …): 本体」の表で、系列の名前とモデルの名前は、その関数の呼び出し（引数は全部書く）。
// ネットの表 nets は、回す細胞・注入する区画・置き換える区画をまとめた鍵の表で、系列の名前とモデルの学習データが鍵で引く。
// 実験はモデルを呼び出しで引き、評価の系列 sim（名前）と GPU の実測 bench を持つ。
// 同じものは YAML のアンカー（&名前・*名前・<<:）で使い回し、ここは上書きの規則を持たない。実験ごとに、何を回して何を見るかの一文 description を書く（測った数値は書かない）。
// 返すのはモデルと系列を値で持つ解決済みの実験（Plan）だけで、resolve.ts と画面は宣言の形を知らない。
import { Document as YamlDocument, isScalar, visit } from 'yaml';
import { z } from 'zod';
import {
  called,
  currentCallOf,
  fitRefsOf,
  netKeyOf,
  NetBody,
  NetKey,
  type Nets,
  fnsOf,
  inputOf,
  type Fns,
  modelOf,
  type ModelOf,
  parsed,
  type Series,
} from './base.ts';

/** 細胞の数。1 刻みのカーネルのブロック（128 細胞）の倍数。 */
const Cells = z.array(z.number().int().positive().multipleOf(128)).nonempty();

/** 測った数値の書き方。説明には書かず、結果はビューアが runs から出す。 */
const MEASURED = /\d\s*(mV|ms|µA|%|回|分|秒)/;

/** 実験の欄。description は何を回して何を見るかの一文、models はモデルの関数の呼び出しの並び（base.ts の modelOf）。
 * sim は評価の系列の名前の並び（`<ネットの鍵>-<電流の関数の呼び出し>`。base.ts の inputOf）。
 * bench は GPU の実測で、系列 series（名前）ごとに元のモデルとモデル models（名前。省けば全部。GPU のカーネルに載らない AE を外すとき書く）を細胞の数 cells で測る（ncu なら Nsight Compute で 1 刻みのカーネルも）。 */
const Setting = z.strictObject({
  description: z
    .string()
    .min(1)
    .refine(d => !MEASURED.test(d), '説明に測った数値がある（結果はビューアが出す）'),
  models: z.array(z.string()).nonempty(),
  sim: z.array(z.string()).nonempty(),
  bench: z.strictObject({ series: z.array(z.string()).nonempty(), models: z.array(z.string()).nonempty().optional(), cells: Cells, ncu: z.boolean() }).optional(),
});
export type Setting = z.infer<typeof Setting>;

/** GPU の実測 1 つ。model はモデルの名前（null なら元のモデル）、cells は並べる細胞の数、ncu は Nsight Compute で 1 刻みのカーネルを測るか。 */
export type Bench = { name: string; model: string | null; series: string; cells: number[]; ncu: boolean };

/** モデル 1 つ。name はモデルの関数の呼び出し、method と grouping は図が列を引く名前、fit は学習データ（base.ts の ModelOf）。 */
export type Model = ModelOf;

/** 解決済みの実験。モデルと系列を値で持ち、pairs が回す組（モデルの名前 × 系列の名前）。
 * groupings と methods は画面が絞り込みに使う名前の並び。名前は実験の中で一意。 */
export type Plan = {
  id: string;
  description: string;
  groupings: string[];
  methods: string[];
  models: Model[];
  series: Record<string, Series>;
  pairs: { model: string; series: string }[];
  /** GPU の実測。無ければ空。 */
  benches: Bench[];
  /** 宣言の欄（description を除く）を、アンカーを開いた YAML のまま。画面の設定はこれをそのまま見せる。 */
  declared: string;
};

/** 宣言のファイルの二つの文書。 */
const Document = z.tuple([
  z.strictObject({ description: z.string().min(1) }),
  z.strictObject({
    nets: z.record(NetKey, NetBody),
    currents: z.record(z.string(), z.unknown()),
    models: z.record(z.string(), z.unknown()),
    experiments: z.record(z.string(), Setting).refine(e => Object.keys(e).length > 0, 'experiments が空'),
  }),
]);

/** 解決済みの実験を組む。models はモデルの関数の表。回す組は 引いたモデル × 系列 の直積。 */
export function build(where: string, id: string, setting: Setting, models: Fns, currents: Fns, nets: Nets): Plan {
  const { description, models: names, sim, bench } = setting;
  const series: Record<string, Series> = {};
  for (const ref of sim) {
    const { name, series: value } = inputOf(ref, nets, currents, `${where}：`);
    if (series[name])
      throw new Error(`${where}：系列 ${name} が二つある（名前はネットの鍵と電流から付く）`);
    series[name] = value;
  }
  if (new Set(names).size !== names.length) throw new Error(`${where}：同じモデルを二つ引いている`);
  const chosen = names.map(name => modelOf(name, models, currents, nets, `${where}：`));
  const groupingList = [...new Set(chosen.map(m => m.grouping))];
  const methods = [...new Set(chosen.map(m => m.method))];
  const pairs = chosen.flatMap(m => Object.keys(series).map(s => ({ model: m.name, series: s })));
  const benches: Bench[] = [];
  const measured = bench?.models ?? chosen.map(m => m.name);
  const unknown = measured.filter(name => !chosen.some(m => m.name === name));
  if (unknown.length > 0)
    throw new Error(`${where}：GPU の実測のモデル ${unknown.join(', ')} が無い（${chosen.map(m => m.name).join(', ')}）`);
  for (const s of bench?.series ?? []) {
    if (!series[s]) throw new Error(`${where}：GPU の実測の系列 ${s} を回さない（${Object.keys(series).join(', ')}）`);
    for (const model of [null, ...measured])
      benches.push({ name: `${model ?? 'original'}@${s}`, model, series: s, cells: bench!.cells, ncu: bench!.ncu });
  }
  const { description: _, ...fields } = setting;
  const declared = yamlOf(fields);
  return { id, description, groupings: groupingList, methods, models: chosen, series, pairs, benches, declared };
}

/** 1 行の並びに置ける値。名前の関数の呼び出しの , は 1 行の並びの区切りと紛れるので、それを含む値は置かない。 */
const flat = (node: unknown): boolean => isScalar(node) && !String(node.value).includes(',');

/** 宣言の欄を YAML に書く。値だけを持つ配列と表は宣言の書き方に合わせて 1 行（[a, b]・{ k: v }）にする（, を含む値があれば複数行）。 */
function yamlOf(fields: unknown): string {
  const doc = new YamlDocument(fields, { aliasDuplicateObjects: false });
  visit(doc, {
    Seq: (_, node) => void (node.items.every(flat) && (node.flow = true)),
    Map: (_, node) => void (node.items.every(pair => flat(pair.value)) && (node.flow = true)),
  });
  return doc.toString({ lineWidth: 0, flowCollectionPadding: false });
}

/** 宣言を解決済みの実験の並びにする（書いた順）。doc は宣言の YAML を読んだ二つの文書。
 * どの実験も呼ばないモデルの関数・電流の関数・ネットの鍵と、中身の同じモデルを二つの呼び出しで書いたものがあれば投げる。 */
/** モデルの呼び出しが通る関数の名前。部品の並びのモデルなら、部品の呼び出しが通る関数も含める。 */
function modelVia(name: string, fns: Fns): string[] {
  const { via, value } = called(name, fns, '');
  const parts = Array.isArray(value) ? (value as { model: string }[]).flatMap(p => modelVia(p.model, fns)) : [];
  return [...via, ...parts];
}

export function plansOf(doc: unknown): Plan[] {
  const where = 'config/experiments.yaml';
  const [, body] = parsed(Document, where, doc);
  const models = fnsOf(body.models, `${where} の models`);
  const currents = fnsOf(body.currents, `${where} の currents`);
  const plans = Object.entries(body.experiments).map(([id, setting]) => build(`${where} の ${id}`, id, setting, models, currents, body.nets));
  const all = plans.flatMap(p => p.models);
  const contents = new Map<string, string>();
  for (const m of all) {
    const content = JSON.stringify(m.config);
    const same = contents.get(content);
    if (same !== undefined && same !== m.name) throw new Error(`${where}：モデル ${m.name} と ${same} の中身が同じ（同じモデルは一つの呼び出しで）`);
    contents.set(content, m.name);
  }
  const calledModels = new Set(all.flatMap(m => modelVia(m.name, models)));
  const idleModels = Object.keys(models).filter(f => !calledModels.has(f));
  if (idleModels.length > 0) throw new Error(`${where}：どの実験も呼ばないモデルの関数 ${idleModels.join(', ')}`);
  const series = plans.flatMap(p => Object.keys(p.series));
  const fits = all.map(m => fitRefsOf(m.fit));
  const currentCalls = [...new Set([...series.map(currentCallOf), ...fits.map(f => f.current)].filter(c => c !== undefined))];
  const currentContents = new Map<string, string>();
  for (const call of currentCalls) {
    const content = JSON.stringify(called(call, currents, '').value);
    const same = currentContents.get(content);
    if (same !== undefined) throw new Error(`${where}：電流 ${call} と ${same} の中身が同じ（同じ電流は一つの呼び出しで）`);
    currentContents.set(content, call);
  }
  const calledCurrents = new Set(currentCalls.flatMap(c => called(c, currents, '').via));
  const idle = Object.keys(currents).filter(c => !calledCurrents.has(c));
  if (idle.length > 0) throw new Error(`${where}：どの系列も呼ばない電流の関数 ${idle.join(', ')}`);
  const netsUsed = new Set([...series.map(netKeyOf), ...all.flatMap(m => m.nets)]);
  const idleNets = Object.keys(body.nets).filter(n => !netsUsed.has(n));
  if (idleNets.length > 0) throw new Error(`${where}：どの系列も学習データも引かないネット ${idleNets.join(', ')}`);
  return plans;
}
