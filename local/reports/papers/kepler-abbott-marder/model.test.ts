import { describe, expect, test } from 'bun:test';
import {
  REST,
  V_DOMAIN,
  alpha,
  consistency,
  equivalentPotential,
  equivalentVelocity,
  rampRun,
  rate,
  reboundRun,
  reducedCurrent,
  spikeTimes,
  steady,
  steadyPoints,
  sensitivities,
  weights,
  type Gate,
} from './model.ts';

const GATES: Gate[] = ['m', 'h', 'n'];

describe('HH gates', () => {
  test('pins the steady values and rates at rest (−65 mV)', () => {
    expect(steady('m', -65)).toBeCloseTo(0.05293, 4);
    expect(steady('h', -65)).toBeCloseTo(0.59612, 4);
    expect(steady('n', -65)).toBeCloseTo(0.31768, 4);
    expect(rate('m', -65)).toBeCloseTo(4.22356, 4);
    expect(rate('h', -65)).toBeCloseTo(0.11743, 4);
    expect(rate('n', -65)).toBeCloseTo(0.1832, 4);
  });

  test('takes the limit 1 of ξ/(1 − e^{−ξ}) at the removable points', () => {
    expect(alpha('m', -40)).toBeCloseTo(1, 10);
    expect(alpha('n', -55)).toBeCloseTo(0.1, 10);
  });

  test('samples the steady curve every 0.5 mV over the domain', () => {
    const points = steadyPoints('h', V_DOMAIN);
    expect(points.length).toBe(401);
    expect(points[0].x).toBe(-120);
    expect(points[400].x).toBe(80);
  });
});

describe('equivalent potentials (§2, eq. 1)', () => {
  test('inverting the steady curve returns the original voltage for every gate', () => {
    for (const gate of GATES) {
      for (const v of [-80, -60, -40, -20]) {
        expect(equivalentPotential(gate, steady(gate, v))).toBeCloseTo(v, 6);
      }
    }
  });

  test('pins the slide default (h, x = 0.3, V = −40 mV)', () => {
    const v = equivalentPotential('h', 0.3);
    expect(v).toBeCloseTo(-56.3335, 3);
    expect(equivalentVelocity('h', -40, v)).toBeCloseTo(3.3892, 3);
  });

  test('the nullcline of eq. (1) is v = V', () => {
    for (const gate of GATES) {
      expect(equivalentVelocity(gate, -50, -50)).toBeCloseTo(0, 10);
    }
  });

  test('on the ramp, v_m stays near V and v_h near v_n (Figs. 1–2)', () => {
    const run = rampRun();
    expect(spikeTimes(run.map(s => ({ t: s.t, v: s.V })))).toEqual([3.95, 14, 22.5]);
    const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
    expect(median(run.map(s => Math.abs(s.vm - s.V)))).toBeLessThan(3);
    expect(median(run.map(s => Math.abs(s.vh - s.vn)))).toBeLessThan(10);
  });
});

describe('two-variable reduction (§3, eqs. 6 and 9)', () => {
  test('the resting potential balances the current and every equivalent potential sits on it', () => {
    expect(REST).toBeCloseTo(-64.9964, 3);
    expect(reducedCurrent(REST, REST)).toBeCloseTo(0, 8);
  });

  test('pins the weights at rest: α₀ below 1, α_h + α_n = 1', () => {
    const w = weights(REST, REST);
    expect(w.a0).toBeCloseTo(0.90256, 4);
    expect(w.ah).toBeCloseTo(0.07779, 4);
    expect(w.ah + w.an).toBeCloseTo(1, 12);
  });

  test('pins the rest-point table of the slide: m is fast with D_m < 0, h and n share the sign of D, conditions (10)(11) below 0.21', () => {
    const d = sensitivities(REST, REST);
    expect(d.dm).toBeLessThan(0);
    expect(d.dh).toBeGreaterThan(0);
    expect(d.dn).toBeGreaterThan(0);
    const w = weights(REST, REST);
    expect(1 - w.a0).toBeCloseTo(0.09744, 4);
    expect(w.an).toBeCloseTo(0.92221, 4);
    const c = consistency(REST, REST);
    expect(c.h).toBeCloseTo(0.20177, 4);
    expect(c.n).toBeCloseTo(0.01702, 4);
    expect(c.m).toBeCloseTo(0.1023, 4);
  });

  test('the reduction fires one rebound spike with the full model, with positive weights throughout (Figs. 3–4)', () => {
    const run = reboundRun();
    const full = spikeTimes(run.map(s => ({ t: s.t, v: s.V })));
    const reduced = spikeTimes(run.map(s => ({ t: s.t, v: s.phi })));
    expect(full).toEqual([24.95]);
    expect(reduced).toEqual([25.05]);
    for (const s of run) {
      const w = weights(s.phi, s.psi);
      expect(w.a0).toBeGreaterThan(0);
      expect(w.a0).toBeLessThanOrEqual(1);
      expect(w.ah).toBeGreaterThanOrEqual(0);
      expect(w.an).toBeGreaterThanOrEqual(0);
    }
    expect(run.at(-1)!.phi).toBeCloseTo(REST, 0);
  });
});
