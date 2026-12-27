// スライド（../slides.svx）の図が並べるモデルと電流。
import { SERIES } from 'svx-kit/palette';

/** 比べるモデル。色は波形の線。 */
export const MODELS = [
  { model: 'kam', label: 'KAM', color: SERIES[1]! },
  { model: 'corrected', label: 'KAM + 補正', color: SERIES[2]! },
  { model: 'network', label: 'KAM + NN', color: SERIES[4]! },
];
/** 波形に並べる線。元のモデルを先頭に置く。 */
export const LINES = [{ model: null, label: '元のモデル', color: SERIES[0]! }, ...MODELS];

/** Γ の表の列：系列と、掃引の点の番号と、見出し。 */
export type Column = { input: string; point: number; label: string };

/** 19 区画の細胞への、変わる電流。 */
export const VARIED: Column[] = [
  { input: 'kistler', point: 0, label: 'ランダム' },
  { input: 'kistler-seeds', point: 0, label: '種 1' },
  { input: 'kistler-seeds', point: 1, label: '種 2' },
  { input: 'kistler-seeds', point: 2, label: '種 3' },
  { input: 'quasi', point: 0, label: '準周期' },
  { input: 'synapse', point: 0, label: 'シナプス' },
  { input: 'chirp', point: 0, label: 'チャープ' },
  { input: 'pulse', point: 0, label: '矩形' },
  { input: 'dendrite-kistler', point: 0, label: '樹状突起' },
];

/** 切り出した細胞体だけへの電流。 */
export const ALONE: Column[] = [
  { input: 'soma-kistler', point: 0, label: 'ランダム' },
  { input: 'soma-quasi', point: 0, label: '準周期' },
];
