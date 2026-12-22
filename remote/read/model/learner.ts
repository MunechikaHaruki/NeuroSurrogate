// 学習器 1 本（runs/parts/<学習器>/）の答え。欄は学習器の run の置き場に 1 つずつ対応する：組み立て（spec.json）、ゲートの空間（compressor/decode.json の曲線と、AE は compressor/plane.json の encoder の格子）、
// 圧縮器と右辺に固有の中身（compressor/own.json・rhs/own.json）、右辺の格子（rhs/field.json。./field.ts）、学習データ（学習の入力の元のモデルの run と、学習に使った区画 fit.json。./training.ts）。
// 学習データの上の圧縮（作り直したゲートと z）もここが返す。置き換えたモデルを回した z との比べは、学習の系列の入力の答え（../inputs.ts）が返す。
import type { CompressorOwn, GateSpace, Learner, LearnerIo, ModelRequest, RhsOwn } from '../../../shared/api/model.ts';
import type { Spec } from '../../../shared/spec.ts';
import {
  type CompressorJson,
  type DecodeJson,
  type FieldJson,
  type PlaneJson,
  RUN,
  type RhsJson,
  jsonOrNull,
} from '../../run/files.ts';
import type { Context } from '../lib/context.ts';
import { equationsOf } from './equations.ts';
import { correctionOf, fieldOf } from './field.ts';
import { type PartSpec, params, trainingOf } from './training.ts';

/** 組み立ての表（spec.json）。区画の型・形・群のゲート・圧縮器・潜在・右辺。 */
function setupOf({ cell, form, group }: PartSpec, latents: string[]): Learner['setup'] {
  return [
    { label: 'cell type', value: cell },
    { label: '形', value: form },
    { label: '群のゲート', value: group.gates.join('・') },
    { label: '圧縮器', value: [group.compressor, ...params(group.compressor_params)].join('・') },
    { label: '潜在', value: `${latents.join('・')}（${group.d} 次元）` },
    { label: '右辺', value: group.rhs },
  ];
}

/** 学習器の入出力の列。hybrid は右辺が z を状態に V を与えられて dz/dt を当て、膜電位も同定する形（sindy）は [V, z] を状態に隣からの電流を与えられる。 */
function ioOf({ form, group }: PartSpec, latents: string[]): LearnerIo {
  const state = form === 'sindy' ? ['V', ...latents] : latents;
  return {
    compressor: { from: group.gates.map(gate => gate.toLowerCase()), to: latents },
    rhs: { state, given: form === 'sindy' ? ['I_internal'] : ['V'], target: state.map(name => `d${name}/dt`) },
  };
}

/** 圧縮の軸：decode の曲線を、潜在の軸ごとのゲートの空間の点の並びにする。z の増える順。 */
function axesOf(decode: DecodeJson): GateSpace['axes'] {
  return decode.axes.map(({ latent, z, gates }) => ({ latent, points: z.map((_, j) => gates.map(g => g[j])), z }));
}

/** encoder の等高線の格子。ゲートの名前を群のゲートの中の位置にする。無ければ（PCA と KAM）空。 */
export function levelsOf(plane: PlaneJson | null, gates: string[]): GateSpace['levels'] {
  return (plane?.planes ?? []).map(p => ({ ...p, x: gates.indexOf(p.x), y: gates.indexOf(p.y) }));
}

/** 圧縮器に固有の中身。PCA は保持した成分の寄与率の和も添える。 */
function factsOf(own: CompressorJson): CompressorOwn {
  if (own.kind !== 'pca') return own;
  const { explained_variance_ratio: ratios, n_components: kept, components, mean } = own;
  return { kind: 'pca', ratios, kept, explained: ratios.slice(0, kept).reduce((a, b) => a + b, 0), components, mean };
}

/** 右辺に固有の中身。疎な係数の右辺（SINDy と補正）は項を式にまとめ、項ライブラリとほかの設定は spec から添える。 */
function rhsOf(spec: PartSpec, own: RhsJson): RhsOwn {
  if (own.kind !== 'sindy' && own.kind !== 'closure') return own;
  const { targets, features, xi, ...facts } = own;
  const { library_specs: library = [], ...settings } = spec.group.rhs_params;
  const sparse = {
    library: library.map(l => (l.gates ? `${l.type}（${l.gates}）` : l.type)),
    settings: params(settings),
    nnz: xi.flat().filter(v => v !== 0).length,
    size: xi.length * features.length,
    equations: equationsOf({ targets, features, xi }),
  };
  if (facts.kind === 'sindy') return { ...facts, ...sparse };
  return { ...facts, losses: { before: facts.losses.galerkin, after: facts.losses.closure }, ...sparse };
}

/** 学習器の run の答え。train は学習した入力の、実験の中の名前。comps と window は学習データを描く区画と時間の範囲。 */
export function learnerOf(
  ctx: Context,
  run: string,
  train: string | null,
  request: Pick<ModelRequest, 'comps' | 'window'>,
): Learner {
  const spec = ctx.files.json<Spec>(run, RUN.spec);
  if (spec.kind !== 'part') throw new Error(`${run} は学習器の run でない`);
  const decode = ctx.files.json<DecodeJson>(run, RUN.decode);
  const own = ctx.files.json<CompressorJson>(run, RUN.compressor);
  const rhs = ctx.files.json<RhsJson>(run, RUN.rhs);
  const field = jsonOrNull<FieldJson>(ctx.files, run, RUN.field);
  const { gates } = decode;
  const latents = decode.axes.map(axis => axis.latent);
  const { space, ...training } = trainingOf(ctx, { spec, compressor: { part: run, own, decode } }, request);
  return {
    run,
    label: gates.map(gate => gate.toLowerCase()).join('+'),
    setup: setupOf(spec, latents),
    latents,
    gates,
    train,
    gateOrder: decode.order,
    space: {
      axes: axesOf(decode),
      data: space,
      levels: levelsOf(jsonOrNull<PlaneJson>(ctx.files, run, RUN.plane), gates),
    },
    compressor: factsOf(own),
    rhs: rhsOf(spec, rhs),
    field: field && fieldOf(field, decode, spec.cell),
    correction: field && correctionOf(rhs, field, spec.cell, gates),
    ...training,
    io: ioOf(spec, latents),
  };
}
