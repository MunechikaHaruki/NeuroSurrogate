import { describe, expect, test } from 'bun:test';
import { ALPHA, BETA, DELTA, GAMMA, lotkaVolterra, missingTermFigure } from './model.ts';

describe('Lotka–Volterra', () => {
  test('保存量 V = γx − δ ln x + βy − α ln y が 12 まで保たれる', () => {
    const { x, y } = lotkaVolterra(12);
    const invariant = (k: number) => GAMMA * x[k] - DELTA * Math.log(x[k]) + BETA * y[k] - ALPHA * Math.log(y[k]);
    const first = invariant(0);
    for (let k = 0; k < x.length; k += 100) expect(Math.abs(invariant(k) - first)).toBeLessThan(1e-6);
  });

  test('欠けた項は U₁ = −βxy と U₂ = γxy で、符号が逆', () => {
    const { missing } = missingTermFigure();
    const [u1, u2] = missing;
    for (let k = 0; k < u1.points.length; k += 100) {
      expect(u1.points[k].y).toBeLessThan(0);
      expect(u2.points[k].y / u1.points[k].y).toBeCloseTo(-GAMMA / BETA, 10);
    }
  });
});
