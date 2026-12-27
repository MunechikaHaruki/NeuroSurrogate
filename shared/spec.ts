// 行きの JSON（resolved/ の spec.json と、宣言の写し plans.json）の形。手元（../local/）が組んで送り、計算する機械（../remote/）が読む。帰りの形は隣の api.ts。
// node や bun に依存しない（ブラウザで動く画面も import する）。

/** 1 回のシミュレーションの仕様（Python の SimSpec）。 */
export type SimSpec = {
  target: string;
  current_type: string;
  dt: number;
  current_params: Record<string, number>;
  /** 注入ノード名。省略は soma。 */
  stim?: string;
  /** 適用先から抜き出す区画（並びは適用先のまま。抜いた区画との結合は切る）。省略は全部。 */
  comps?: string[];
};

/** 項ライブラリの 1 項。type は Python の項カタログの名前、gates はレート項をそのゲートのものに絞る（例 'hn'。省けば群の状態のもの）。 */
export type LibrarySpec = { type: string; gates?: string };

/** 学習器 1 つ：まとめるゲートと、圧縮器と右辺。gates は区画の状態の名前（Python の cells の states）。params は圧縮器と右辺の学習の引数へそのまま渡る。 */
export type Learner = {
  gates: string[];
  /** kam は学習しない KAM 縮約（rhs も kam、d は 1）。 */
  compressor: 'pca' | 'kam';
  /** 潜在次元。 */
  d: number;
  rhs: 'sindy' | 'kam' | 'closure' | 'network';
  compressor_params: Record<string, unknown>;
  /** sindy と closure は library_specs と、ほかの設定。 */
  rhs_params: { library_specs?: LibrarySpec[]; [key: string]: unknown };
};
/** モデルの 1 組：学習器と、それを当てる区画。学習する学習器は、当てる区画の軌道で学ぶ。 */
export type Group = Learner & { comps: string[] };

/**
 * 学習の設定（Python の surrogate/config.py の Config）。群に入らなかった状態は元の式のまま解く（hybrid）。
 * form が sindy なら膜電位も含めて丸ごと同定し、群は全状態の 1 つだけ。
 */
export type SurrogateConfig = {
  cell: string;
  form: 'hybrid' | 'sindy';
  /** 学習データを取るシミュレーション。学習しない KAM だけのモデルは持たない（null）。 */
  data: SimSpec | null;
  groups: Group[];
};

/** モデルが入力 spec の細胞で置き換える区画：群を当てる区画のうち、その細胞にあるもの。 */
export function replacedIn({ groups }: Pick<SurrogateConfig, 'groups'>, spec: Pick<SimSpec, 'comps'>): string[] {
  const own = [...new Set(groups.flatMap(g => g.comps))];
  return own.filter(c => spec.comps?.includes(c) ?? true);
}

/**
 * spec の形式の版。spec の種類ごとに持ち、neurosurrogate/run.py の _FORMATS と揃える（remote/run/places.test.ts が確かめる）。
 * spec に入るので、変えるとその種類の鍵が変わり、その run と、ハッシュでそれを指す後ろの run（学習器なら、モデル・置き換えたモデル・GPU の実測）だけが回し直される。
 */
export const FORMATS = { part: 31, model: 15, sim: 17, bench: 14 } as const;

/** 回す backend。同じ spec でも計算の順序が変わって結果がずれるので、spec に入れて run を分ける。 */
export type Device = 'cpu' | 'gpu';

/** 入力：電流 1 本。掃引は宣言の側が点ごとの入力に開いてから送る（pointsOf）。同じ入力の結果は一つのディレクトリにまとまる。 */
export type Input = { spec: SimSpec };
/** 置き換えたモデル：どのモデル（runs/models/ のハッシュ）で、どの区画を置き換えるか。 */
export type Model = { surrogate: string; replace_targets: string[] };

/**
 * run.py に渡す spec.json。学習の入力の元のモデル → 学習器 → モデル → シミュレーションの順に、後ろの spec が前の run を鍵で指す。
 * 学習器（群 1 つを潜在へまとめる圧縮器と右辺。KAM も学習しない学習器）は runs/parts/ に、学習器の並びを組んだモデルは runs/models/ に、
 * 入力 × モデルは runs/inputs/<入力の鍵>/ に、GPU の実測は runs/bench/ に置く。sim と bench の model が null なら元のモデル。
 * 学習データは置き場を持たず、学習の入力（学習用の電流の単発の入力）の元のモデル runs/inputs/<入力の鍵>/original/ がそれにあたる。
 */
