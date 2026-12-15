// 基準のファイル。resolved/ の spec と同じ形の JSON を、resolved/ の置き場と同じ名前で置き、実験はそこからの差分で書く（実験群は schema.ts）。resolve が埋める欄（format・device・ハッシュで指す欄・群のゲート、学習器の cell・form）は null で置く。
// config/models.json はモデル 1 つ（models/。細胞と形の正本）、config/parts.json は学習器 1 つ（parts/。群のゲートは群分けが、学習の入力は学習の電流が決める）、
// config/sim.json は評価の系列 1 本の電流を除いた基準（sim/<系列>/<モデル>/。刻みなど。電流は宣言の currents だけが持つ）、config/sim.fit.json は学習の系列 1 本（sim/fit.<系列>/）。基準はそれぞれ 1 つだけで、どの指し方もそこからの差分。
// 差分は JSON Merge Patch（RFC 7386：オブジェクトは欄ごとに重ね、null はその欄を消し、ほかは置き換える。そのため null という値は差分で書けない）で順に当て、当てた結果を送る形の型で確かめる（書ける欄は送る形が決める）。
// 学習器とモデルは中身と一対一の名前を持ち（learnerName とその逆の learnerFromName）、評価の系列は名前と宣言の電流の段 currents から組む（inputOf）。掃引（どの電流パラメータをどの値で振るか）は送る形に無く、電流の段でパラメータの値を並びにして書く。
// テスト専用のモデルは隣の test-models.ts が持つ。形は ../../../shared/spec.ts。綴りの確かめはここと、pytest が Python のドメインに当てて見る（remote/tests/test_surrogate.py）。
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { TEST_COMMON, TEST_DECLARATIONS } from './test-models.ts';
import type { Group, PlanSeries, SurrogateConfig } from '../../../shared/spec.ts';

/** 評価の系列 1 本。電流（掃引する前）と掃引と、置き換えたモデルの側の置換範囲（置換するノード名。互換かどうかは Python が名前ごとに検証する）。
 * 送る spec では、掃引の点ごとの入力（run の置き場の inputs/<鍵>/）と、範囲（列の名前の @ の後ろ）に分かれる。 */
export type Series = PlanSeries;

/** モデル 1 つの宣言。name はモデルの名前（実験の中の `<学習器の名前>.<群分け>` かテストの名前）で、同一性には入らない。config は群ごとの学習器の設定と、それらを組む形。 */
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
    rhs: z.enum(['sindy', 'ude', 'kam', 'closure', 'galerkin']),
    compressor_params: z.record(z.string(), z.unknown()),
    rhs_params: z.looseObject({
      library_specs: z.array(z.strictObject({ type: z.string(), gates: z.string().optional() })).optional(),
    }),
  }),
  input: FILLED,
  train_comp: z.string().nullable(),
});
/** 系列 1 本の基準の形（config/sim.json・config/sim.fit.json。resolved/ の sim/ の spec の形）。spec は電流の形。 */
function simFile<S extends z.ZodType>(spec: S) {
  return z.strictObject({
    format: FILLED,
    device: FILLED,
    kind: z.literal('sim'),
    input: z.strictObject({ spec }),
    model: z.strictObject({ surrogate: FILLED, replace_targets: z.array(z.string()).nonempty() }),
  });
}
const FitFile = simFile(SimSpec);

/** 学習器 1 つ。モデルの細胞と形、学習器の群（ゲートを除く）と学習区画、学習の入力の電流 data。 */
export type Part = {
  cell: string;
  form: 'hybrid' | 'sindy';
  group: Omit<z.infer<typeof PartsFile>['group'], 'gates'>;
  train_comp: string | null;
  data: Sim;
};

const MODELS = config('models.json');
const PARTS = config('parts.json');
const FIT = config('sim.fit.json');
/** 学習の系列で置き換える区画（sim.fit.json の model.replace_targets）。 */
const TRAIN_REPLACE = parsed(FitFile, 'config/sim.fit.json', FIT).model.replace_targets;

