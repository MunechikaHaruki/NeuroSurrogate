// 基準のファイル。resolved/ の spec と同じ形の JSON を、resolved/ の置き場と同じ名前で置き、実験はそこからの差分で書く（実験群は schema.ts）。resolve が埋める欄（format・device・ハッシュで指す欄・群のゲート、学習器の cell・form）は null で置く。
// config/models.json はモデル 1 つ（models/。細胞と形の正本）、config/parts.json は学習器 1 つ（parts/。群のゲートは群分けが、学習の入力は学習の電流が決める）、
// config/sim.json は系列 1 本の骨組み（sim/<系列>/<モデル>/。評価の系列も学習の系列も同じ形。値は宣言の名前と電流の関数が埋める）。骨組みはそれぞれ 1 つだけで、宣言の名前と関数の表から値を組んで重ねる。
// 差分は JSON Merge Patch（RFC 7386：オブジェクトは欄ごとに重ね、null はその欄を消し、ほかは置き換える。そのため null という値は差分で書けない）で順に当て、当てた結果を送る形の型で確かめる（書ける欄は送る形が決める）。
// モデルと電流は宣言の関数の表（models・currents）から、名前に書いた呼び出しで組む（modelOf・inputOf）。掃引（どの電流パラメータをどの値で振るか）は送る形に無く、電流の段でパラメータの値を並びにして書く。
// テスト専用のモデルは隣の test-models.ts が持つ。形は ../../../shared/spec.ts。綴りの確かめはここと、pytest が Python のドメインに当てて見る（remote/tests/test_surrogate.py）。
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { TEST_COMMON, TEST_DECLARATIONS, TEST_MODEL, TEST_PART, TEST_TRAIN } from './test-models.ts';
import type { Group, PlanSeries, SurrogateConfig } from '../../../shared/spec.ts';

/** 評価の系列 1 本。電流（掃引する前）と掃引と、置き換えたモデルの側の置換範囲（置換するノード名。互換かどうかは Python が名前ごとに検証する）。
 * 送る spec では、掃引の点ごとの入力（run の置き場の inputs/<鍵>/）と、範囲（列の名前の @ の後ろ）に分かれる。 */
export type Series = PlanSeries;

/** モデル 1 つの宣言。name はモデルの名前（実験の中のモデルの関数の呼び出しかテストの名前）で、同一性には入らない。config は群ごとの学習器の設定と、それらを組む形。 */
export type ModelDecl = { name: string; config: SurrogateConfig };

/** 宣言を形に当てる。誤りはどこの何かが分かる一文にする。 */
export function parsed<T>(schema: z.ZodType<T>, where: string, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error(`${where}：${z.prettifyError(result.error)}`);
  return result.data;
}

type Json = unknown;
const isObject = (v: Json): v is Record<string, Json> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** JSON Merge Patch。オブジェクトは欄ごとに重ね、null はその欄を消し、配列や値は置き換える。 */
export function patched(target: Json, patch: Json): Json {
  if (!isObject(patch)) return structuredClone(patch);
  const out: Record<string, Json> = isObject(target) ? structuredClone(target) : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete out[key];
    else out[key] = patched(out[key], value);
  }
  return out;
}

/** 基準に重ねる差分。 */
export const Patch = z.record(z.string(), z.unknown());
export type Patch = z.infer<typeof Patch>;
const CONFIG = new URL('../config/', import.meta.url);

/** config/<名前> の JSON。 */
function config(name: string): Json {
  return JSON.parse(readFileSync(new URL(name, CONFIG), 'utf8'));
}

/** 誤りの文に出す差分。当てた順に並べる。 */
function shown(diff: Patch, commons: Patch[]): string {
  const all = [diff, ...commons].filter(p => Object.keys(p).length > 0);
  return all.length === 0 ? '' : ` に差分 ${all.map(p => JSON.stringify(p)).join(' → ')}`;
}

// ---- 学習器とモデル

const SimSpec = z.strictObject({
  target: z.string(),
  current_type: z.string(),
  dt: z.number().positive(),
  current_params: z.record(z.string(), z.number()),
  stim: z.string().optional(),
  comps: z.array(z.string()).nonempty().optional(),
});
type Sim = z.infer<typeof SimSpec>;

