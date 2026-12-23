// model の画面（口 model）の形：モデル 1 本の組み立てと演算の回数と、その学習器 1 本の中身。
import type { Line, State, Window } from './common.ts';

/** model の画面の頼み方。model は宣言の名前（実験の models の一覧）、part は見る学習器（宣言の名前。省けばモデルの最初の学習器。null なら学習器の中身を返さない：費用だけを使うとき）、net は状態の数を数える細胞を持つ系列（省けば数えない）、
 * comps はゲートの空間に学習データの軌道を描く区画（省けば学習した最初の区画）、window はその時間の範囲（省けば全体）。 */
export type ModelRequest = { experiment: string; model: string; part?: string | null; net?: string; comps?: string[]; window?: Window };
/** model の画面の答え。model はモデルの run の組み立てと演算の回数、learner は見る学習器の中身（part が null か、その学習器の run をまだ回していなければ null）。 */
export type ModelReply = { model: ModelView; learner: Learner | null };
/** 区画 1 つの 1 刻みの演算の回数。pm は足し算と引き算。 */
export type OpCounts = Record<'exp' | 'div' | 'pm' | 'mul', number>;
/** 置き換えた区画の種類 1 つ（当たる群が同じ区画の組）の、区画 1 つあたりの数。comps は区画の名前（どの群も区画を限らないモデルでは null で、置き換えた区画はどれも同じ）、
 * reduced は減らした状態の数（当たる群ごとの、ゲートの数 − 潜在の本数の和。比べの表の reduced と同じ数え方）、ops は置き換えた後の演算の回数。 */
export type CompKind = { comps: string[] | null; reduced: number; ops: OpCounts };
/** 細胞 1 つが刻みをまたいで持ち越す状態の数（膜電位も数え、膜電位に効かない状態は数えない。GPU の実測が VRAM に置くものと同じ）。original は元のモデル、replaced は系列の置き換える区画を置き換えた後。 */
export type StateCounts = { original: number; replaced: number };
/** モデル 1 本（モデルの run）。cell・form は組み立て、parts は組んだ学習器の名前（群の順）、cost は 1 刻みの演算の回数（元の区画と、置き換えた区画の種類ごと）と、頼んだ系列の細胞の状態の数（頼まなければ null。まだ回していなければ null）。 */
export type ModelView = {
  model: string;
  run: { state: State; run: string };
  cell: string;
  form: string;
  parts: string[];
  cost: { original: OpCounts; kinds: CompKind[]; states: StateCounts | null } | null;
};

/** SINDy の右辺の 1 本（対象 target の時間微分）。項をレートの因子 rate（α_n(V) や (α_n + β_n)(V)。無ければ空）ごとにまとめ、
 * 因子ごとに残りの単項 monomial（1、z_{1}、V など）と係数 xi を項ライブラリの順に並べる。どれも sympy の LaTeX のまま。 */
export type SindyEquation = {
  target: string;
  groups: { rate: string; terms: { monomial: string; xi: number }[] }[];
};
/** 圧縮器に固有の中身（compressor/own.json）。PCA は寄与率（捨てた成分も）と保持した数と、保持した成分の寄与率の和 explained と、主成分の向き components（保持した成分 × 群のゲート）と平均 mean（群のゲートごと）、AE は隠れ層の幅、KAM は Kepler 1992 の式(10)の左辺（区画の型の静止状態で読む）。 */
export type CompressorOwn =
  | { kind: 'pca'; ratios: number[]; kept: number; explained: number; components: number[][]; mean: number[] }
  | { kind: 'ae'; hidden: number }
  | { kind: 'kam'; criterion: number };