export type Spec =
  | {
      format: number;
      device: Device;
      kind: 'part';
      cell: string;
      form: SurrogateConfig['form'];
      group: Learner;
      /** 学習の入力の鍵（runs/inputs/<鍵>/original/ が学習データ）と、学習に使う区画。学習しない KAM は持たない。 */
      input?: string;
      train_comps?: string[];
    }
  | {
      format: number;
      device: Device;
      kind: 'model';
      cell: string;
      form: SurrogateConfig['form'];
      /** 学習器（runs/parts/）のハッシュの並び（群の順）。 */
      parts: string[];
      /** 学習器ごとに当てる区画。 */
      comps: string[][];
    }
  | { format: number; device: Device; kind: 'sim'; input: Input; model: Model | null }
  | {
      format: number;
      device: Device;
      kind: 'bench';
      /** 細胞に順に割り当てる入力（系列の掃引の点）。 */
      inputs: Input[];
      model: Model | null;
      cells: number[];
      /** Nsight Compute で 1 刻みのカーネルを測るか。 */
      ncu: boolean;
    };

/** 掃引：振る電流パラメータ 1 つと、その値の並び。 */
export type Sweep = { param: string; values: number[] };
/** 宣言の系列 1 つ。電流（掃引する前）と掃引（無ければ単発）。 */
export type PlanSeries = Input & { sweep: Sweep | null };

/** 単発の系列の点の名前。 */
export const SINGLE = 'single';

/** 系列の点の名前と、その点の入力。掃引すれば値ごとに `<パラメータ>=<値>`（current_params のその欄に値を入れる）、単発なら single の 1 点。
 * resolved/ の葉のファイルの名前（sim/<系列>/<original かモデル>/<点>.json）で、手元と計算する機械がここだけで組む。 */
export function pointsOf(series: PlanSeries): { name: string; input: Input }[] {
  const { spec, sweep } = series;
  if (sweep === null) return [{ name: SINGLE, input: { spec } }];
  return sweep.values.map(value => ({
    name: `${sweep.param}=${value}`,
    input: { spec: { ...spec, current_params: { ...spec.current_params, [sweep.param]: value } } },
  }));
}
/** 宣言のモデル 1 つ。 */
export type PlanModel = { name: string; config: SurrogateConfig };
/** 宣言の GPU の実測 1 つ。model が null なら元のモデル。 */
export type PlanBench = { name: string; model: string | null; series: string; cells: number[]; ncu: boolean };
/** 宣言の実験 1 つ。モデルと系列の名前は実験の中で一意。series の先頭は学習の系列（学習の入力。元のモデルだけを回す）。 */
export type PlanEntry = {
  id: string;
  models: PlanModel[];
  series: Record<string, PlanSeries>;
  pairs: { model: string; series: string }[];
  benches: PlanBench[];
};
/** 数え方と物差し。電位は mV、時間は ms。値は宣言（local/experiments/config/measures.ts）だけが持つ。 */
export type Measures = {
  /** 発火とみなす電位。上向きに越えたら発火 1 回。 */
  spikeLine: number;
  /** Γ で発火が一致したとみなす許容幅 Δ（±）。 */
  coincidenceWindow: number;
  /** 同じバーストとみなす発火の間隔の上限。 */
  burstGap: number;
  /** 張り付きとみなす電位と、続く長さ。 */
  stuckLine: number;
  stuckTime: number;
  /** Γ で「発火の時刻まで合う」とみなして表で目立たせる線（見せ方の線で、比べ方の物差しではない）。 */
  gammaLine: number;
};
/**
 * 宣言の写し（resolved/plans.json）。手元が宣言から書き、計算する機械が実験の画面の答え（設定、目次、並びの順）を組むのに読む。run の同一性には入らない。
 * measures は数え方、experiments は宣言の順。
 */
export type Plans = {
  measures: Measures;
  experiments: PlanEntry[];
};
