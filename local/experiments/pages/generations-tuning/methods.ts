// 世代ごとの、試したつまみの値。損失の図、Γ の表、学習の途中の図が同じものを使う。

/** 試した値（モデルの名前の末尾と、見出し）。 */
export const RATES = [
  { suffix: '1e-4', value: '0.0001' },
  { suffix: '1e-3', value: '0.001' },
  { suffix: '1e-2', value: '0.01' },
];
const THRESHOLDS = [
  { suffix: '1e-3', value: '0.001' },
  { suffix: '1e-2', value: '0.01' },
  { suffix: '1e-1', value: '0.1' },
];
const SCALES = [
  { suffix: 'x01', value: '0.1 倍' },
  { suffix: 'x1', value: '1 倍' },
  { suffix: 'x10', value: '10 倍' },
];
/** つまみ 1 つ。tried は、宣言のモデルの名前と、値の見出し。 */
export type Knob = { label: string; knob: string; tried: { model: string; value: string }[] };
/** 名前が <方式>-<値の末尾> のモデル。 */
const named = (model: string, tried: { suffix: string; value: string }[]) => tried.map(({ suffix, value }) => ({ model: `${model}-${suffix}`, value }));
/** 世代ごとの、その中で試したつまみ。 */
export const SINDY: Knob[] = [{ label: '閾値', knob: '閾値', tried: named('pca-sindy', THRESHOLDS) }];
export const PROJECTION: Knob[] = [{ label: '学習率', knob: '学習率', tried: named('galerkin-corrected', RATES) }];
export const CORRECTION: Knob[] = [{ label: '学習率', knob: '学習率', tried: named('corrected', RATES) }];
export const NETWORK: Knob[] = [
  {
    label: '直す所',
    knob: '直す所',
    tried: [
      { model: 'kam-two', value: 'ψ を 2 本' },
      { model: 'network-speed', value: '速さだけ' },
      { model: 'network-mixed', value: '速さと戻し方' },
    ],
  },
  {
    label: '学習電流',
    knob: '学習電流',
    tried: [
      { model: 'network-x1', value: '4 つの値' },
      { model: 'network-mixed', value: '混ぜる' },
      { model: 'network-mixed-s1', value: '種 1' },
      { model: 'network-mixed-s2', value: '種 2' },
    ],
  },
  { label: '段の学習率', knob: '段の学習率', tried: named('network', SCALES) },
];

/** 確かめの電流の系列。 */
export const INPUT = 'validation';