/** resolve が埋める欄。基準では null。 */
const FILLED = z.null();

/** モデル 1 つの基準の形（config/models.json。resolved/ の models/ の spec の形）。 */
const ModelsFile = z.strictObject({
  format: FILLED,
  device: FILLED,
  kind: z.literal('model'),
  cell: z.string(),
  form: z.enum(['hybrid', 'sindy']),
  parts: FILLED,
});
/** 学習器 1 つの基準の形（config/parts.json。resolved/ の parts/ の spec の形）。cell・form はモデルから、群のゲートは群分けから、学習の入力は学習の系列から埋まる。 */
const PartsFile = z.strictObject({
  format: FILLED,
  device: FILLED,
  kind: z.literal('part'),
  cell: FILLED,
  form: FILLED,
  group: z.strictObject({
    gates: FILLED,
    compressor: z.enum(['pca', 'ae', 'kam']),
    d: z.number().int().positive(),
    rhs: z.enum(['sindy', 'ude', 'kam', 'closure', 'galerkin', 'network']),
    compressor_params: z.record(z.string(), z.unknown()),
    rhs_params: z.looseObject({
      library_specs: z.array(z.strictObject({ type: z.string(), gates: z.string().optional() })).optional(),
    }),
  }),
  input: FILLED,
  train_comps: z.array(z.string()).nonempty().nullable(),
});
/** 系列 1 本の形（骨組みは config/sim.json。resolved/ の sim/ の spec の形）。spec は電流の形。 */
function simFile<S extends z.ZodType>(spec: S) {
  return z.strictObject({
    format: FILLED,
    device: FILLED,
    kind: z.literal('sim'),
    input: z.strictObject({ spec }),
    model: z.strictObject({ surrogate: FILLED, replace_targets: z.array(z.string()).nonempty() }),
  });
}
/** 学習の入力の形。学習の電流への差分を重ねて確かめる。 */
const FitFile = z.strictObject({ input: z.strictObject({ spec: SimSpec }) });

/** 学習器 1 つ。モデルの細胞と形、学習器の群（ゲートを除く）と学習区画、学習の入力の電流 data。 */
export type Part = {
  cell: string;
  form: 'hybrid' | 'sindy';
  group: Omit<z.infer<typeof PartsFile>['group'], 'gates'>;
  train_comps: string[] | null;
  /** 学習データを取るシミュレーション。学習しない KAM は持たない。 */
  data: Sim | null;
};

const MODELS = config('models.json');
const PARTS = config('parts.json');
/** 学習の入力の骨組み。値は学習の電流への差分（モデルの関数の学習データ）が埋める。 */
const FIT = { input: { spec: null } };
/** 項ライブラリを使う右辺の項ライブラリ。群のゲートのレート α_x・β_x とその潜在倍と、基底（V、潜在、定数、form=sindy なら流入電流）。ゲートは学習のときに群のゲートへ絞る（Python の model.py の _own_rates）。 */
const LIBRARY = [
  { type: 'traub_gate_forward' },
  { type: 'traub_gate_backward' },
  { type: 'traub_gate_forward_product' },
  { type: 'traub_gate_backward_product' },
  { type: 'basis' },
];

/** 学習器を値にする。parts.json に差分 parts を、学習の入力の骨組みに学習の電流への差分 train を、models.json に差分 models を当てて形を確かめる。where は誤りの文に出す場所、label は学習器を指す語。
 * 圧縮器と右辺の組み合わせもここで確かめる：右辺 kam は圧縮器も kam、圧縮器 kam の右辺は kam か closure（KAM ＋ 補正）か network（KAM ＋ ネットワーク。圧縮器は kam だけ）、UDE は AE と一緒に学習するので圧縮器は ae、Galerkin は PCA の向きへ射影するので圧縮器は pca、closure（土台 ＋ 補正）は pca か kam、sindy と closure でない右辺は項ライブラリを持たない。 */
