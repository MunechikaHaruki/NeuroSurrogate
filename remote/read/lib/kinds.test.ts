import { expect, test } from 'bun:test';
import type { Group, PlanModel } from '../../../shared/spec.ts';
import { kindsOf, reducedOf } from './kinds.ts';

/** 群だけを持つモデル。 */
function model(groups: Pick<Group, 'gates' | 'd' | 'comps'>[]): PlanModel {
  const full = groups.map(
    g => ({ ...g, compressor: 'kam', rhs: 'kam', compressor_params: {}, rhs_params: {} }) as Group,
  );
  return {
    name: 'm',
    method: 'kam',
    grouping: 'g',
    config: { cell: 'Traub', form: 'hybrid', data: null, groups: full, train_comps: null },
  } as PlanModel;
}

test('群が当てる区画を限らなければ種類は 1 つで、群ごとの減らした数を全部足す', () => {
  const two = [
    { gates: ['H', 'N'], d: 1 },
    { gates: ['A', 'C', 'B'], d: 1 },
  ];
  expect(kindsOf(model(two))).toEqual([{ comps: null, reduced: 3 }]);
  expect(reducedOf(model(two))).toBe(3);
});

test('区画ごとに群が違うモデルは、当たる群が同じ区画を 1 つの種類にまとめ、別の種類の群どうしは足さない', () => {
  const cells = model([
    { gates: ['H', 'N'], d: 1, comps: ['c05', 'c07', 'soma'] },
    { gates: ['A', 'C', 'B'], d: 1, comps: ['soma'] },
    { gates: ['R', 'C'], d: 1, comps: ['c01'] },
  ]);
  expect(kindsOf(cells)).toEqual([
    { comps: ['c05', 'c07'], reduced: 1 },
    { comps: ['soma'], reduced: 3 },
    { comps: ['c01'], reduced: 1 },
  ]);
  expect(reducedOf(cells)).toBe(3);
});