/** 学習器を値にする。parts.json に差分 parts を、sim.fit.json に学習の電流への差分 train を、models.json に差分 models を当てて形を確かめる。where は誤りの文に出す場所、label は学習器を指す語。
 * 圧縮器と右辺の組み合わせもここで確かめる：右辺 kam は圧縮器も kam、圧縮器 kam の右辺は kam か閉包（KAM ＋ 補正）、UDE は AE と一緒に学習するので圧縮器は ae、Galerkin は PCA の向きへ射影するので圧縮器は pca、閉包は pca か kam、SINDy と閉包でない右辺は項ライブラリを持たない。 */
export function partOf(parts: Patch, train: Patch[] = [], where = '', label = '基準', models: Patch = {}): Part {
  const at = `${where}学習器 ${label}`;
  const model = parsed(ModelsFile, `${at} のモデル${shown(models, [])}`, patched(MODELS, models));
  const part = parsed(PartsFile, `${at}${shown(parts, [])}`, patched(PARTS, parts));
  const fit = parsed(FitFile, `${at} の学習の系列${shown({}, train)}`, train.reduce(patched, FIT));
  if (fit.model.replace_targets.join('+') !== TRAIN_REPLACE.join('+'))
    throw new Error(`${at}：学習の系列の置き換える区画は config/sim.fit.json で決める`);
  const { gates: _, ...group } = part.group;
  if (group.rhs === 'kam' && group.compressor !== 'kam') throw new Error(`${at}：rhs kam は compressor も kam にする`);
  if (group.compressor === 'kam' && group.rhs !== 'kam' && group.rhs !== 'closure')
    throw new Error(`${at}：compressor kam の rhs は kam か closure（KAM ＋ 補正）`);
  if (group.rhs === 'ude' && group.compressor !== 'ae')
    throw new Error(`${at}：UDE は AE を一緒に学習するので compressor は ae`);
  if (group.rhs === 'galerkin' && group.compressor !== 'pca') throw new Error(`${at}：Galerkin は PCA の向きへ射影するので compressor は pca`);
  if (group.rhs === 'closure' && group.compressor === 'ae') throw new Error(`${at}：閉包の compressor は pca か kam`);
  if (!USES_LIBRARY.includes(group.rhs) && group.rhs_params.library_specs !== undefined)
    throw new Error(`${at}：rhs ${group.rhs} は項ライブラリを持たない（rhs_params.library_specs を null で消す）`);
  const { cell, form } = model;
  return { cell, form, group, train_comp: part.train_comp, data: fit.input.spec };
}

/** モデルの上書き 1 つ（実験の models の 1 行）。models.json への差分で、parts は parts.json への差分（群分けの群ごとに同じものを並べる）。 */
export const ModelPatch = z.looseObject({ parts: Patch.optional() });
export type ModelPatch = z.infer<typeof ModelPatch>;

/** モデルの上書きを学習器の値にする。train は学習の系列（sim.fit.json）への差分（実験の sim.fit）。 */
export function learnerOf(entry: ModelPatch, train: Patch[] = [], where = ''): Part {
  const { parts = {}, ...models } = entry;
  return partOf(parts, train, where, JSON.stringify(entry), models);
}

/** 項ライブラリを使う右辺。ほかの右辺は rhs_params.library_specs を持たない。 */
const USES_LIBRARY = ['sindy', 'closure'];
/** 右辺の種類が使わない設定を外した、学習器の基準の rhs_params。 */
function baseRhsParams(rhs: string): Record<string, unknown> {
  const { library_specs, ...rest } = (PARTS as { group: { rhs_params: Record<string, unknown> } }).group.rhs_params;
  return USES_LIBRARY.includes(rhs) ? { library_specs, ...rest } : rest;
}

/** 名前に書く値。数・真偽・文字列はそのまま、並びは + でつなぎ（1 つだけなら末尾に +）、null は none。 */
function valueText(value: unknown, where: string): string {
  if (value === null) return 'none';
  if (Array.isArray(value)) {
    if (!value.every(v => typeof v === 'string' || typeof v === 'number')) throw new Error(`${where}：並びの値 ${JSON.stringify(value)} は名前に書けない`);
    return value.length === 1 ? `${value[0]}+` : value.join('+');
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    const text = String(value);
    if (/[.\-=+]/.test(text) && typeof value === 'string') throw new Error(`${where}：値 ${text} に名前の区切り（. - = +）がある`);
    return text;
  }
  throw new Error(`${where}：値 ${JSON.stringify(value)} は名前に書けない`);
}
/** valueText の逆。 */
function valueOf(text: string): unknown {
  const scalar = (t: string): unknown => (t === 'none' ? null : t === 'true' ? true : t === 'false' ? false : /^-?\d+(\.\d+)?(e-?\d+)?$/.test(t) ? Number(t) : t);
  if (text.includes('+')) return text.split('+').filter(t => t !== '').map(scalar);
  return scalar(text);
}

