// Γ の表（口 compare）の形：実験の全部の系列の、掃引の点 × モデルの Γ の表。実験のページの先頭に置く。

/** 頼み方。comp は比べる区画（省けば soma）。 */
export type CompareRequest = { experiment: string; comp?: string };
/** 行になるモデル（どれかの系列を全部の点で回し終えたもの）。reduced は置き換えた区画 1 つで減らした状態の数（当たる群ごとの、ゲートの数 − 潜在の本数の和。区画ごとに群が違うモデルは、一番多く減らした種類の区画の数。種類ごとの数は model の口の cost）。 */
export type CompareModel = { model: string; reduced: number };
/** マス 1 つ。gamma は Γ（どちらも発火しないか、元のモデルか置き換えたモデルが発散した点では null）、diverged は置き換えたモデルが発散したか、
 * loss は窓の損失（20 ms ごとに元のモデルの状態から走らせ直した、置き換えた全部の区画の膜電位の二乗誤差 ÷ 分散。発火の時刻のずれが積もらないので、式の良し悪しだけを見る。膜電位の式も学ぶ形は測らず、発散した窓があれば null）。 */
export type CompareCell = { gamma: number | null; diverged: boolean; loss: number | null };
/** 系列 1 つ。comp は比べた区画（頼まれた区画を持たなければ null で、cells は空）、param・unit・values・points は掃引の見出し（InputView と同じ）、
 * cells はモデルの名前 → 掃引の点ごとのマス（この系列を回し終えていないモデルは無い）。 */
export type CompareSeries = {
  input: string;
  comp: string | null;
  param: string | null;
  unit: string;
  values: number[];
  points: string[];
  cells: Record<string, CompareCell[]>;
};
/** 比べの答え。comps は選べる区画（全部の系列の区画を重ねずに並べたもの）。models と series は宣言の順で、元のモデルをまだ回していない系列は無い。 */
export type CompareReply = { comps: string[]; models: CompareModel[]; series: CompareSeries[] };
