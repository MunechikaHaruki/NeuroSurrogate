// 4 つの世代の並び。世代は、まとめた変数の式をどう作るかで数える。Γ の表と、学習の種の図が同じものを使う。
import { tex } from '../../../lib/draw/tex.ts';
import type { Row } from '../blocks/compare.svelte';

/** 世代。欄は、まとめるゲート、まとめ方、まとめた変数の式。 */
/** soma と、A を持たない樹状突起の組。 */
const STANDARD = `${tex`h, n, a, c`}（樹状突起は ${tex`h, n, c`}）を 1 本に`;
const FOUR = tex`h, n, a, c`;
export const ROWS: Row[] = [
  { model: 'pca-sindy', label: '1. PCA + SINDy', cells: [STANDARD, 'PCA', 'SINDy'] },
  { model: 'galerkin-corrected', label: '2. PCA + Galerkin + 補正', cells: [STANDARD, 'PCA', '元の式の射影 + 補正'] },
  { model: 'corrected', label: '3. KAM + 補正', cells: [STANDARD, 'KAM', 'KAM + 補正'] },
  {
    model: 'network',
    label: '4. KAM + NN',
    cells: [`5 区画とも ${FOUR} を 1 本に`, 'KAM（戻し方も学ぶ）', 'KAM × NN'],
  },
];
