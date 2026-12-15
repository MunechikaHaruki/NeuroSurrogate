// 実験の宣言（config/experiments.yaml）。frontmatter（description）の文書と、電流の関数 currents・学習器の関数 learners・学習の段 models・テストの段 experiments を持つ本体の文書の二つ。
// 学習器の関数 learners と電流の関数 currents は「<名前>(<引数>, …): 本体」の表で、学習の段 models の名前と系列の名前は、その関数の呼び出し（引数は全部書く）。名前は宣言全体で一意。
// ネットの表 nets は、回す細胞・注入する区画・置き換える区画をまとめた鍵の表で、系列の名前と学習データが鍵で引く。
// テストの段の実験は、学習の段のモデルを名前で引き、評価の系列 sim（名前。電流は currents の名前で引く）と GPU の実測 bench を持つ。
// 同じものは YAML のアンカー（&名前・*名前・<<:）で使い回し、ここは上書きの規則を持たない。実験ごとに、何を回して何を見るかの一文 description を書く（測った数値は書かない）。
// 返すのはモデルと系列を値で持つ解決済みの実験（Plan）だけで、resolve.ts と画面は宣言の形を知らない。
import { Document as YamlDocument, isScalar, visit } from 'yaml';
import { z } from 'zod';
import {
  Patch,
  groupings,
  currentFnOf,
  fitCurrentFnOf,
  fitNetOf,
  netKeyOf,
  NetBody,
  NetKey,
  type Nets,
  fnsOf,
  inputOf,
  type Fns,
  learnerFromName,
  learnerOf,
  modelFrom,
  parsed,
  type ModelDecl,
  type Part,
  type Series,
} from './base.ts';

/** 細胞の数。1 刻みのカーネルのブロック（128 細胞）の倍数。 */
const Cells = z.array(z.number().int().positive().multipleOf(128)).nonempty();

/** 測った数値の書き方。説明には書かず、結果はビューアが runs から出す。 */
const MEASURED = /\d\s*(mV|ms|µA|%|回|分|秒)/;

/** 学習の段の 1 行。`<学習器の名前>.<群分け>` か、`<学習器の名前>.{h,n,a,c}`（並べたゲートの全部の群分け）。学習器の名前は学習器の関数の呼び出しで、名前から中身を組む（base.ts の learnerFromName）。 */
const Trained = z.string().regex(/\.(?:[a-z+_]+|\{[a-z,]+\})$/, '<学習器の名前>.<群分け> か <学習器の名前>.{ゲート,…} でない');

/** テストの段の実験の欄。description は何を回して何を見るかの一文、models は学習の段のモデルの名前の並び（`<学習器>.*` はその学習器の全部の群分け）。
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

/** モデル 1 つ。name は実験の中の名前（`<学習器の名前>.<群分け>`）、method と grouping は図が列を引く名前。 */
export type Model = ModelDecl & { method: string; grouping: string };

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
    learners: z.record(z.string(), z.unknown()),
    models: z.array(Trained).nonempty(),
    experiments: z.record(z.string(), Setting).refine(e => Object.keys(e).length > 0, 'experiments が空'),
  }),
]);

/** 学習の段をモデルの並びにする（書いた順）。名前から学習器を組み、書き方が一つだけであること（関数の引数を宣言の順に全部書く）と、中身の同じ学習器が二つの名前に無いことを確かめる。学習データは学習器の名前の -fit- の後ろで、電流は電流の関数の呼び出し。 */
export function catalogOf(where: string, rows: string[], learners: Fns, currents: Fns, nets: Nets): Model[] {
  const models: Model[] = [];
  const contents = new Map<string, string>();
  for (const [i, row] of rows.entries()) {
    const at = `${where} の models[${i}] ${row}：`;
    const cut = row.lastIndexOf('.');
    const method = row.slice(0, cut);
    const written = row.slice(cut + 1);
    const { model, train } = learnerFromName(method, learners, currents, nets, at);
    const part = learnerOf(model, train, at);
    const content = JSON.stringify(part);
    const same = contents.get(content);
    if (same !== undefined && same !== method) throw new Error(`${at}学習器 ${method} と ${same} の中身が同じ（同じ学習器は一つの名前で）`);
    contents.set(content, method);
    const list = written.startsWith('{') ? groupings(written.slice(1, -1).split(',')) : [written];
    for (const g of list) {
      const name = `${method}.${g}`;
      if (models.some(m => m.name === name)) throw new Error(`${at}モデル ${name} が二つある`);
      models.push({ ...modelFrom(name, part, g), method, grouping: g });
    }
  }
  return models;
}

