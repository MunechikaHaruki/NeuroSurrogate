// テスト専用のモデル。pytest（remote/tests/）が名前で引く。どの実験にも入れない。形と有限性だけを見るので、学習の入力は 180 ms、学習の回数も数回に切り詰める。
// 区画を当てるのはテストの側なので、群は当てる区画を持たず、学習に使う区画 train_comps を代わりに持つ。
import type { Learner, LibrarySpec, SimSpec, SurrogateConfig } from '../../../shared/spec.ts';
import { LIBRARY } from './models.ts';

type TestModel = Omit<SurrogateConfig, 'groups'> & { groups: Learner[]; train_comps: string[] | null };

const HH_LIBRARY: LibrarySpec[] = [
  { type: 'hh_gate_forward' },
  { type: 'hh_gate_backward' },
  { type: 'hh_gate_forward_product' },
  { type: 'hh_gate_backward_product' },
  { type: 'basis' },
];
const teacher = (target: string, comps?: string[]): SimSpec => ({
  target,
  current_type: 'train',
  dt: 0.01,
  current_params: { duration: 180 },
  ...(comps ? { comps } : {}),
});

/** PCA と SINDy の学習器。gates は小文字の並び。 */
const sindy = (gates: string, d = 1, library = LIBRARY): Learner => ({
  gates: [...gates.toUpperCase()],
  compressor: 'pca',
  d,
  rhs: 'sindy',
  compressor_params: {},
  rhs_params: { library_specs: library, optimizer: { type: 'stlsq', threshold: 0.01, normalize_columns: false, alpha: 2 } },
});
const kam = (gates: string): Learner => ({ ...sindy(gates), compressor: 'kam', rhs: 'kam', rhs_params: {} });
/** 補正の学習器。 */
const closure = (compressor: 'pca' | 'kam'): Learner => ({
  ...sindy('nh'),
  compressor,
  rhs: 'closure',
  rhs_params: { library_specs: LIBRARY, lr: 0.0001, steps: 3, window_ms: 1, batch: 4, clip: 1, seed: 0 },
});

const hh = (learner: Learner, form: 'hybrid' | 'sindy' = 'hybrid'): TestModel => ({
  cell: 'HodgkinHuxley',
  form,
  data: teacher('hh'),
  groups: [learner],
  train_comps: ['soma'],
});
/** soma で学ぶ。comps は 19 区画から抜き出す区画（省けば全部）。 */
const traub = (groups: Learner[], comps?: string[]): TestModel => ({
  cell: 'Traub',
  form: 'hybrid',
  data: teacher('traub19', comps),
  groups,
  train_comps: ['soma'],
});

/** 小さな NN の、短い学習。 */
const TINY = {
  width: 4,
  regate: true,
  stages: [
    [1, 3, 4, 0.01],
    [2, 2, 4, 0.01],
  ],
  cap: 0.5,
  clip: 5,
  seed: 0,
};

export const TEST_MODELS: Record<string, TestModel> = {
  _test_hh_sindy: hh(sindy('mhn', 3, HH_LIBRARY), 'sindy'),
  _test_hh_hybrid: hh(sindy('mhn', 3, HH_LIBRARY)),
  _test_hh_ae: hh({ ...sindy('mhn', 2, HH_LIBRARY), compressor: 'ae', compressor_params: { epochs: 20, lr: 0.03, seed: 0 } }),
  _test_traub_hybrid: traub([sindy('mncahbsr', 5)]),
  /** s・r は元の式のまま、項には s・r のレートも入れる。 */
  _test_traub_hybrid_sr_physics: traub([sindy('mncahb', 5, LIBRARY.map(l => (l.type === 'basis' ? l : { ...l, gates: 'msncahrb' })))]),
  _test_traub_hybrid_hn: traub([sindy('nh')]),
  _test_traub_two_groups: traub([sindy('nh'), sindy('ac')]),
  _test_traub_kam: { ...traub([kam('nh'), kam('ac')]), data: null },
  /** Galerkin の項 + 補正。 */
  _test_traub_closure: traub([closure('pca')], ['soma']),
  /** KAM + (ψ − V)・補正。 */
  _test_traub_kam_closure: traub([closure('kam')], ['soma']),
  /** soma と、A 電流を持たない樹状突起を一緒に置き換える。 */
  _test_traub_kam_network: {
    ...traub(
      [
        {
          ...kam('hnac'),
          rhs: 'network',
          rhs_params: TINY,
        },
      ],
      ['c06', 'c07', 'soma'],
    ),
    train_comps: ['c07', 'soma'],
  },
  /** m・s は NN が戻すだけ。 */
  _test_traub_kam_network_follow: { ...traub([{ ...kam('hnacms'), rhs: 'network', rhs_params: { ...TINY, follow: ['M', 'S'] } }], ['c06', 'c07', 'soma']), train_comps: ['c07', 'soma'] },
  /** Ca だけの区画。ψ を動かすのは c だけ。 */
  _test_traub_kam_network_calcium: { ...traub([{ ...kam('cs'), rhs: 'network', rhs_params: { ...TINY, follow: ['S'], teach: [[2, 2, 4, 0.01]] } }], ['c06', 'c07', 'soma']), train_comps: ['c06'] },
};
