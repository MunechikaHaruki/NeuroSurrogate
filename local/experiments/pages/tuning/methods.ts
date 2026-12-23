// 方式と、試したつまみの値。損失の図、Γ の表、学習の途中の図が同じものを使う。

/** 方式と、試したつまみの値（モデルの名前の末尾と、見出し）。 */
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
export const METHODS = [
  { model: 'ae-sindy', label: 'AE + SINDy', knob: '閾値', tried: THRESHOLDS },
  { model: 'pca-sindy', label: 'PCA + SINDy', knob: '閾値', tried: THRESHOLDS },
  { model: 'galerkin-corrected', label: 'PCA + Galerkin + 補正', knob: '学習率', tried: RATES },
  { model: 'corrected', label: 'KAM + 補正', knob: '学習率', tried: RATES },
  { model: 'network', label: 'KAM + NN', knob: '段の学習率', tried: SCALES },
];

/** 確かめの電流の系列。 */
export const INPUT = 'validation';
