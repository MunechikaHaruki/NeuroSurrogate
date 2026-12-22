import { expect, test } from 'bun:test';
import { finiteDifference, strided } from './training.ts';

test('the gate-space trail keeps every step-th point within the range, up to the limit, and drops non-finite points', () => {
  const h = new Float64Array([0, 0.1, 0.2, 0.3, NaN, 0.5]);
  const n = new Float64Array([1, 0.9, 0.8, 0.7, 0.6, 0.5]);
  expect(strided([h, n], { t0: 0, dt: 1, start: 1, end: 5 }, 3)).toEqual([
    [0.1, 0.9],
    [0.3, 0.7],
    [0.5, 0.5],
  ]);
  expect(strided([h, n], { t0: 0, dt: 1, start: 0, end: 3 }, 10)).toHaveLength(4);
});

test('the teacher slope is the pysindy default difference: centred inside, second-order one-sided at the ends', () => {
  expect(Array.from(finiteDifference(Float64Array.from([0, 1, 4, 9]), 1))).toEqual([0, 2, 4, 6]);
});
