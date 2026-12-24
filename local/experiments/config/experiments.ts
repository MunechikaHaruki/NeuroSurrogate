// 実験の並び。ビューアの experiments はこの順。1 つの実験は、モデルと入力の全部の組を回す。何を見る実験かは、実験のページ（../pages/<id>.svx）が問いとして書く。
// モデルと入力の名前は、実験の中で一意で、ページが引く。
import type { PlanBench, PlanSeries, SurrogateConfig } from '../../../shared/spec.ts';
import { MIXED, MIXED_DENDRITE, alone, chirp, into, kistler, pulse, quasi, steady, synapse, trainFor } from './inputs.ts';
import { CALCIUM_CS, STANDARD, WITH_BS, WITH_RC, aeSindy, corrected, followed, galerkinCorrected, kam, network, pcaSindy, shared } from './models.ts';

export type Experiment = {
  id: string;
  models: Record<string, SurrogateConfig>;
  inputs: Record<string, PlanSeries>;
  /** GPU の実測。元のモデルと models（名前）を、入力 input で、細胞の数 cells ごとに測る。ncu なら 1 刻みのカーネルも測る。 */
  bench?: Pick<PlanBench, 'cells' | 'ncu'> & { input: string; models: string[] };
};

/** Traub 1991 の図 8 の条件：soma へ 0.1・0.3・0.5 nA。 */
const SOMA_STEADY = into('soma', steady([3.01, 9.04, 15.06]));
/** Traub 1991 の図 9 の条件：樹状突起 c14 へ 1.5 nA。 */
const DENDRITE_STEADY = into('c14', steady([68.56]));
/** 平均 0 では元のモデルがほとんど発火しないので、15 にずらす。 */
const KISTLER = into('soma', kistler(15, 20));
/** 区画をつなぐと電流が隣へ逃げるので、soma だけのときの 3 倍の強さ。 */
const QUASI = into('soma', quasi(15, 15));

/** soma だけの細胞で壊れていないかを見る 2 本。 */
const ALONE = { 'soma-kistler': alone(kistler(0, 20)), 'soma-quasi': alone(quasi(5, 5)) };
/** 19 区画の揺らぐ電流と一定の電流と、soma だけの 2 本。 */
const BASIC = { kistler: KISTLER, steady: SOMA_STEADY, dendrite: DENDRITE_STEADY, ...ALONE };

/** 種を変えて学んだモデル。種 0 は方式の名前のまま。 */
const seeds = (name: string, model: (seed: number) => SurrogateConfig) => ({ [name]: model(0), [`${name}-s1`]: model(1), [`${name}-s2`]: model(2) });

/** ネットワークのまとめ方。重みは A を持つ区画と持たない区画の 2 組を 1 度に学ぶので、5 区画に同じ組を当てる。 */
const FOUR = shared('hnac');
/** 6 つのゲートを 5 本にまとめる、最初の世代のまとめ方。 */
const SIX = shared('mncahb', 5);