/** 解決済みの実験を組む。catalog は学習の段のモデル。回す組は 引いたモデル × 系列 の直積。 */
export function build(where: string, id: string, setting: Setting, catalog: Model[], currents: Fns, nets: Nets): Plan {
  const { description, models: names, sim, bench } = setting;
  const series: Record<string, Series> = {};
  for (const ref of sim) {
    const { name, series: value } = inputOf(ref, nets, currents, `${where}：`);
    if (series[name])
      throw new Error(`${where}：系列 ${name} が二つある（名前はネットの鍵と電流から付く）`);
    series[name] = value;
  }
  const models = names.flatMap(name => {
    const found = name.endsWith('.*') ? catalog.filter(m => m.method === name.slice(0, -2)) : catalog.filter(m => m.name === name);
    if (found.length === 0) throw new Error(`${where}：モデル ${name} が学習の段に無い`);
    return found;
  });
  if (new Set(models.map(m => m.name)).size !== models.length) throw new Error(`${where}：同じモデルを二つ引いている`);
  const groupingList = [...new Set(models.map(m => m.grouping))];
  const methods = [...new Set(models.map(m => m.method))];
  const pairs = models.flatMap(m => Object.keys(series).map(s => ({ model: m.name, series: s })));
  const benches: Bench[] = [];
  const measured = bench?.models ?? models.map(m => m.name);
  const unknown = measured.filter(name => !models.some(m => m.name === name));
  if (unknown.length > 0)
    throw new Error(`${where}：GPU の実測のモデル ${unknown.join(', ')} が無い（${models.map(m => m.name).join(', ')}）`);
  for (const s of bench?.series ?? []) {
    if (!series[s]) throw new Error(`${where}：GPU の実測の系列 ${s} を回さない（${Object.keys(series).join(', ')}）`);
    for (const model of [null, ...measured])
      benches.push({ name: `${model ?? 'original'}@${s}`, model, series: s, cells: bench!.cells, ncu: bench!.ncu });
  }
  const { description: _, ...fields } = setting;
  const declared = yamlOf(fields);
  return { id, description, groupings: groupingList, methods, models, series, pairs, benches, declared };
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

/** 宣言を解決済みの実験の並びにする（書いた順）。doc は宣言の YAML を読んだ二つの文書。学習の段のモデルで、どの実験も引かないものがあれば投げる。 */
export function plansOf(doc: unknown): Plan[] {
  const where = 'config/experiments.yaml';
  const [, body] = parsed(Document, where, doc);
  const learners = fnsOf(body.learners, `${where} の learners`);
  const currents = fnsOf(body.currents, `${where} の currents`);
  const catalog = catalogOf(where, body.models, learners, currents, body.nets);
  const plans = Object.entries(body.experiments).map(([id, setting]) => build(`${where} の ${id}`, id, setting, catalog, currents, body.nets));
  const unused = catalog.filter(m => !plans.some(p => p.models.some(n => n.name === m.name))).map(m => m.name);
  if (unused.length > 0) throw new Error(`${where}：どの実験も引かないモデル ${unused.join(', ')}`);
  const heads = new Set(catalog.map(m => m.method.split('-fit-')[0]!.split('(')[0]));
  const idleLearners = Object.keys(learners).filter(f => !heads.has(f));
  if (idleLearners.length > 0) throw new Error(`${where}：どのモデルも呼ばない学習器の関数 ${idleLearners.join(', ')}`);
  const series = plans.flatMap(p => Object.keys(p.series));
  const called = new Set([...series.map(currentFnOf), ...catalog.map(m => fitCurrentFnOf(m.method))]);
  const idle = Object.keys(currents).filter(c => !called.has(c));
  if (idle.length > 0) throw new Error(`${where}：どの系列も呼ばない電流の関数 ${idle.join(', ')}`);
  const netsUsed = new Set([...series.map(netKeyOf), ...catalog.map(m => fitNetOf(m.method))]);
  const idleNets = Object.keys(body.nets).filter(n => !netsUsed.has(n));
  if (idleNets.length > 0) throw new Error(`${where}：どの系列も学習データも引かないネット ${idleNets.join(', ')}`);
  return plans;
}
