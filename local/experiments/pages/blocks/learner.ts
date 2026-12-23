// 時定数の図（./speeds.svelte）と、学習の仕方を比べるページが、モデルの学習器 1 本を群の名前で読む（口 model）。
import type { ExperimentView } from '../../../../shared/api/experiments.ts';
import type { Learner } from '../../../../shared/api/model.ts';
import { ask } from '../../../lib/app/api.ts';

/** モデル model の、群 group（h+n+c のような、まとめるゲートの並び）の学習器。まだ学習していなければ null。 */
export async function learner(view: ExperimentView, model: string, group: string): Promise<Learner | null> {
  const parts = view.models.find(m => m.name === model)?.parts ?? [];
  const part = parts.find(p => p.endsWith(`.${group}`));
  if (!part) throw new Error(`${model} に群 ${group} が無い`);
  const reply = await ask('model', { experiment: view.id, model, part });
  return reply.learner;
}