/** 群 1 つの学習器の部分の名前：`<圧縮器>-<右辺>[-d<潜在>][.<設定>=<値>]…`（圧縮器と右辺が同じなら 1 語、潜在が 1 なら d を省く）。
 * 設定は右辺の設定 rhs_params のうち、学習器の基準（config/parts.json）から変えたものを、名前の順に並べる（例 pca-closure.lr=0.0001.targets=c05+c07+soma+c09+c11、pca-galerkin.projection=current、ae-sindy-d5）。
 * 右辺の種類が使わない設定（項ライブラリを持たない右辺の library_specs）は数えない。圧縮器の設定 compressor_params は基準のまま（名前に書けない）。 */
export function groupName(group: Part['group'], where = ''): string {
  const { compressor, rhs, d, rhs_params, compressor_params } = group;
  if (Object.keys(compressor_params).length > 0) throw new Error(`${where}：圧縮器の設定 ${JSON.stringify(compressor_params)} は名前に書けない`);
  const base = baseRhsParams(rhs);
  const keys = [...new Set([...Object.keys(base), ...Object.keys(rhs_params)])].sort();
  const params = keys
    .filter(k => JSON.stringify(base[k]) !== JSON.stringify(rhs_params[k]))
    .map(k => {
      if (k === 'library_specs') throw new Error(`${where}：項ライブラリを基準から変えた学習器は名前に書けない`);
      return `.${k}=${valueText(k in rhs_params ? rhs_params[k] : null, where)}`;
    });
  return `${compressor === rhs ? compressor : `${compressor}-${rhs}`}${d === 1 ? '' : `-d${d}`}${params.join('')}`;
}

/** 学習器の名前。群の部分（groupName）に、学習データが基準と違えば `-fit-<学習データの印>-<学習する区画>` を足す（fitTag。例 pca-sindy-fit-traub1-soma、pca-sindy-fit-traub19.c05+c06+c07+soma+c09+c10+c11-soma）。 */
export function learnerName(part: Part, where = ''): string {
  const base = partOf({});
  const same = JSON.stringify([part.data, part.train_comp]) === JSON.stringify([base.data, base.train_comp]);
  return same || part.group.rhs === 'kam' ? groupName(part.group, where) : `${groupName(part.group, where)}-fit-${fitTag(part.data)}-${part.train_comp ?? 'all'}`;
}