export function partOf(parts: Patch, train: Patch[] = [], where = '', label = '基準', models: Patch = {}): Part {
  const at = `${where}学習器 ${label}`;
  const model = parsed(ModelsFile, `${at} のモデル${shown(models, [])}`, patched(MODELS, models));
  const filled = patched(PARTS, parts) as { group: { rhs?: string; rhs_params?: Record<string, unknown> } };
  if (
    filled.group?.rhs &&
    USES_LIBRARY.includes(filled.group.rhs) &&
    filled.group.rhs_params &&
    !('library_specs' in filled.group.rhs_params)
  )
    filled.group.rhs_params = { library_specs: LIBRARY, ...filled.group.rhs_params };
  const part = parsed(PartsFile, `${at}${shown(parts, [])}`, filled);
  const fit =
    train.length > 0 ? parsed(FitFile, `${at} の学習の系列${shown({}, train)}`, train.reduce(patched, FIT)) : null;
  const { gates: _, ...group } = part.group;
  if (group.rhs === 'kam' && fit) throw new Error(`${at}：KAM は学習しないので学習データを持たない`);
  if (group.rhs !== 'kam' && !fit) throw new Error(`${at}：学習する学習器は学習データ（fit）を書く`);
  if (group.rhs === 'kam' && group.compressor !== 'kam') throw new Error(`${at}：rhs kam は compressor も kam にする`);
  if (group.compressor === 'kam' && !['kam', 'closure', 'network'].includes(group.rhs))
    throw new Error(`${at}：compressor kam の rhs は kam か closure（KAM ＋ 補正）か network（KAM ＋ ネットワーク）`);
  if (group.rhs === 'network' && group.compressor !== 'kam')
    throw new Error(`${at}：右辺 network は KAM を直すので compressor は kam`);
  if (group.rhs === 'ude' && group.compressor !== 'ae')
    throw new Error(`${at}：UDE は AE を一緒に学習するので compressor は ae`);
  if (group.rhs === 'galerkin' && group.compressor !== 'pca')
    throw new Error(`${at}：Galerkin は PCA の向きへ射影するので compressor は pca`);
  if (group.rhs === 'closure' && group.compressor === 'ae') throw new Error(`${at}：右辺 closure（土台 ＋ 補正）の compressor は pca か kam`);
  if ('targets' in group.rhs_params)
    throw new Error(`${at}：学習に使う区画は学習データのネットの置き換える区画だけで決まる（rhs_params.targets は書けない）`);
  if (!USES_LIBRARY.includes(group.rhs) && group.rhs_params.library_specs !== undefined)
    throw new Error(`${at}：rhs ${group.rhs} は項ライブラリを持たない（rhs_params.library_specs を null で消す）`);
  const { cell, form } = model;
  return { cell, form, group, train_comps: part.train_comps, data: fit ? fit.input.spec : null };
}

/** モデルの上書き 1 つ（実験の models の 1 行）。models.json への差分で、parts は parts.json への差分（群分けの群ごとに同じものを並べる）。 */
export const ModelPatch = z.looseObject({ parts: Patch.optional() });
export type ModelPatch = z.infer<typeof ModelPatch>;

/** モデルの上書きを学習器の値にする。train は学習の入力への差分（モデルの関数の学習データ）。 */
export function learnerOf(entry: ModelPatch, train: Patch[] = [], where = ''): Part {
  const { parts = {}, ...models } = entry;
  return partOf(parts, train, where, JSON.stringify(entry), models);
}

/** 項ライブラリを使う右辺。ほかの右辺は rhs_params.library_specs を持たない。 */
const USES_LIBRARY = ['sindy', 'closure'];

// ---- 関数の表と呼び出し
// 宣言のモデルの段 models と電流の段 currents は、どちらも「関数の表」。鍵は `<名前>(<引数>, …)`（引数が無ければ `<名前>`）、値は本体で、本体の中の `$<引数>` の値が呼び出しの値に置き換わる。
// 呼び出しは `<名前>(<引数>=<値>,…)`（引数が無ければ `<名前>`）と書き、引数は宣言の順に全部書く（省略しない。空白は入れない）。値は数・真偽・語、並びは + でつなぐ（1 つだけなら末尾に +）。
// 本体が文なら、それは同じ表の関数の呼び出しで、引数の一部を束ねた関数になる（`train9k: train(duration=9000)`）。呼ぶと、その呼び出しの本体まで開く。

/** 関数 1 つ。params は引数の名前（宣言の順）、body は本体（文なら同じ表の関数の呼び出し）。 */
export type Fn = { name: string; params: string[]; body: unknown };
/** 関数の表。名前 → 関数。 */
export type Fns = Record<string, Fn>;

