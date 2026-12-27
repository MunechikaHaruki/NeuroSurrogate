import { expect, test } from 'bun:test';
import { countBursts } from './model.ts';

test('20 ms 未満で続く発火を 1 つの塊と数える', () => {
  expect(countBursts([0, 5, 10, 100, 200, 219, 300, 320], 20)).toEqual({ spikes: 8, bursts: 2, perBurst: 2.5 });
  expect(countBursts([], 20)).toEqual({ spikes: 0, bursts: 0, perBurst: 0 });
});
