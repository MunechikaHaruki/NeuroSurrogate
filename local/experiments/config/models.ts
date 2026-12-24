// モデルの組み立て。方式ごとの関数が、まとめ方（どの区画のどのゲートを 1 本にするか）と、既定から変える値だけを受けて、送る設定にする。
// 学習の手順の既定値は方式ごとにここだけが持つ（決め方は ./AGENTS.md）。Python の fit 関数は既定値を持たない。
import type { Group, Learner, LibrarySpec, SimSpec, SurrogateConfig } from '../../../shared/spec.ts';
import { TRAIN } from './inputs.ts';

// ---- まとめ方

/** Na と DR を持つ樹状突起の区画。 */
const DENDRITES = ['c05', 'c07', 'c09', 'c11'];
/** Na と DR を持つ 5 区画。 */
const SPIKING = ['c05', 'c07', 'soma', 'c09', 'c11'];
/** Ca だけを持つ 12 区画。 */
const CALCIUM = ['c01', 'c02', 'c03', 'c04', 'c06', 'c10', 'c12', 'c13', 'c14', 'c15', 'c16', 'c17'];

/** まとめる 1 組：ゲート gates（小文字を並べた文字列）を、区画 comps のそれぞれで d 本（省けば 1 本）にまとめる。学習する方式は、当てる区画の軌道で学ぶ。
 * follow は gates のうち、ψ を動かさず NN が戻すだけのゲート（network だけが使う）。 */
export type Layer = { gates: string; comps: string[]; d?: number; follow?: string };

/** 標準のまとめ方。A を持つ soma は h・n・a・c、樹状突起の 4 区画は h・n・c。 */
export const STANDARD: Layer[] = [
  { gates: 'hnc', comps: DENDRITES },
  { gates: 'hnac', comps: ['soma'] },
];
/** 5 区画で同じゲートをまとめ、係数も共有する。gates を空白で区切れば、組ごとに 1 本。 */
export const shared = (gates: string, d = 1): Layer[] => gates.split(' ').map(g => ({ gates: g, comps: SPIKING, d }));
/** 5 区画の h・n・a・c に、NN が戻すだけのゲート follow を足す。 */
export const followed = (follow: string): Layer[] => [{ gates: `hnac${follow}`, comps: SPIKING, follow }];
/** Ca だけの 12 区画で、c が動かす 1 本から、c と s を戻す。 */
export const CALCIUM_CS: Layer[] = [{ gates: 'cs', comps: CALCIUM, follow: 's' }];
/** 標準に、速さが桁で違う b・s（soma）を足す。 */
export const WITH_BS: Layer[] = [...STANDARD, { gates: 'bs', comps: ['soma'] }];
/** 標準に、速さが桁で違う r・c（Ca だけの区画）を足す。 */
export const WITH_RC: Layer[] = [...STANDARD, { gates: 'rc', comps: CALCIUM }];

// ---- 方式

/** 群のゲートのレート α・β と、それに潜在を掛けたものと、基底（V、潜在、定数）。ゲートは学習のときに群のものへ絞る。 */
export const LIBRARY: LibrarySpec[] = [
  { type: 'traub_gate_forward' },
  { type: 'traub_gate_backward' },
  { type: 'traub_gate_forward_product' },
  { type: 'traub_gate_backward_product' },
  { type: 'basis' },
];

/** まとめ方の組ごとに、同じ学習器 learner を当てる。data は学習の入力（学習しないなら null）。 */
function modelOf(layers: Layer[], learner: Omit<Learner, 'gates' | 'd'>, data: SimSpec | null): SurrogateConfig {
  const groups: Group[] = layers.map(({ gates, comps, d = 1 }) => ({ ...learner, gates: [...gates.toUpperCase()], d, comps }));
  return { cell: 'Traub', form: 'hybrid', data, groups };
}

/** 学習する方式がどれも受けるもの。学習の入力。 */
type Taught = { data?: SimSpec };

/** KAM。学習しない。 */
export const kam = (layers: Layer[]) => modelOf(layers, { compressor: 'kam', rhs: 'kam', compressor_params: {}, rhs_params: {} }, null);

