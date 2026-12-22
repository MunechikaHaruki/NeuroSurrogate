import { expect, test } from 'bun:test';
import { isFraction } from './whole.ts';

test('a column is a fraction only when every finite value stays in 0 to 1', () => {
  expect(isFraction(new Float64Array([0, 0.5, 1, NaN]))).toBe(true);
  expect(isFraction(new Float64Array([0, 130]))).toBe(false);
});
