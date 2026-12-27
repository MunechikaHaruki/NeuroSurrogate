import { expect, test } from 'bun:test';
import { efel, gateCurvesOf } from './python.ts';

test('eFEL runs once over several traces and finds no spike in a flat one', () => {
  const dt = 0.1;
  const spiking = new Float64Array(2000).map((_, i) => (i % 200 < 10 ? 30 : -65));
  const [some, none] = efel([spiking, new Float64Array(500).fill(-65)], dt, -10);
  expect(some.peak_time.length).toBeGreaterThan(0);
  expect(none.peak_time).toEqual([]);
});

test('the gate curves come from the cell equations once per gate, in the asked order', () => {
  const V = [-80, -40, 0];
  const [h, m] = gateCurvesOf('HodgkinHuxley', ['H', 'M'], V);
  // h は脱分極で閉じ、m は開く
  expect(h.steady[0]).toBeGreaterThan(h.steady[2]);
  expect(m.steady[0]).toBeLessThan(m.steady[2]);
  expect(gateCurvesOf('HodgkinHuxley', ['M'], V)[0]).toBe(m);
  expect(() => gateCurvesOf('HodgkinHuxley', ['X'], V)).toThrow('neurosurrogate.curves が落ちた');
});