/** 疎な係数の右辺（SINDy と補正）に共通の中身。項ライブラリ、ほかの設定、0 でない係数の数と全係数の数、対象ごとの式。 */
export type SparseRhs = {
  library: string[];
  settings: string[];
  nnz: number;
  size: number;
  equations: SindyEquation[];
};
/** 土台に補正を足す右辺の、土台の選び方。どの欄も既定なら無い。projection は射影を膜電位への効きで重み付けたもの（無ければ PCA の向き）、base は土台の項で kam なら KAM の右辺（無ければ Galerkin の項）、anchor は補正に (ψ − V) を掛けたもの。 */
export type ClosureBase = { projection?: 'current'; base?: 'kam'; anchor?: true };
/** KAM に小さなネットワークを足す右辺：層の幅、ゲートの戻し方も学ぶか（regate）、重みの数（区画の 2 組の和）、学習の前後の損失と、学習の途中の損失（段ごとに窓の長さが変わるので、段の境で値が飛ぶ）。 */
export type NetworkRhs = {
  kind: 'network';
  width: number;
  regate: boolean;
  weights: number;
  losses: Record<'before' | 'after', number | null>;
  history: [number, number][];
};
/** 右辺に固有の中身（rhs/own.json）。closure（土台 + 補正）は SINDy と同じ形で補正の係数を持ち、losses に補正を学習する前（土台だけ）と後の全部の窓の損失、history に学習の途中の損失（学習の前に決めた同じ窓で何回かごとに測ったもの。[回数, 損失] の並びで、0 回目は学習の前）。galerkin は補正を持たない土台だけのもの。UDE は層の形と学習の損失。 */
export type RhsOwn =
  | ({ kind: 'sindy' } & SparseRhs)
  | ({ kind: 'closure'; losses: Record<'before' | 'after', number | null>; history: [number, number][] } & SparseRhs & ClosureBase)
  | ({ kind: 'galerkin' } & ClosureBase)
  | { kind: 'ude'; layers: number[][]; losses: Record<string, number | null> }
  | NetworkRhs
  | { kind: 'kam' };
/** 学習器の右辺を関数として見るもの（rhs/field.json）。V は膜電位の格子 [mV]、latents は潜在ごとに、z の格子と、学習器の右辺 learned と元のモデルの潜在の速さ original の
 * (V, z) の格子（z の行 × V の列、有限でなければ null。元のモデルは群のゲートを decoder の曲線の上に置き、元のゲートの式で動かしたもの）。潜在が 2 本以上ならほかの潜在を学習データの平均に置いた断面。
 * gates は群のゲートごとに、膜電位を V に固定したときの元のゲートとの比べ（GateField）。仕方によらず元のゲートの言葉で読めるように、潜在が 1 本の学習器だけが持つ（2 本以上は null）。 */
export type RhsField = {
  V: number[];
  latents: { latent: string; z: number[]; learned: (number | null)[][]; original: (number | null)[][] }[];
  gates: GateField[] | null;
};
/** KAM + 補正（土台が KAM の closure）の補正の項だけを、(V, ψ) の格子で読んだもの。格子は右辺の格子（RhsField）と同じで、values は ψ の行 × V の列（読めない項を含めば null）。
 * anchor なら補正に (ψ − V) を掛けた値で、ψ = V の対角線の上で 0 になる。 */
export type CorrectionField = { V: number[]; z: number[]; values: (number | null)[][]; anchor: boolean };
/** 群のゲート 1 本の、膜電位を V に固定したときの比べ。steady は元のゲートの定常値 x̄(V) と、学習器の z が落ち着く先 z∞(V)（右辺が正から負へ 0 を横切る所）を
 * decoder でゲートに戻した値、tau は元のゲートの時定数 τ(V) = 1/(α + β) と、学習器の z がそこへ戻る時定数 −1/(∂f/∂z)（潜在が 1 本なので、戻したどのゲートもこの速さで戻る）[ms]。 */
export type GateField = { gate: string; steady: Line[]; tau: Line[] };
/** 群のゲートの空間（座標は gates の順）。圧縮器がゲートの動きをどの軸へ潰すかを見る。
 * axes は潜在の軸ごとの圧縮の軸：decode の曲線（ほかの軸は学習データの平均）をゲートの空間の点の並びにしたもの（z はその点の潜在の値、z の増える順）。
 * data は学習データの軌道を描いた区画ごとに、時間の範囲で間引いた点。
 * levels は encoder の等高線の格子で、群のゲート 2 本（位置 x < y、gates の順）ずつ、格子 xs × ys の上の潜在ごとの値（ys の行 × xs の列、有限でなければ null）。
 * encoder が非線形な AE だけが持ち、PCA は空（等高線は軸に垂直な直線になる）。 */