/** 関数の表を宣言の鍵と本体から組む。 */
export function fnsOf(table: Record<string, unknown>, where: string): Fns {
  const fns: Fns = {};
  for (const [key, body] of Object.entries(table)) {
    const m = /^(?<name>[a-z0-9]+(?:-[a-z0-9]+)*)(?:\((?<params>[a-z_, ]*)\))?$/.exec(key)?.groups;
    if (!m) throw new Error(`${where}：鍵 ${key} が <名前>(<引数>, …) でない`);
    const params = m.params
      ? m.params
          .split(',')
          .map(p => p.trim())
          .filter(p => p !== '')
      : [];
    if (fns[m.name!]) throw new Error(`${where}：関数 ${m.name} が二つある`);
    const used = new Set(
      JSON.stringify(body)
        .match(/\$[a-z_]+/g)
        ?.map(t => t.slice(1)) ?? [],
    );
    const missing = params.filter(p => !used.has(p));
    const extra = [...used].filter(p => !params.includes(p));
    if (missing.length > 0 || extra.length > 0)
      throw new Error(
        `${where}：関数 ${key} の引数と本体の $ が合わない（本体に無い引数 ${missing.join(', ') || 'なし'}、引数に無い $ ${extra.join(', ') || 'なし'}）`,
      );
    fns[m.name!] = { name: m.name!, params, body };
  }
  return fns;
}

/** 名前に書く値。数・真偽・語はそのまま、並びは + でつなぐ（1 つだけなら末尾に +）。 */
function valueText(value: unknown, where: string): string {
  if (Array.isArray(value)) {
    if (!value.every(v => typeof v === 'string' || typeof v === 'number'))
      throw new Error(`${where}：並びの値 ${JSON.stringify(value)} は名前に書けない`);
    return value.length === 1 ? `${value[0]}+` : value.join('+');
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'string' && /^[A-Za-z0-9_]+$/.test(value)) return value;
  throw new Error(`${where}：値 ${JSON.stringify(value)} は名前に書けない`);
}
/** valueText の逆。 */
function valueOf(text: string): unknown {
  const scalar = (t: string): unknown =>
    t === 'true' ? true : t === 'false' ? false : /^-?\d+(\.\d+)?(e-?\d+)?$/.test(t) ? Number(t) : t;
  if (text.includes('+'))
    return text
      .split('+')
      .filter(t => t !== '')
      .map(scalar);
  return scalar(text);
}

/** 本体の `$<引数>` を値に置き換える。値まるごとの `$<引数>` は値そのものに、文の中の `$<引数>`（`long(value): steady(duration=1000,value=$value)`）は名前に書く形の値に。 */
function substituted(body: unknown, args: Record<string, unknown>): unknown {
  if (typeof body === 'string' && /^\$[a-z_]+$/.test(body)) return args[body.slice(1)];
  if (typeof body === 'string') return body.replace(/\$([a-z_]+)/g, (_, k: string) => valueText(args[k], body));
  if (Array.isArray(body)) return body.map(b => substituted(b, args));
  if (body && typeof body === 'object')
    return Object.fromEntries(Object.entries(body).map(([k, v]) => [k, substituted(v, args)]));
  return body;
}

/** 呼び出し `<名前>(<引数>=<値>,…)` を読み、関数の本体に値を入れたものを返す。引数を宣言の順に全部書いた形だけを受ける。
 * 束ねた関数は本体の呼び出しまで開き、via に通った関数の名前を並べる（使わない関数を見つけるため）。 */
