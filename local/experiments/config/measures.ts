// 数え方と物差し。発火をどう数え、どこから一致・バーストとみなすか。値を持つのはここだけで、API・Python・図・修論は宣言の写し（../resolved/plans.json）から受け取る。
// run（波形）は変わらないので、変えても回し直しは要らない。write して up すれば全部の画面に効く。
import type { Measures } from '../../../shared/spec.ts';

export const MEASURES: Measures = {
  // 0 mV だと、形は発火のままで山だけが数 mV 低いものを数え落とす（2026-12-28 に 0 から下げた）
  spikeLine: -10,
  // Kistler et al. 1997 と同じ
  coincidenceWindow: 2,
  burstGap: 20,
  // 発火 1 回がこの電位を越えている時間は 1〜2 ms なので、stuckTime を越えて続けば発火でなく張り付き
  stuckLine: -40,
  stuckTime: 5,
  gammaLine: 0.9,
};