export type GateSpace = {
  axes: { latent: string; points: number[][]; z: number[] }[];
  data: { label: string; points: number[][] }[];
  levels: {
    x: number;
    y: number;
    xs: number[];
    ys: number[];
    latents: { latent: string; values: (number | null)[][] }[];
  }[];
};
/** 学習器 1 本。欄は学習器の run の置き場に 1 つずつ対応する：組み立て（spec.json）の label・setup・latents・gates、ゲートの空間（compressor/decode.json と学習データ）、
 * 圧縮器に固有の中身（compressor/own.json）、右辺に固有の中身（rhs/own.json）、右辺の格子（rhs/field.json）。学習データの上の作り直しと z は、学習の系列 train の入力のページが見せる。
 * label は群の名前（h+n）、setup は組み立ての表、gates は群のゲート、train は学習した入力（学習の系列の名前。学習しない KAM は null）、gateOrder は区画の型の状態の並び（ゲートの色をほかのページと揃えるのに使う）、space は群のゲートの空間の軌道と圧縮の軸、field は右辺を関数として見るもの（膜電位も同定する形は null）。
 * correction は KAM + 補正の補正の項だけを (V, ψ) の格子で読んだもの（KAM + 補正でなければ null）。
 * trail はゲートの空間に描いた学習データの軌道の、学習した区画 comps と描いた区画 shown、学習データの長さ duration [ms] と描いた時間の範囲 window（学習データを持たない KAM は null で、space.data も空）。
 * training は学習データの中身（学習しない KAM は null）、dataset はそのうち学習に使った列の時系列、io は圧縮器と右辺が学習で何を受けて何を返すか。 */
export type Learner = {
  run: string;
  label: string;
  setup: { label: string; value: string }[];
  latents: string[];
  gates: string[];
  train: string | null;
  gateOrder: string[];
  space: GateSpace;
  compressor: CompressorOwn;
  rhs: RhsOwn;
  field: RhsField | null;
  correction: CorrectionField | null;
  trail: { comps: string[]; shown: string[]; duration: number; window: Window } | null;
  training: Training | null;
  dataset: TrainingSet | null;
  io: LearnerIo;
};

/** 学習に実際に使った列の時系列。描く区画（trail.shown）と時間の範囲（trail.window）の、内部電流 I_internal（注入した区画では注入電流も含む）・膜電位 V・群のゲート。学習データを持たない KAM は null。
 * 圧縮器も学習した学習器（KAM でないもの）は、圧縮の後の rebuilt（z から decoder で戻した群のゲート）と、latent（ゲートを encoder で写した潜在 z）と slope（z を pysindy の既定の差分で微分した dz/dt。SINDy の右辺はこれを当てる）も持つ（KAM は空）。 */
export type TrainingSet = {
  current: Line[];
  voltage: Line[];
  gates: Line[];
  rebuilt: Line[];
  latent: Line[];
  slope: Line[];
};

/** 学習データ。学習の入力の元のモデルの run（inputs/<鍵>/original）で、元のモデル target を電流 current（値 params、刺激する区画 stim）で
 * 長さ duration [ms]・刻み dt [ms] だけ回したもの。comps は学習に使った区画（run の書き出しから）、chosen は学習を 1 区画へ絞ったか（false は型が同じ全区画）。 */
export type Training = {
  run: string;
  target: string;
  current: string;
  params: string[];
  stim: string;
  dt: number;
  duration: number;
  comps: string[];
  chosen: boolean;
};

/** 学習器の入出力の列の名前。圧縮器は群のゲート from を潜在 to へ写す。右辺は状態 state と外から与える given を受け、target（状態の時間微分）を当てる。 */
export type LearnerIo = {
  compressor: { from: string[]; to: string[] };
  rhs: { state: string[]; given: string[]; target: string[] };
};