export function called(
  text: string,
  fns: Fns,
  where: string,
): { fn: Fn; args: Record<string, unknown>; value: unknown; via: string[] } {
  const m = /^(?<name>[a-z0-9-]+)(?:\((?<args>[^()]*)\))?$/.exec(text)?.groups;
  if (!m) throw new Error(`${where}${text}：呼び出しが <名前>(<引数>=<値>,…) でない`);
  const name = m.name!;
  const pairs = m.args === undefined ? [] : m.args.split(',');
  const fn = fns[name];
  if (!fn) throw new Error(`${where}${text}：関数 ${name} が無い（${Object.keys(fns).join(', ')}）`);
  const keys = pairs.map(p => p.split('=')[0]!);
  if (keys.join(',') !== fn.params.join(','))
    throw new Error(
      `${where}${text}：引数は ${fn.params.length > 0 ? `(${fn.params.map(p => `${p}=…`).join(',')})` : '無し'} の順に全部書く`,
    );
  const args = Object.fromEntries(
    pairs.map(p => {
      const [k, v] = p.split(/=(.*)/s) as [string, string];
      return [k, valueOf(v)];
    }),
  );
  const canonical =
    fn.params.length === 0 ? fn.name : `${fn.name}(${fn.params.map(p => `${p}=${valueText(args[p], where + text + '：')}`).join(',')})`;
  if (canonical !== text) throw new Error(`${where}${text}：書き方は ${canonical}`);
  const value = substituted(fn.body, args);
  if (typeof fn.body !== 'string') return { fn, args, value, via: [fn.name] };
  const inner = called(value as string, fns, `${where}${text} が束ねた `);
  return { fn, args, value: inner.value, via: [fn.name, ...inner.via] };
}

// ---- ネットの表
// 宣言の nets は、どの細胞を回し（target、抜き出す区画 comps）、どこに注入し（stim）、どこを置き換えるか（replace_targets）を一つにまとめた鍵の表。
// 鍵は `<シミュレーションの対象><置き換える区画のイオン電流>`（traub19NaDR）で、ただのラベル（中身は本体が持つ）。系列の名前と学習データはこの鍵で引く。

/** ネットの鍵。英数字だけ（名前の中で - . + を区切りに使うので）。 */
export const NetKey = z.string().regex(/^[A-Za-z0-9]+$/, 'ネットの鍵は英数字だけ');
/** ネット 1 つ。抜き出す区画 comps を省けば全部の区画。 */
export const NetBody = z.strictObject({
  target: z.string(),
  comps: z.array(z.string()).nonempty().optional(),
  stim: z.string(),
  replace_targets: z.array(z.string()).nonempty(),
});
/** ネットの表。鍵 → ネット。 */
export type Nets = Record<string, z.infer<typeof NetBody>>;

/** ネットの鍵を引く。 */
function netOf(key: string, nets: Nets, where: string): z.infer<typeof NetBody> {
  const net = nets[key];
  if (!net) throw new Error(`${where}ネット ${key} が nets に無い（${Object.keys(nets).join(', ')}）`);
  return net;
}

// ---- モデルの関数
// 宣言のモデルの段 models は関数の表で、本体はモデル 1 つの全部：細胞 cell と形 form、群分け grouping（群の中のゲートは +、群どうしは _。h+n_a+c）、
// 学習器の圧縮器 compressor・潜在の本数 d・右辺 rhs とその設定、学習データ fit（ネットの鍵 net と、教師電流の電流の関数の呼び出し current）。学習しない KAM は fit を持たない。
// 実験はモデルを関数の呼び出しで引き、呼び出しがそのままモデルの名前になる。
// 本体が部品の並びなら、区画のゲートの組ごとに群を変えるモデル：部品はモデルの関数の呼び出しで、部品の群はその部品の区画にだけ当たる。
// 当てる区画は、学習する部品なら学習データのネットの置き換える区画（学習と置き換えの区画は一致する）、学習しない KAM の部品は net に書くネットの置き換える区画。

/** 部品 1 つ。model はモデルの関数の呼び出し、net は学習しない部品が当てる区画のネットの鍵。 */
const Layer = z.strictObject({ model: z.string(), net: z.string().optional() });

/** モデルの関数の本体。grouping は群分けの名前（引数から入ると + で分かれた並びになるので、+ でつなぎ直す）。 */
const ModelBody = z.strictObject({
  cell: z.string(),
  form: z.enum(['hybrid', 'sindy']),
  grouping: z.union([z.string(), z.array(z.string()).nonempty()]).transform(g => (Array.isArray(g) ? g.join('+') : g)),
  compressor: z.string(),
  d: z.number().int().positive(),
  rhs: z.string(),
  compressor_params: z.record(z.string(), z.unknown()).optional(),
  rhs_params: z.record(z.string(), z.unknown()).optional(),
  fit: z.strictObject({ net: z.string(), current: z.string() }).optional(),
});

