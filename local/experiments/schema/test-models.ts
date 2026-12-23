// テスト専用のモデルの宣言。学習器の共通の基準 TEST_PART に差分を、モデルの共通の基準 TEST_MODEL に models を、学習の電流の共通の基準 TEST_TRAIN に train を重ね、群分け grouping で並べる（base.ts の partOf と modelFrom）。
// どのテストにも最後に TEST_COMMON（学習の電流を 180 ms に縮める）を当てる。名前は _test_ で始め、どの実験にも入れない。tests/ と resolve.test.ts が名前で引く。

/** SINDy の疎回帰（宣言の pca-sindy と同じ値）。 */
const OPTIMIZER = { type: 'stlsq', threshold: 0.01, normalize_columns: false, alpha: 2.0 };
/** テストのモデルの学習器の共通の基準（学習器の基準 config/parts.json は骨組みだけなので、ここで埋める）。PCA と SINDy、潜在 1 本、soma で学習。SINDy でない右辺は optimizer を null で消す。 */
export const TEST_PART = { group: { compressor: 'pca', d: 1, rhs: 'sindy', rhs_params: { optimizer: OPTIMIZER } }, train_comps: ['soma'] };
/** 補正の学習の手順。テストは形と有限性だけを見るので、窓と回数を切り詰める。 */
const CLOSURE = { optimizer: null, projection: 'pca', anchor: false, learn_compressor: false, lr: 0.0001, steps: 3, window_ms: 1, batch: 4, l1: 0, clip: 1 };
/** テストのモデルの共通の細胞と形（モデルの基準 config/models.json は骨組みだけなので、ここで埋める）。 */
export const TEST_MODEL = { cell: 'Traub', form: 'hybrid' };
/** テストのモデルの学習の電流の共通の基準。19 区画に学習用の電流。 */
export const TEST_TRAIN = { input: { spec: { target: 'traub19', current_type: 'train', dt: 0.01, current_params: { duration: 9000 } } } };
/** どのテストのモデルにも最後に当てる差分。学習の電流を 180 ms に縮める。 */
export const TEST_COMMON = { input: { spec: { current_params: { duration: 180 } } } };

/** HH の既定の項ライブラリ（細胞のゲートの項と定数・電位の項）。 */
const HH_LIBRARY = [
  { type: 'hh_gate_forward' },
  { type: 'hh_gate_backward' },
  { type: 'hh_gate_forward_product' },
  { type: 'hh_gate_backward_product' },
  { type: 'basis' },
];
/** HH を教師にする学習器の差分。 */
const HH = { models: { cell: 'HodgkinHuxley' }, train: { input: { spec: { target: 'hh' } } } };

/** テスト専用のモデル。grouping は群分け、models はモデルの基準への、train は学習の系列の基準への、ほかは学習器の基準への差分（JSON Merge Patch）。 */
export const TEST_DECLARATIONS: Record<
  string,
  { grouping: string; models?: Record<string, unknown>; train?: Record<string, unknown> } & Record<string, unknown>
