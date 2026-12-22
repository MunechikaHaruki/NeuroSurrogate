import { expect, test } from 'bun:test';
import { decodeAt, equivalentOf } from './decode.ts';

test('decodeAt reads the decoder curve by linear interpolation and holds the end values outside it', () => {
  expect(decodeAt([0, 1, 2], [0, 10, 30], 1.5)).toBe(20);
  expect(decodeAt([0, 1, 2], [0, 10, 30], -1)).toBe(0);
  expect(decodeAt([0, 1, 2], [0, 10, 30], 5)).toBe(30);
});

test('equivalentOf は x̄ の曲線を逆に読み、飽和した所と値域の外は端の電位に寄せる', () => {
  const z = [-20, -10, 0, 10, 20];
  const rising = [0, 0.25, 0.5, 1, 1];
  expect(Array.from(equivalentOf(z, rising, new Float64Array([0.375, 1, 1.2, -0.1])))).toEqual([-5, 10, 10, -20]);
  const falling = [1, 0.5, 0, 0, 0];
  expect(Array.from(equivalentOf(z, falling, new Float64Array([0.75, 0])))).toEqual([-15, 0]);
});