/** 宣言のモデル 1 つ。name はモデルの関数の呼び出し、method は呼び出しから群分けの引数を除いたもの（群分けを引数に持たなければ呼び出しのまま。画面の行の名前と、学習器の置き場の名前）、
 * grouping は群分けの名前（部品の並びのモデルは部品ごとに「当てる区画 群分け」を ／ でつないだもの）、fit は学習データの `<ネットの鍵>-<電流の関数の呼び出し>`（学習の系列の名前。学習しない KAM は null）。 */
export type ModelOf = ModelDecl & { method: string; grouping: string; fit: string | null; nets: string[] };

/** 部品の並びのモデル。部品の群に当てる区画を付けて並べ、学習の入力は部品でそろえる。 */
function layeredOf(call: string, layers: unknown, models: Fns, currents: Fns, nets: Nets, where: string): ModelOf {
  const at = `${where}モデル ${call}`;
  const items = parsed(z.array(Layer).nonempty(), at, layers);
  const parts = items.map((item, i) => {
    const m = modelOf(item.model, models, currents, nets, `${at} の部品 ${i + 1} の `);
    if (m.nets.length > 1) throw new Error(`${at}：部品 ${item.model} が部品の並び`);
    if (m.fit && item.net) throw new Error(`${at}：学習する部品 ${item.model} は学習データのネットの区画に当たる（net は書かない）`);
    if (!m.fit && !item.net) throw new Error(`${at}：学習しない部品 ${item.model} は当てる区画のネット net を書く`);
    const key = item.net ?? m.nets[0]!;
    const comps = netOf(key, nets, `${at} の部品 ${item.model} の `).replace_targets;
    return { m, key, groups: m.config.groups.map(g => ({ ...g, comps: [...comps] })) };
  });
  const [first] = parts;
  for (const { m } of parts) {
    const same = (k: 'cell' | 'form' | 'data') => JSON.stringify(m.config[k]) === JSON.stringify(first!.m.config[k]);
    if (!same('cell') || !same('form') || !same('data'))
      throw new Error(`${at}：部品の細胞・形・学習の入力がそろわない（${m.name}）`);
  }
  const learned = parts.filter(p => p.m.fit);
  const train = learned.flatMap(p => p.groups[0]!.comps);
  const config = {
    ...first!.m.config,
    groups: parts.flatMap(p => p.groups),
    train_comps: learned.length > 0 ? [...new Set(train)] : null,
  };
  return {
    name: call,
    config,
    method: call,
    // 群分けの名前は部品ごとに「当てる区画 群分け」を ／ でつなぐ（_ は同じ区画の群どうしの区切りなので使わない）
    grouping: parts.map(p => `${p.groups[0]!.comps.join('・')} ${p.m.grouping}`).join('／'),
    fit: learned[0]?.m.fit ?? null,
    nets: parts.map(p => p.key),
  };
}

/** モデルの関数の呼び出しを値にする。学習データは鍵の細胞・抜き出す区画・注入する区画で教師電流を回し、学習には鍵の置き換える区画の全部を使う。項ライブラリを持たない右辺には library_specs を外す。 */
export function modelOf(call: string, models: Fns, currents: Fns, nets: Nets, where = ''): ModelOf {
  const { fn, args, value } = called(call, models, where);
  if (Array.isArray(value)) return layeredOf(call, value, models, currents, nets, where);
  const body = parsed(ModelBody, `${where}モデル ${call}`, value);
  const { cell, form, grouping, fit, ...group } = body;
  const rhs_params = { ...(group.rhs_params ?? {}) };
  if (!USES_LIBRARY.includes(group.rhs)) rhs_params.library_specs = null;
  const patch = { ...group, rhs_params };
  let train: Patch[] = [];
  let parts: Record<string, unknown> = { group: patch };
  if (fit) {
    const net = netOf(fit.net, nets, `${where}モデル ${call} の学習データの `);
    const current = called(fit.current, currents, `${where}モデル ${call} の教師電流 `).value as Record<string, unknown>;
    const spec = { target: net.target, ...(net.comps ? { comps: net.comps } : {}), stim: net.stim, ...current };
    train = [{ input: { spec } }];
    parts = { ...parts, train_comps: net.replace_targets };
  }
  const part = learnerOf({ cell, form, parts }, train, `${where}モデル ${call} の `);
  const rest = fn.params.filter(p => p !== 'grouping');
  const method = !fn.params.includes('grouping')
    ? call
    : rest.length === 0
      ? fn.name
      : `${fn.name}(${rest.map(p => `${p}=${valueText(args[p], call)}`).join(',')})`;
  return { ...modelFrom(call, part, grouping), method, grouping, fit: fit ? `${fit.net}-${fit.current}` : null, nets: fit ? [fit.net] : [] };
}