> = {
  /** テストは形と有限性だけを見るので、決定的で速い PCA にする（_test_ はどれもテスト専用で、tests が名前で引く）。 */
  _test_hh_sindy: {
    grouping: 'm+h+n',
    ...HH,
    models: { ...HH.models, form: 'sindy' },
    group: { d: 3, rhs_params: { library_specs: HH_LIBRARY } },
  },
  _test_hh_hybrid: {
    grouping: 'm+h+n',
    ...HH,
    group: { d: 3, rhs_params: { library_specs: HH_LIBRARY } },
  },
  /** AE の経路を踏むだけなので epochs を切り詰める。 */
  _test_hh_ae: {
    grouping: 'm+h+n',
    ...HH,
    group: { compressor: 'ae', d: 2, compressor_params: { epochs: 20, lr: 0.03 }, rhs_params: { library_specs: HH_LIBRARY } },
  },
  _test_traub_hybrid: { grouping: 'm+n+c+a+h+b+s+r', group: { d: 5 } },
  _test_traub_hybrid_sr_physics: {
    grouping: 'm+n+c+a+h+b',
    group: {
      d: 5,
      rhs_params: {
        library_specs: [
          { type: 'traub_gate_forward', gates: 'msncahrb' },
          { type: 'traub_gate_backward', gates: 'msncahrb' },
          { type: 'traub_gate_forward_product', gates: 'msncahrb' },
          { type: 'traub_gate_backward_product', gates: 'msncahrb' },
          { type: 'basis' },
        ],
      },
    },
  },
  _test_traub_hybrid_hn: { grouping: 'n+h' },
  /** 群を 2 つ持つ形。{h,n} と {a,c} をそれぞれ 1 本へ縮め、残りは元の式。 */
  _test_traub_two_groups: { grouping: 'n+h_a+c' },
  _test_traub_kam: {
    grouping: 'n+h_a+c',
    group: { compressor: 'kam', rhs: 'kam', rhs_params: { library_specs: null, optimizer: null } },
  },
  /** Galerkin に補正を足し、膜電位の窓で係数を決める経路。速さのため単一区画で、窓と回数を切り詰める。 */
  _test_traub_closure: {
    grouping: 'n+h',
    train: { input: { spec: { comps: ['soma'] } } },
    group: { rhs: 'closure', rhs_params: CLOSURE },
  },
  /** KAM の右辺に補正を足し、膜電位の窓で係数を決める経路（KAM ＋ 補正）。 */
  _test_traub_kam_closure: {
    grouping: 'n+h',
    train: { input: { spec: { comps: ['soma'] } } },
    group: { compressor: 'kam', rhs: 'closure', rhs_params: CLOSURE },
  },
  /** KAM ＋ 補正で、補正に (ψ − V) を掛けて落ち着いた状態で 0 にする経路。 */
  _test_traub_kam_anchor: {
    grouping: 'n+h',
    train: { input: { spec: { comps: ['soma'] } } },
    group: { compressor: 'kam', rhs: 'closure', rhs_params: { ...CLOSURE, anchor: true } },
  },
  /** KAM の速さの倍率と戻し方をネットワークで学ぶ経路（KAM ＋ ネットワーク）。soma と、A 電流を持たない樹状突起を一緒に置き換える。 */
  _test_traub_kam_network: {
    grouping: 'h+n+a+c',
    train_comps: ['c07', 'soma'],
    train: { input: { spec: { comps: ['c06', 'c07', 'soma'] } } },
    group: {
      compressor: 'kam',
      rhs: 'network',
      rhs_params: { optimizer: null, width: 4, regate: true, stages: [[1, 3, 4, 0.01], [2, 2, 4, 0.01]], cap: 0.5, clip: 5, seed: 0 },
    },
  },
  /** 補正の係数と一緒に、PCA の向きと中心も膜電位の窓で学ぶ経路。 */
  _test_traub_closure_learn: {
    grouping: 'n+h',
    train: { input: { spec: { comps: ['soma'] } } },
    group: { rhs: 'closure', rhs_params: { ...CLOSURE, learn_compressor: true } },
  },
  /** 補正を持たない Galerkin だけの右辺。学習するのは PCA だけ。 */
  _test_traub_galerkin: {
    grouping: 'n+h',
    train: { input: { spec: { comps: ['soma'] } } },
    group: { rhs: 'galerkin', rhs_params: { library_specs: null, optimizer: null, projection: 'pca' } },
  },
  /** encoder・decoder と潜在方程式（NN）を同じロスで学習する経路。項ライブラリは持たない。 */
  _test_traub_ude: {
    grouping: 'm+n+c+a+h+b+s+r',
    train: { input: { spec: { target: 'traub19' } } },
    group: {
      compressor: 'ae',
      d: 3,
      rhs: 'ude',
      compressor_params: { epochs: 20, lr: 0.03 },
      rhs_params: {
        library_specs: null,
        optimizer: null,
        epochs: 20,
        lr: 0.003,
        window: 20,
        batch: 16,
        hidden: 32,
        depth: 2,
        w_recon: 1.0,
        pull: 20.0,
      },
    },
  },
};
