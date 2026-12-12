import { describe, expect, test } from 'bun:test';
import {
  CHI_TAU,
  DENSITY,
  GATES,
  Q_TAU,
  SOMA,
  calciumRates,
  crossings,
  gateCurve,
  lFunction,
  rates,
  simulate,
  steady,
  tauRange,
  timeConstant,
} from './model.ts';

/** 冊の「時定数の比較」の表（ms、列は −60, −40, −20, 0 mV）。 */
const TAU_TABLE = {
  m: [0.0877, 0.1188, 0.0997, 0.0662],
  h: [3.0259, 5.5465, 0.4912, 0.2538],
  n: [2.4232, 3.811, 3.6083, 2.0279],
  a: [1.2322, 1.464, 1.3279, 0.9982],
  b: [150.7608, 22.6296, 20.0168, 19.9898],
  s: [0.9646, 1.463, 2.1008, 1.4417],
  r: [200, 200, 200, 200],
  c: [0.393, 0.8244, 1.7291, 3.6267],
};
const TABLE_POTENTIALS = [-60, -40, -20, 0];

describe('rate functions (Tables 1, 2)', () => {
  test('L(z) is 1 at 0 and continuous across the series branch', () => {
    expect(lFunction(0)).toBe(1);
    expect(lFunction(1e-10)).toBe(1 - 1e-10 / 2);
    expect(lFunction(1e-6)).toBeCloseTo(1 - 1e-6 / 2, 9);
    expect(lFunction(-1.725)).toBeCloseTo(2.099, 3);
    expect(lFunction(-4.02)).toBeCloseTo(4.0935, 4);
  });

  test('m at −40 mV (u = 20) matches the hand derivation', () => {
    const r = rates('m', -40);
    expect(r.alpha).toBeCloseTo(2.687, 3);
    expect(r.beta).toBeCloseTo(5.731, 3);
    expect(timeConstant('m', -40)).toBeCloseTo(0.1188, 4);
  });

  test('r is constant 0.005 at and below rest, and sums to 0.005 above', () => {
    expect(calciumRates('r', 0)).toEqual({ alpha: 0.005, beta: 0 });
    const above = calciumRates('r', 40);
    expect(above.alpha + above.beta).toBeCloseTo(0.005, 12);
    expect(above.alpha).toBeCloseTo(0.005 * Math.exp(-2), 12);
  });

  test('c saturates above u = 50 and has τ_c = 3.62 ms at u = 60', () => {
    expect(steady('c', -9)).toBe(1);
    // u = 50 の枝の端で e^{40/11}/37.95 は 1 をわずかに超える（原著の式のまま）。
    expect(steady('c', -10)).toBeCloseTo(1.0000941, 7);
    expect(steady('c', -20)).toBeCloseTo(Math.exp((40 - 10) / 11) / 37.95, 10);
    expect(timeConstant('c', 0)).toBeCloseTo(0.5 * Math.exp((60 - 6.5) / 27), 10);
    expect(timeConstant('c', 0)).toBeCloseTo(3.6267, 4);
    expect(Math.floor(timeConstant('c', 0) * 100) / 100).toBe(3.62);
  });
});

describe('time constants (book table)', () => {
  test('τ matches the book table to 4 decimals at every gate and potential', () => {
    for (const gate of GATES) {
      for (let i = 0; i < TABLE_POTENTIALS.length; i++) {
        expect(timeConstant(gate, TABLE_POTENTIALS[i])).toBeCloseTo(TAU_TABLE[gate][i], 4);
      }
    }
  });

  test('steady states stay within 0 and 1 (c up to its 1.0001 edge)', () => {
    for (const gate of GATES) {
      for (const point of gateCurve(gate, 'steady')) {
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThanOrEqual(1.0001);
      }
    }
  });
});

describe('figure data', () => {
  test('curves span −80 to 40 mV in 0.5 mV steps', () => {
    const curve = gateCurve('h', 'tau');
    expect(curve.length).toBe(241);
    expect(curve[0].x).toBe(-80);
    expect(curve[240].x).toBe(40);
    expect(curve[40].y).toBeCloseTo(3.0259, 4);
  });

  test('time constants span from m (about 0.04 ms) to q (1000 ms)', () => {
    const [mMin] = tauRange('m');
    expect(mMin).toBeGreaterThan(0.03);
    expect(mMin).toBeLessThan(0.04);
    for (const end of tauRange('r')) expect(end).toBeCloseTo(200, 9);
    expect(Q_TAU[0]).toBeCloseTo(90.909, 3);
    expect(Q_TAU[1]).toBe(1000);
    expect(CHI_TAU).toBeCloseTo(13.333, 3);
  });
});

describe('densities (Table 3)', () => {
  test('six currents over 19 compartments, with the soma (9) column as in Table 3', () => {
    expect(DENSITY.length).toBe(6);
    for (const row of DENSITY) expect(row.length).toBe(19);
    const soma = [];
    for (const row of DENSITY) soma.push(row[8]);
    expect(soma).toEqual([30, 4, 15, 5, 0.8, 10]);
  });
});

describe('19 compartments (Figs. 7-9)', () => {
  /** 尖端側 0.6λ の区画（区画 15、添字 14）。Na が無いので、0 mV を越えるのは Ca スパイク。 */
  const DENDRITE = 14;

  test('weak somatic current gives slow rhythmic bursts, each with a dendritic Ca spike', () => {
    const ca = crossings(simulate({ compartment: SOMA, current: 0.1 }, 4000), DENDRITE);
    expect(ca.length).toBe(3);
    // バーストの間隔は原典の 0.3〜1.0 Hz（図10）に入る
    const interval = ca[2] - ca[1];
    expect(1000 / interval).toBeGreaterThan(0.3);
    expect(1000 / interval).toBeLessThan(1.0);
  });

  test('strong somatic current gives repetitive spikes without dendritic Ca spikes after the first burst', () => {
    const record = simulate({ compartment: SOMA, current: 0.5 }, 2000);
    expect(crossings(record, DENDRITE).length).toBe(1);
    expect(crossings(record, SOMA, -20).length).toBeGreaterThan(25);
  });

  test('dendritic current gives repeated dendritic Ca spikes (the predicted mode)', () => {
    const ca = crossings(simulate({ compartment: DENDRITE, current: 1.5 }, 2000), DENDRITE);
    expect(ca.length).toBeGreaterThan(10);
  });
});
