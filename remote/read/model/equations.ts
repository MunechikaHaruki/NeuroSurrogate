// 右辺の項の読み方：係数の付いた項（sympy の LaTeX）を、レートの因子ごとの式にまとめ、レートと z と V の値から計算できる形に読む。
import type { SindyEquation } from '../../../shared/api/model.ts';
import type { Coefficients } from '../../run/files.ts';

/** sympy の LaTeX のレート関数 1 つ（α_{n traub}(V)）。 */
const RATE_CALL = String.raw`\\(?:alpha|beta)_\{[^}]*\}\{\\left\(V \\right\)\}`;

/** 項の中のレートの因子。レートの和の括弧（(α_n + β_n)(V)）か、レート関数 1 つ。 */
const RATE = new RegExp(String.raw`\\left\(${RATE_CALL}(?: \+ ${RATE_CALL})+\\right\)|${RATE_CALL}`);

/** 項の LaTeX を、レートの因子（無ければ空）と残りの単項（無ければ 1）に分ける。 */
export function factorOf(feature: string): { rate: string; monomial: string } {
  const rate = feature.match(RATE)?.[0] ?? '';
  const monomial = feature.replace(rate, '').replace(/\s+/g, ' ').trim();
  return { rate, monomial: monomial || '1' };
}

/** 疎な係数の右辺を、対象ごとに、レートの因子ごとの項の並びにする。因子は項ライブラリに現れる順で、因子の無い項は最後。 */
export function equationsOf({ targets, features, xi }: Coefficients): SindyEquation[] {
  const factors = features.map(factorOf);
  const rates = [...new Set(factors.map(f => f.rate))].sort((a, b) => Number(a === '') - Number(b === ''));
  return targets.map((target, t) => ({
    target,
    groups: rates.map(rate => ({
      rate,
      terms: factors.flatMap((f, i) => (f.rate === rate ? [{ monomial: f.monomial, xi: xi[t][i] }] : [])),
    })),
  }));
}

/** 項の単項（1、z_{1}、V を空白でつないだもの）を、z と V での値にする関数。ほかの因子を含めば null。 */
export function monomialOf(monomial: string): ((z: number, v: number) => number) | null {
  const known: Record<string, (z: number, v: number) => number> = { 'z_{1}': z => z, V: (_, v) => v };
  const parts = monomial === '1' ? [] : monomial.split(/\s+/);
  if (parts.some(p => !(p in known))) return null;
  return (z, v) => parts.reduce((acc, p) => acc * known[p](z, v), 1);
}

/** レートの因子（α_{g traub}(V) か、その和）のゲートと向き。因子が無ければ空で、読めなければ null。 */
export function ratesOf(rate: string): { kind: 'alpha' | 'beta'; gate: string }[] | null {
  if (rate === '') return [];
  const found = [...rate.matchAll(/\\(alpha|beta)_\{(\w+) traub\}/g)];
  return found.length > 0 ? found.map(m => ({ kind: m[1] as 'alpha' | 'beta', gate: m[2] })) : null;
}