/** モデルの関数の呼び出しの学習データが引くネットの鍵と電流の呼び出し（使わない鍵と電流の関数を見つけるため）。 */
export function fitRefsOf(fit: string | null): { net?: string; current?: string } {
  if (!fit) return {};
  const cut = fit.indexOf('-');
  return { net: fit.slice(0, cut), current: fit.slice(cut + 1) };
}

/** 学習の系列の名前 `fit.<ネットの鍵>-<電流の関数の呼び出し>`。 */
export function trainSeriesName(fit: string): string {
  return `fit.${fit}`;
}

/** ゲートの群分けを全部並べる。2 つ以上のゲートを入れた群だけを、群の中は `+`、群の間は `_` でつないで名前にし（例 h+n_a+c）、全部が 1 つずつの分け方は除く。減らす状態の少ない順、同じなら名前の順。 */
export function groupings(gates: string[]): string[] {
  let partitions: string[][][] = [[]];
  for (const gate of gates) {
    const next: string[][][] = [];
    for (const blocks of partitions) {
      for (let i = 0; i < blocks.length; i++) next.push(blocks.map((b, j) => (j === i ? [...b, gate] : b)));
      next.push([...blocks, [gate]]);
    }
    partitions = next;
  }
  const list: { name: string; reduced: number }[] = [];
  for (const blocks of partitions) {
    const groups = blocks.filter(b => b.length > 1);
    if (groups.length === 0) continue;
    let reduced = 0;
    for (const g of groups) reduced += g.length - 1;
    list.push({ name: groups.map(g => g.join('+')).join('_'), reduced });
  }
  list.sort((x, y) => x.reduced - y.reduced || x.name.localeCompare(y.name));
  return list.map(g => g.name);
}

/** 群分けの名前（`h+n_a+c`）を状態の名前の群（[['H','N'],['A','C']]）にする。 */
export function groupsOf(grouping: string): string[][] {
  const groups: string[][] = [];
  for (const block of grouping.split('_').map(b => b.split('+'))) {
    if (block.length < 2 || block.some(g => g.length !== 1))
      throw new Error(`群分け ${grouping} の群 ${block.join('+')} は 1 文字のゲートを 2 つ以上 + でつないでいない`);
    groups.push(block.map(g => g.toUpperCase()));
  }
  return groups;
}

/** 学習器を群分けの群の数だけ並べてモデルにする。どの群も同じ学習器の設定で、ゲートだけが違う。name は表示の名前で、同一性には入らない。 */
export function modelFrom(name: string, part: Part, grouping: string): ModelDecl {
  const groups: Group[] = groupsOf(grouping).map(gates => ({ gates, ...part.group }));
  const { cell, form, data, train_comps } = part;
  return { name, config: { cell, form, data, groups, train_comps } };
}

// ---- 評価の系列

/** 電流 1 つ（宣言の電流の関数 currents の本体に値を入れたもの）。種類 current_type とパラメータ current_params と刻み dt。値を並びにしたパラメータは掃引で、1 つまで。 */
const Current = z
  .strictObject({
    current_type: z.string(),
    current_params: z.record(z.string(), z.union([z.number(), z.array(z.number()).nonempty()])),
    dt: z.number().positive(),
  })
  .refine(
    c => Object.values(c.current_params).filter(Array.isArray).length <= 1,
    '掃引する（値を並びにした）パラメータは 1 つまで',
  )
  .refine(
    c => Object.values(c.current_params).every(v => !Array.isArray(v) || new Set(v).size === v.length),
    '掃引の値が重なる',
  );

