// 置き換えた区画の種類：当たる群が同じ区画の組。モデルがまとめて減らした状態の数は、比べの表（compare）でも演算の回数の表（model）でも、この種類ごとの区画 1 つあたりの数で数える。
import type { PlanModel } from '../../../shared/spec.ts';

/** 区画の種類 1 つ。comps は区画の名前（どの群も区画を限らないモデルでは null で、置き換えた区画はどれも同じ）、
 * reduced は区画 1 つで減らした状態の数（当たる群ごとの、ゲートの数 − 潜在の本数の和）。 */
export type Kind = { comps: string[] | null; reduced: number };

/** モデルの区画の種類（群の宣言に出てくる順）。 */
export function kindsOf({ config: { groups } }: PlanModel): Kind[] {
  const reducedBy = (some: typeof groups) => some.reduce((sum, g) => sum + g.gates.length - g.d, 0);
  if (!groups.some(g => g.comps)) return [{ comps: null, reduced: reducedBy(groups) }];
  const applied = (comp: string) => groups.filter(g => g.comps?.includes(comp) ?? true);
  const comps = [...new Set(groups.flatMap(g => g.comps ?? []))];
  const kinds = Map.groupBy(comps, comp =>
    applied(comp)
      .map(g => groups.indexOf(g))
      .join(),
  );
  return [...kinds.values()].map(same => ({ comps: same, reduced: reducedBy(applied(same[0])) }));
}

/** モデルが減らした状態の数。種類が 2 つ以上なら、一番多く減らした種類の数。 */
export function reducedOf(model: PlanModel): number {
  return Math.max(...kindsOf(model).map(k => k.reduced));
}