export const EXPERIMENTS: Experiment[] = [
  {
    id: 'results',
    models: { kam: kam(STANDARD), corrected: corrected(STANDARD) },
    inputs: { ...BASIC, quasi: QUASI },
  },
  {
    id: 'generations',
    models: {
      ...seeds('ae-sindy', seed => aeSindy(SIX, { seed })),
      'pca-sindy': pcaSindy(STANDARD),
      ...seeds('galerkin-corrected', seed => galerkinCorrected(STANDARD, { seed })),
      ...seeds('corrected', seed => corrected(STANDARD, { seed })),
      ...seeds('network', seed => network(FOUR, { seed })),
    },
    inputs: { kistler: KISTLER, quasi: QUASI, steady: SOMA_STEADY, dendrite: DENDRITE_STEADY },
  },
  {
    id: 'tuning',
    models: {
      'ae-sindy-1e-3': aeSindy(SIX, { threshold: 0.001 }),
      'ae-sindy-1e-2': aeSindy(SIX, { threshold: 0.01 }),
      'ae-sindy-1e-1': aeSindy(SIX, { threshold: 0.1 }),
      'pca-sindy-1e-3': pcaSindy(STANDARD, { threshold: 0.001 }),
      'pca-sindy-1e-2': pcaSindy(STANDARD, { threshold: 0.01 }),
      'pca-sindy-1e-1': pcaSindy(STANDARD, { threshold: 0.1 }),
      'galerkin-corrected-1e-4': galerkinCorrected(STANDARD, { lr: 0.0001, steps: 300 }),
      'galerkin-corrected-1e-3': galerkinCorrected(STANDARD, { lr: 0.001, steps: 300 }),
      'galerkin-corrected-1e-2': galerkinCorrected(STANDARD, { lr: 0.01, steps: 300 }),
      'corrected-1e-4': corrected(STANDARD, { lr: 0.0001 }),
      'corrected-1e-3': corrected(STANDARD, { lr: 0.001 }),
      'corrected-1e-2': corrected(STANDARD, { lr: 0.01 }),
      'network-x01': network(FOUR, { lrScale: 0.1 }),
      'network-x1': network(FOUR),
      'network-x10': network(FOUR, { lrScale: 10 }),
    },
    // ほかの実験で使わない種。ここで選んだ値を、ほかの実験の電流で確かめる
    inputs: { validation: into('soma', kistler(15, 20, [10, 11, 12])) },
  },
  {
    id: 'kam-closure-ladder',
    models: {
      'kam-hn': kam(shared('hn')),
      'corrected-hn': corrected(shared('hn')),
      'kam-hnc': kam(shared('hnc')),
      'corrected-hnc': corrected(shared('hnc')),
      kam: kam(STANDARD),
      corrected: corrected(STANDARD),
    },
    inputs: BASIC,
  },
  {
    id: 'kam-closure-break',
    models: {
      kam: kam(STANDARD),
      corrected: corrected(STANDARD),
      'kam-bs': kam(WITH_BS),
      'corrected-bs': corrected(WITH_BS),
      'kam-rc': kam(WITH_RC),
      'corrected-rc': corrected(WITH_RC),
    },
    inputs: BASIC,
  },
  {
    id: 'kam-network',
    models: {
      kam: kam(STANDARD),
      corrected: corrected(STANDARD),
      'kam-two': kam(shared('hn ac')),
      'network-speed': network(FOUR, { regate: false, data: MIXED }),
      'network-train': network(FOUR),
      'network-mixed': network(FOUR, { data: MIXED }),
      'network-mixed-s1': network(FOUR, { data: MIXED, seed: 1 }),
      'network-mixed-s2': network(FOUR, { data: MIXED, seed: 2 }),
    },
    inputs: {
      kistler: KISTLER,
      quasi: QUASI,
      steady: SOMA_STEADY,
      dendrite: DENDRITE_STEADY,
      'kistler-seeds': into('soma', kistler(15, 20, [1, 2, 3])),
      synapse: into('soma', synapse()),
      chirp: into('soma', chirp()),
      pulse: into('soma', pulse()),
      'dendrite-kistler': into('c14', kistler(60, 60)),
    },
  },
  {
    id: 'kam-network-more',
    models: {
      network: network(FOUR, { data: MIXED }),
      'kam-ms': kam(shared('hnacms')),
      'network-m': network(followed('m'), { data: MIXED }),
      'network-s': network(followed('s'), { data: MIXED }),
      'network-ms': network(followed('ms'), { data: MIXED }),
      'network-ca': network([...FOUR, ...CALCIUM_CS], { data: MIXED }),
      'network-m-ca': network([...followed('m'), ...CALCIUM_CS], { data: MIXED }),
      taught: network(FOUR, { data: MIXED, teach: true }),
      'taught-s': network(followed('s'), { data: MIXED, teach: true }),
      'taught-ms': network(followed('ms'), { data: MIXED, teach: true }),
      'taught-ca': network([...FOUR, ...CALCIUM_CS], { data: MIXED, teach: true }),
      'taught-all': network([...followed('ms'), ...CALCIUM_CS], { data: MIXED, teach: true }),
      ...seeds('taught-m-ca', seed => network([...followed('m'), ...CALCIUM_CS], { data: MIXED, teach: true, seed })),
      'dendrite-m-ca': network([...followed('m'), ...CALCIUM_CS], { data: MIXED_DENDRITE, teach: true }),
      ...seeds('network-all', seed => network([...followed('ms'), ...CALCIUM_CS], { data: MIXED, seed })),
    },
    inputs: {
      kistler: KISTLER,
      quasi: QUASI,
      steady: SOMA_STEADY,
      dendrite: DENDRITE_STEADY,
      'kistler-seeds': into('soma', kistler(15, 20, [1, 2, 3])),
      synapse: into('soma', synapse()),
      chirp: into('soma', chirp()),
      pulse: into('soma', pulse()),
      'dendrite-kistler': into('c14', kistler(60, 60)),
      // 元のモデルがバーストする電流
      'burst-soma': into('soma', steady([10, 11, 12], 3000)),
      'burst-dendrite': into('c14', steady([90], 3000)),
      'burst-pulse': into('c14', { ...pulse(), current_params: { ...pulse().current_params, duration: 3000, amplitude: 100, frequency: 2 } }),
      // GPU の実測に使うだけの短い電流
      short: into('soma', steady([10], 100)),
    },
    bench: { input: 'short', models: ['network', 'taught-m-ca'], cells: [128, 1024, 1048576], ncu: true },
  },
  {
    id: 'gpu-memory',
    models: { kam: kam(shared('hnc')), 'pca-sindy': pcaSindy(shared('hnc')) },
    // 見るのは 1 刻みの書き込みと大きさだけなので、短い一定の電流 1 本で足りる
    inputs: { short: into('soma', steady([10], 100)) },
    bench: { input: 'short', models: ['kam', 'pca-sindy'], cells: [128, 1024, 1048576], ncu: true },
  },
  {
    // エージェントが自由に条件を変えて、run と画面を確かめる。学習が短いので、結果は根拠にしない
    id: 'test',
    models: {
      kam: kam(shared('hn ac')),
      'pca-sindy': pcaSindy(shared('hn ac'), { data: trainFor(1000) }),
      'ae-sindy': aeSindy(shared('hn ac'), { data: trainFor(1000) }),
    },
    inputs: { short: into('soma', steady([0, 10], 100)) },
    bench: { input: 'short', models: ['kam', 'pca-sindy'], cells: [1024], ncu: true },
  },
];