/** 評価の系列 1 本の形。刺激する区画を必ず持つ。 */
const SimFile = simFile(SimSpec.required({ stim: true }));
/** 評価の系列の基準（config/sim.json）。骨組みだけで、値は系列の名前と電流の関数が埋める。 */
const SIM = config('sim.json') as { input: object; model: object };

/** 系列の名前の形：`<ネットの鍵>-<電流の関数の呼び出し>`。 */
const SERIES_NAME = /^(?<net>[A-Za-z0-9]+)-(?<current>.+)$/;

/** 系列の名前が呼ぶ電流の呼び出し。 */
export function currentCallOf(name: string): string | undefined {
  return SERIES_NAME.exec(name)?.groups?.current;
}

/** 系列の名前が引くネットの鍵。 */
export function netKeyOf(name: string): string | undefined {
  return SERIES_NAME.exec(name)?.groups?.net;
}

/** 系列を名前から組む。細胞・抜き出す区画・注入する区画・置き換える区画はネットの表 nets の鍵から、電流と刻みは電流の関数 currents の呼び出しから。
 * 電流のパラメータのうち値が並びのものは掃引になる。where は誤りの文に出す場所。 */
export function inputOf(name: string, nets: Nets, currents: Fns, where = ''): { name: string; series: Series } {
  const m = SERIES_NAME.exec(name)?.groups;
  if (!m) throw new Error(`${where}系列 ${name} が <ネットの鍵>-<電流> でない`);
  const net = netOf(m.net!, nets, `${where}系列 ${name} の `);
  const current = parsed(
    Current,
    `${where}系列 ${name} の電流`,
    called(m.current!, currents, `${where}系列 ${name} の電流 `).value,
  );
  const swept = Object.entries(current.current_params).find(([, v]) => Array.isArray(v));
  const current_params = Object.fromEntries(
    Object.entries(current.current_params).filter(([, v]) => !Array.isArray(v)),
  ) as Record<string, number>;
  const value = {
    ...SIM,
    input: {
      spec: {
        target: net.target,
        current_type: current.current_type,
        dt: current.dt,
        current_params,
        stim: net.stim,
        ...(net.comps ? { comps: net.comps } : {}),
      },
    },
    model: { ...SIM.model, replace_targets: net.replace_targets },
  };
  const { input, model } = parsed(SimFile, `${where}系列 ${name}`, value);
  const { spec } = input;
  const { replace_targets } = model;
  if (spec.comps) {
    const outside = [spec.stim, ...replace_targets].filter(c => !spec.comps!.includes(c));
    if (outside.length > 0)
      throw new Error(`${where}系列 ${name}：${outside.join('・')} を抜き出す区画 comps に入れていない`);
  }
  const sweep = swept ? { param: swept[0], values: swept[1] as number[] } : null;
  return { name, series: { spec, sweep, replace_targets } };
}

/** モデルの学習の系列。学習用の電流（config.data）を単発で回す入力で、その元のモデルの run が学習器の学習データになる。モデルはこの系列では回さない（学習の電流で確かめたい実験は sim に系列として書く）ので、置き換える区画は学習に使う区画を形の上で持つだけ。名前は呼ぶ側がモデルの学習データから付ける（trainSeriesName）。 */
export function trainSeries(config: SurrogateConfig): Series {
  if (!config.data) throw new Error('学習しない KAM は学習の系列を持たない');
  if (!config.train_comps) throw new Error('学習の系列は学習に使う区画を持つ');
  return { spec: config.data, sweep: null, replace_targets: config.train_comps as [string, ...string[]] };
}

/** テスト専用のモデル。学習器の共通の基準に差分を重ね、学習の電流は共通の基準にテストの差分と共通の差分（学習の電流を縮める）を当てる。学習しない KAM は学習データを持たない。 */
export const TESTS: Record<string, ModelDecl> = {};
for (const [name, { grouping, train, models, ...parts }] of Object.entries(TEST_DECLARATIONS))
  TESTS[name] = modelFrom(
    name,
    partOf(
      patched(TEST_PART, parts) as Patch,
      (parts as { group?: { rhs?: string } }).group?.rhs === 'kam'
        ? []
        : [TEST_TRAIN, ...(train ? [train] : []), TEST_COMMON],
      `テスト ${name} の `,
      name,
      patched(TEST_MODEL, models ?? {}) as Patch,
    ),
    grouping,
  );
