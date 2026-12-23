import { expect, test } from 'bun:test';
import { compsText, gatesText, variableOf } from './names.ts';

test('群の名前とまとめた変数の名前を、ページの言葉にする', () => {
  expect(gatesText('h+n+c')).toBe('h, n, c');
  expect(gatesText(['H', 'N'])).toBe('h, n');
  expect(variableOf('h+n.z1', ['h+n.z1', 'a+c.z1'], true)).toEqual({ gates: 'h, n', symbol: 'ψ' });
  expect(variableOf('h+n.z1', ['h+n.z1', 'a+c.z1'], false)).toEqual({ gates: 'h, n', symbol: 'z' });
  expect(variableOf('h+n+c.z2', ['h+n+c.z1', 'h+n+c.z2'], false)).toEqual({ gates: 'h, n, c', symbol: 'z2' });
});

test('当てる区画は、多ければ数だけにする', () => {
  expect(compsText(null)).toBe('');
  expect(compsText(['soma'])).toBe('soma');
  expect(compsText(['a', 'b', 'c', 'd', 'e'])).toBe('5 区画');
});
