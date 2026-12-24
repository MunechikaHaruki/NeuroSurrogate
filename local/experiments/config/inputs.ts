// 入力の組み立て。電流 1 つの関数と、それを 19 区画のどこに入れるか。電流の強さは注入する区画の膜の面積あたり [μA/cm²]、時間は ms。
import type { PlanSeries, SimSpec } from '../../../shared/spec.ts';

/** 電流 1 つ。sweep はパラメータ 1 つの値を振る。 */
type Current = Pick<SimSpec, 'current_type' | 'dt' | 'current_params'> & Pick<PlanSeries, 'sweep'>;

/** 刻み 0.01 ms で 2 s、前後 10 ms は無刺激。params で上書きする。 */
const current = (current_type: string, params: Record<string, number>): Current => ({
  current_type,
  dt: 0.01,
  current_params: { duration: 2000, silence_duration: 10, ...params },
  sweep: null,
});

/** 値の並びが 2 つ以上なら掃引、1 つなら単発。 */
const swept = ({ sweep: _, ...base }: Current, param: string, values: number[]): Current =>
  values.length === 1
    ? { ...base, current_params: { ...base.current_params, [param]: values[0]! }, sweep: null }
    : { ...base, sweep: { param, values } };

/** Kistler 1997 のランダム電流。seeds は乱数の種。 */
export const kistler = (mean: number, sigma: number, seeds = [0]) => swept(current('random&kistler', { mean, sigma }), 'seed', seeds);
/** 一定の電流。 */
export const steady = (values: number[], duration = 2000) => swept(current('lin&steady', { duration }), 'value', values);
/** Kepler 1992 の図 8 の準周期の電流。 */
export const quasi = (mean: number, amplitude: number) => current('periodic&quasi', { mean, amplitude, period: 80 });
/** ポアソン過程で届くシナプス電流。 */
export const synapse = () => current('random&poisson_synapse', { rate: 60, amplitude: 40, tau_rise: 0.5, tau_decay: 5, seed: 0 });
/** 周波数を 1 Hz から 60 Hz へ上げる正弦波。 */
export const chirp = () => current('periodic&chirp', { amplitude: 15, baseline: 15, f_start: 1, f_stop: 60 });
/** 矩形の列。 */
export const pulse = () => current('periodic&pulse', { amplitude: 35, baseline: 0, frequency: 12 });

/** 19 区画の区画 stim に入れる。 */
export const into = (stim: 'soma' | 'c14', { sweep, ...rest }: Current): PlanSeries => ({ spec: { target: 'traub19', stim, ...rest }, sweep });
/** 19 区画から抜き出した soma だけに入れる。 */
export const alone = ({ sweep, ...rest }: Current): PlanSeries => ({ spec: { target: 'traub19', comps: ['soma'], stim: 'soma', ...rest }, sweep });

/** 学習の入力。19 区画の soma に、強さと変わり方をいろいろに変えた電流を duration ms 入れる。 */
const teacher = (current_type: string, current_params: SimSpec['current_params'], stim: 'soma' | 'c14' = 'soma'): SimSpec => ({ target: 'traub19', stim, current_type, dt: 0.01, current_params });
export const trainFor = (duration: number) => teacher('train', { duration });
/** 標準の学習の入力。 */
export const TRAIN = trainFor(9000);
/** 続く長さと強さを混ぜた 25 s。 */
export const MIXED = teacher('train&mixed', { duration: 25000, seed: 0, silence_duration: 80 });
/** 同じ形の電流を、2 倍の強さで樹状突起 c14 に入れる。 */
export const MIXED_DENDRITE = teacher('train&mixed', { duration: 25000, seed: 0, silence_duration: 80, scale: 2 }, 'c14');