/** learnerName の逆。名前から、モデルの基準への差分 model と、学習の系列の基準への差分 train を組む。組んだ学習器にもう一度名前を付けると同じ名前に戻ることは、呼ぶ側（schema.ts の catalogOf）が確かめる。 */
export function learnerFromName(name: string, where = ''): { model: ModelPatch; train: Patch[] } {
  const [head, fit] = name.split('-fit-') as [string, string | undefined];
  const [method, ...params] = head.split(/\.(?=[a-z_]+=)/);
  const m = /^(pca|ae|kam)(?:-(sindy|ude|kam|closure|galerkin))?(?:-d(\d+))?$/.exec(method!);
  if (!m) throw new Error(`${where}学習器の名前 ${name} の ${method} が <圧縮器>-<右辺>[-d<潜在>] でない`);
  const [, compressor, rhs = compressor, d] = m;
  const rhs_params: Record<string, unknown> = {};
  for (const param of params) {
    const [key, text] = param.split(/=(.*)/s) as [string, string];
    rhs_params[key] = valueOf(text);
  }
  const removed = Object.keys((PARTS as { group: { rhs_params: Record<string, unknown> } }).group.rhs_params).filter(k => !(k in baseRhsParams(rhs!)));
  for (const k of removed) rhs_params[k] = null;
  const group = { compressor, rhs, ...(d ? { d: Number(d) } : {}), rhs_params };
  if (fit === undefined) return { model: { parts: { group } }, train: [] };
  const fm = /^(?<net>[a-z0-9]+(?:\.[a-z0-9+]+)?)(?:-(?<current>.+))?-(?<comp>[a-z0-9]+)$/.exec(fit);
  if (!fm?.groups) throw new Error(`${where}学習器の名前 ${name} の学習データ ${fit} が <ネット>[-<電流>]-<区画> でない`);
  const [target, comps] = fm.groups.net!.split('.') as [string, string | undefined];
  const baseSpec = (FIT as { input: { spec: Sim } }).input.spec;
  const spec: Record<string, unknown> = {};
  if (target !== baseSpec.target) spec.target = target;
  if (comps) spec.comps = comps.split('+');
  if (fm.groups.current) {
    const [kind, ...changes] = fm.groups.current.split(/\.(?=[a-z_]+=)/);
    if (baseSpec.current_type.split('&').at(-1) !== kind) throw new Error(`${where}学習器の名前 ${name}：学習の電流の種類は基準の ${baseSpec.current_type} だけ書ける`);
    const current_params: Record<string, unknown> = {};
    for (const change of changes) {
      const [key, text] = change.split(/=(.*)/s) as [string, string];
      if (key === 'dt') spec.dt = valueOf(text);
      else current_params[key] = valueOf(text);
    }
    if (Object.keys(current_params).length > 0) spec.current_params = current_params;
  }
  const train = Object.keys(spec).length > 0 ? [{ input: { spec } }] : [];
  return { model: { parts: { group, train_comp: fm.groups.comp } }, train };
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
  const { cell, form, data, train_comp } = part;
  return { name, config: { cell, form, data, groups, train_comp } };
}

// ---- 評価の系列

/** 電流 1 つ（宣言の currents の値）。種類 current_type とパラメータ current_params。値を並びにしたパラメータは掃引で、1 つまで。 */
export const Current = z
  .strictObject({
    current_type: z.string(),
    current_params: z.record(z.string(), z.union([z.number(), z.array(z.number()).nonempty()])),
  })
  .refine(c => Object.values(c.current_params).filter(Array.isArray).length <= 1, '掃引する（値を並びにした）パラメータは 1 つまで')
  .refine(c => Object.values(c.current_params).every(v => !Array.isArray(v) || new Set(v).size === v.length), '掃引の値が重なる');
export type Current = z.infer<typeof Current>;
/** 電流の段。名前 → 電流。系列の名前はここの名前で電流を引く。 */
export type Currents = Record<string, Current>;

/** 評価の系列 1 本の形。刺激する区画を必ず持つ。 */
const SimFile = simFile(SimSpec.required({ stim: true }));
/** 評価の系列の基準（config/sim.json）。電流は持たず（宣言の currents だけが持つ）、細胞・刻み・刺激する区画と、置き換える区画を持つ。 */
const SIM = parsed(
  simFile(SimSpec.omit({ current_type: true, current_params: true }).required({ stim: true })),
  'config/sim.json',
  config('sim.json'),
);

/** 電流の名前：種類（& の後ろ）に、基準 base から変えた値を `.<パラメータ>=<値>` で足す（消した値は none）。種類が基準と違えば値を全部書く。刻みを変えたら dt も。学習の系列の名前（基準は config/sim.fit.json）に使う。 */
function currentName(spec: Sim, base: Sim): string {
  const kind = spec.current_type.split('&').at(-1);
  const from = spec.current_type === base.current_type ? base.current_params : {};
  const keys = [...new Set([...Object.keys(from), ...Object.keys(spec.current_params)])].sort();
  const changed = keys
    .filter(k => from[k] !== spec.current_params[k])
    .map(k => `${k}=${spec.current_params[k] ?? 'none'}`);
  if (spec.dt !== base.dt) changed.push(`dt=${spec.dt}`);
  return [kind, ...changed].join('.');
}

/** 系列の名前の形：`<ネット>[.<抜き出す区画>]-<電流の名前>-in.<注入する区画>-sub.<置き換える区画>`。区画の並びは + でつなぐ。 */
const SERIES_NAME = /^(?<target>[a-z0-9]+)(?:\.(?<comps>[a-z0-9+]+))?-(?<current>[a-z0-9-]+?)-in\.(?<stim>[a-z0-9]+)-sub\.(?<replace>[a-z0-9+]+)$/;

