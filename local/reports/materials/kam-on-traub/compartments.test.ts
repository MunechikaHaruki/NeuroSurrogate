import { expect, test } from 'bun:test';
import { bestGroups, compartmentTypes, gatesOf, groupValue, maxReduction } from './compartments.ts';
import { equilibria, groupCriteria } from './traub.ts';

test('soma の式(10)は単一区画の判定（traub.ts）と同じ値になる', () => {
  for (const group of [
    ['h', 'n'],
    ['n', 'a'],
    ['h', 'n', 'a'],
  ] as const) {
    const expected = Math.max(...groupCriteria([...group], equilibria(0)[0]).consistency);
    expect(groupValue(8, [...group])).toBeCloseTo(expected, 10);
  }
});

test('効きの符号がそろわない組は候補にならない', () => {
  expect(groupValue(8, ['n', 'b'])).toBe(Infinity);
});

test('区画の種類は、ゲートを持つ 17 区画を重ならずに覆う', () => {
  const all = compartmentTypes.flatMap(t => t.indices).sort((a, b) => a - b);
  expect(all).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
});

test('q は候補に入らず、s, r は入る', () => {
  expect(gatesOf(8)).toEqual(['h', 'n', 'a', 'b', 's', 'r', 'c']);
  expect(gatesOf(1)).toEqual(['s', 'r', 'c']);
});

test('符号のそろう組で減らせる数の最大は、soma が 4、Na・DR の区画が 2、Ca だけの区画が 0', () => {
  expect(maxReduction([8])).toBe(4);
  expect(maxReduction([5, 7, 9, 11])).toBe(2);
  expect(maxReduction([1, 2, 3, 4, 6, 10, 12, 13, 14, 15, 16, 17])).toBe(0);
  expect(bestGroups([8], 1)?.blocks).toEqual([['h', 'n']]);
});

test('静止電位では r̄ が 1 に張り付くので、r はどの組にも入らない', () => {
  expect(groupValue(8, ['h', 'r'])).toBe(Infinity);
});
