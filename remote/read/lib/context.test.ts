import { expect, test } from 'bun:test';
import type { Group, PlanModel } from '../../../shared/spec.ts';
import { reducedOf } from './context.ts';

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

test('群が当てる区画を持たなければ、群ごとの減らした数を全部足す', () => {
  expect(reducedOf(model([{ gates: ['H', 'N'], d: 1 }]))).toBe(1);
  expect(
    reducedOf(
      model([
        { gates: ['H', 'N'], d: 1 },
        { gates: ['A', 'C'], d: 1 },
      ]),
    ),
  ).toBe(2);
});

test('区画ごとに群が違うモデルは、別の区画の群どうしを足さず、一番多く減らした区画の数にする', () => {
  const cells = model([
    { gates: ['H', 'N', 'C'], d: 1, comps: ['c05', 'c07', 'c09', 'c11'] },
    { gates: ['H', 'N', 'A', 'C'], d: 1, comps: ['soma'] },
  ]);
  expect(reducedOf(cells)).toBe(3);
});