/** 系列を名前から組む。ネット・抜き出す区画・注入する区画・置き換える区画は名前から、電流は名前で currents から引き、刻みは基準（config/sim.json）から。
 * 電流のパラメータのうち値が並びのものは掃引になる。where は誤りの文に出す場所。 */
export function inputOf(name: string, currents: Currents, where = ''): { name: string; series: Series } {
  const m = SERIES_NAME.exec(name)?.groups;
  if (!m) throw new Error(`${where}系列 ${name} が <ネット>[.<区画>]-<電流>-in.<区画>-sub.<区画> でない`);
  const current = currents[m.current!];
  if (!current) throw new Error(`${where}系列 ${name}：電流 ${m.current} が currents に無い（${Object.keys(currents).join(', ')}）`);
  const swept = Object.entries(current.current_params).find(([, v]) => Array.isArray(v));
  const current_params = Object.fromEntries(Object.entries(current.current_params).filter(([, v]) => !Array.isArray(v))) as Record<string, number>;
  const value = {
    ...SIM,
    input: {
      spec: {
        ...SIM.input.spec,
        target: m.target,
        ...(m.comps ? { comps: m.comps.split('+') } : {}),
        stim: m.stim,
        current_type: current.current_type,
        current_params,
      },
    },
    model: { ...SIM.model, replace_targets: m.replace!.split('+') },
  };
  const { input, model } = parsed(SimFile, `${where}系列 ${name}`, value);
  const { spec } = input;
  const { replace_targets } = model;
  if (spec.comps) {
    const outside = [spec.stim, ...replace_targets].filter(c => !spec.comps!.includes(c));
    if (outside.length > 0) throw new Error(`${where}系列 ${name}：${outside.join('・')} を抜き出す区画 comps に入れていない`);
  }
  const sweep = swept ? { param: swept[0], values: swept[1] as number[] } : null;
  return { name, series: { spec, sweep, replace_targets } };
}

/** 学習の系列の名前。中身から付ける：`<ネット>-<電流>-in.<注入する区画>-sub.<置き換える区画>`。電流は currentName で、学習の基準（config/sim.fit.json）から変えた値を持つ。 */
function trainName(series: Pick<Series, 'spec' | 'replace_targets'>): string {
  const { spec } = series;
  const net = spec.comps ? `${spec.target}.${spec.comps.join('+')}` : spec.target;
  return `${net}-${currentName(spec, (FIT as { input: { spec: Sim } }).input.spec)}-in.${spec.stim ?? 'soma'}-sub.${series.replace_targets.join('+')}`;
}

/** モデルの学習の系列。学習用の電流（config.data）を単発で回す入力で、その元のモデルの run が学習器の学習データになる。置き換える区画は sim.fit.json の model.replace_targets。
 * 名前は頭に fit. を付け、学習器の基準の電流から変えた値を持つ（fit.traub1-train-in.soma-sub.soma）。 */
export function trainSeries(config: SurrogateConfig): { name: string; series: Series } {
  const series: Series = { spec: config.data, sweep: null, replace_targets: TRAIN_REPLACE };
  return { name: `fit.${trainName(series)}`, series };
}

/** 学習データの印。学習の系列の名前のうちネットと電流の部分で、電流が学習の基準（config/sim.fit.json）のままなら電流を省く（traub1、traub19.c05+c07+soma、traub19-train.duration=1000）。学習器の名前の -fit- の後ろに付く。 */
export function fitTag(data: Sim): string {
  const net = data.comps ? `${data.target}.${data.comps.join('+')}` : data.target;
  const current = currentName(data, (FIT as { input: { spec: Sim } }).input.spec);
  return current === 'train' ? net : `${net}-${current}`;
}

/** 基準のファイルを読み込むときに確かめる。 */
partOf({});

/** テスト専用のモデル。学習器の基準に差分を重ね、テストの共通の差分（学習の電流を縮める）を最後に当てる。 */
export const TESTS: Record<string, ModelDecl> = {};
for (const [name, { grouping, train, models, ...parts }] of Object.entries(TEST_DECLARATIONS))
  TESTS[name] = modelFrom(
    name,
    partOf(parts, [...(train ? [train] : []), TEST_COMMON], `テスト ${name} の `, name, models),
    grouping,
  );
