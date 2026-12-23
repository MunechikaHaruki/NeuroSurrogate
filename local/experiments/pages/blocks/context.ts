// 開いている実験を、ページ（../<実験の id>.svelte）が置く部品へ渡す。ページは実験の状態を受け渡さず、部品に行と列と文だけを書く。
import { getContext, setContext } from 'svelte';
import type { ExperimentView, Experiments } from '../../../../shared/api/experiments.ts';

/** 開いている実験（組の状態は読み直すたびに入れ替わる）、run の数（増えたら読み直す）、比べ方の物差し。 */
export type Opened = { readonly view: ExperimentView; readonly version: number; readonly measures: Experiments['measures'] };

const KEY = 'experiment';

/** 開いている実験を渡す（../experiments.svelte が呼ぶ）。読むたびに今の値を返す形で渡す。 */
export function provide(opened: Opened): void {
  setContext(KEY, opened);
}

/** 開いている実験を受け取る。 */
export function experiment(): Opened {
  return getContext<Opened>(KEY);
}