/** SINDy の疎回帰。threshold より小さい係数を落とす。 */
const sindy = (threshold: number) => ({
  rhs: 'sindy' as const,
  rhs_params: { library_specs: LIBRARY, optimizer: { type: 'stlsq', threshold, normalize_columns: false, alpha: 2 } },
});

/** PCA でまとめ、dz/dt を SINDy で当てる。 */
export const pcaSindy = (layers: Layer[], { threshold = 0.001, data = TRAIN }: Taught & { threshold?: number } = {}) =>
  modelOf(layers, { compressor: 'pca', compressor_params: {}, ...sindy(threshold) }, data);

/** AE（隠れ層 1 つ）でまとめ、dz/dt を SINDy で当てる。seed は重みの初めの値。 */
export const aeSindy = (layers: Layer[], { threshold = 0.1, seed = 0, data = TRAIN }: Taught & { threshold?: number; seed?: number } = {}) =>
  modelOf(layers, { compressor: 'ae', compressor_params: { epochs: 1000, lr: 0.03, seed }, ...sindy(threshold) }, data);

/** 補正の学習の手順。窓 window_ms ごとに走らせた膜電位の損失を、Adam で steps 回下げる。seed は 1 回ごとの窓の選び方。 */
type Descent = { lr: number; steps: number; window_ms: number; batch: number; clip: number; seed: number };
const DESCENT: Descent = { lr: 0.001, steps: 100, window_ms: 20, batch: 32, clip: 1, seed: 0 };

/** 土台（PCA なら Galerkin の項、KAM なら KAM の右辺）に、SINDy と同じ項の補正を足す。 */
const correction = (descent: Descent) => ({ rhs: 'closure' as const, compressor_params: {}, rhs_params: { library_specs: LIBRARY, ...descent } });

/** PCA でまとめ、Galerkin の項に補正を足す。 */
export const galerkinCorrected = (layers: Layer[], { data = TRAIN, ...descent }: Taught & Partial<Descent> = {}) =>
  modelOf(layers, { compressor: 'pca', ...correction({ ...DESCENT, lr: 0.0001, steps: 300, ...descent }) }, data);

/** KAM の右辺に、(ψ − V) を掛けた補正を足す。 */
export const corrected = (layers: Layer[], { data = TRAIN, ...descent }: Taught & Partial<Descent> = {}) =>
  modelOf(layers, { compressor: 'kam', ...correction({ ...DESCENT, ...descent }) }, data);

/** 学習の段。[窓の長さ ms, 回数, 1 回の窓の本数, 学習率]。 */
const STAGES = [
  [20, 600, 128, 0.01],
  [50, 400, 128, 0.005],
  [100, 250, 64, 0.003],
  [200, 150, 48, 0.002],
];

/** 前段の段：元のモデルの膜電位の上で ψ だけを走らせ、戻したゲートを元のゲートに合わせる。並びは STAGES と同じ。 */
const TEACH = [
  [12, 250, 512, 0.015],
  [40, 250, 512, 0.006],
];

/** KAM の速さの倍率を、(ψ, V) を受ける小さなネットワークで学ぶ。regate ならゲートごとの戻す電位も。lrScale は段の学習率に掛ける倍率。teach なら前段 TEACH から始める。 */
export const network = (
  layers: Layer[],
  { regate = true, seed = 0, lrScale = 1, teach = false, data = TRAIN }: Taught & { regate?: boolean; seed?: number; lrScale?: number; teach?: boolean } = {},
) => {
  const stages = STAGES.map(([window, steps, batch, lr]) => [window, steps, batch, lr! * lrScale]);
  const learner = { compressor: 'kam' as const, compressor_params: {}, rhs: 'network' as const, rhs_params: { width: 8, regate, stages, cap: 0.5, clip: 5, seed, ...(teach ? { teach: TEACH } : {}) } };
  const model = modelOf(layers, learner, data);
  // 従うゲートは組ごとに違うので、組の設定に足す（無い組には欄を書かない）
  const groups = model.groups.map((group, i) => {
    const follow = layers[i]!.follow;
    return follow ? { ...group, rhs_params: { ...group.rhs_params, follow: [...follow.toUpperCase()] } } : group;
  });
  return { ...model, groups };
};
