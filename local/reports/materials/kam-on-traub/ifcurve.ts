// スライド kam-on-traub（../kam-on-traub.svx）の i-f カーブの図（ifcurve.svelte）の値。Traub の単一区画に一定の電流を入れ続け、
// 落ち着いた後の発火の頻度を、元の 11 状態系と KAM の群分けごとの縮約系で数える。右辺は隣の traub.ts。DOM に触らない。
// 図は計算せず、隣の ifcurve.json を描くだけ。値はこのファイルを直に走らせて作り直す（bun local/reports/materials/kam-on-traub/ifcurve.ts）。
// JSON が今の計算と合うことは隣の ifcurve.test.ts が確かめる。
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Solver } from 'odex';
import { fullDerivative, initial, reducedDerivative, type Grouping } from './traub.ts';

/** 入力の前に無入力で落ち着かせる時間（ms）。 */
const WARMUP = 200;
/** 一定の電流を入れる長さ（ms）。 */
const LENGTH = 1000;
/** 発火を数え始める時刻（ms）。入れ始めの過渡を除く。 */
const COUNT_FROM = 200;
/** 膜電位を読む間隔（ms）。 */
const STEP = 0.1;
/** 入れる電流（µA/cm²）。 */
export const CURRENTS = Array.from({ length: 16 }, (_, i) => i);
/** 重ねる線。φ は置かず（m は元の式のまま）、ψ の群だけを変える。grouping が無いのは元のモデル。 */
export const LINES: { label: string; grouping?: Grouping }[] = [
  { label: '元のモデル' },
  { label: 'ψ{h,n}', grouping: { phi: [], psi: [['h', 'n']] } },
  { label: 'ψ{h,n,c}', grouping: { phi: [], psi: [['h', 'n', 'c']] } },
  { label: 'ψ{h,a,c}', grouping: { phi: [], psi: [['h', 'a', 'c']] } },
  {
    label: 'ψ{h,n}、ψ{a,c}',
    grouping: {
      phi: [],
      psi: [
        ['h', 'n'],
        ['a', 'c'],
      ],
    },
  },
];

/** 図が描く値。condition は条件の一文、lines は LINES と同じ順の線ごとの (電流, 頻度) の点。 */
export type IfCurves = { condition: string; lines: { label: string; points: { x: number; y: number }[] }[] };

/** 一定の電流 current（µA/cm²）を入れたときの、COUNT_FROM から LENGTH までの発火の頻度（Hz）。群分けがなければ元のモデル。発火は 0 mV の上向き通過。 */
export function firingRate(current: number, grouping?: Grouping): number {
  const derivative =
    grouping === undefined ? fullDerivative : (y: number[], c: number) => reducedDerivative(grouping, y, c);
  const size = initial(grouping).length;
  const options = { relativeTolerance: 1e-6, absoluteTolerance: 1e-7, maxStepSize: STEP, maxSteps: 1_000_000 };
  // 待機と入力の境界をまたいで補間しないよう、積分器を二つに分ける。
  const settled = new Solver((_t, y) => derivative(y, 0), size, options).integrate(-WARMUP, initial(grouping))(0);
  const evaluate = new Solver((_t, y) => derivative(y, current), size, options).integrate(0, settled);
  let previous = settled[0]!;
  let count = 0;
  for (let i = 1; i <= Math.round(LENGTH / STEP); i++) {
    const time = i * STEP;
    const v = evaluate(time)[0]!;
    if (!Number.isFinite(v)) throw new Error(`非有限の膜電位: I=${current} µA/cm², t=${time} ms`);
    if (previous < 0 && v >= 0 && time >= COUNT_FROM) count++;
    previous = v;
  }
  return (count / (LENGTH - COUNT_FROM)) * 1000;
}

/** 全部の線と電流で頻度を数える。 */
export function ifCurves(): IfCurves {
  return {
    condition: `${LENGTH} ms 入れ続け、${COUNT_FROM} ms 以降の発火を数えた`,
    lines: LINES.map(line => ({
      label: line.label,
      points: CURRENTS.map(x => ({ x, y: firingRate(x, line.grouping) })),
    })),
  };
}

if (import.meta.main)
  writeFileSync(join(import.meta.dirname, 'ifcurve.json'), `${JSON.stringify(ifCurves(), null, 1)}\n`);
