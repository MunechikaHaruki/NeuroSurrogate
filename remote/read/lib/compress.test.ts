import { expect, test } from 'bun:test';
import { type Compressor, decoded, encoded, errorOf } from './compress.ts';
import type { Context } from './context.ts';

/** run を読まない圧縮器（PCA と KAM）だけを試すので、読み方は使わない。 */
const CTX = {} as Context;
const CURVE = {
  latent: 'h+n.z1',
  z: [-1, 1],
  gates: [
    [0, 1],
    [1, 0],
  ],
};
const DECODE = { gates: ['H', 'N'], order: [], axes: [CURVE] };

test('PCA writes the gates to z and back exactly as compress.py does, even outside the trained latents', () => {
  const own = {
    kind: 'pca' as const,
    explained_variance_ratio: [1, 0],
    n_components: 1,
    components: [[0.6, -0.8]],
    mean: [0.2, 0.3],
  };
  const pca: Compressor = { part: 'parts/p', own, decode: DECODE };
  const [z] = encoded(CTX, pca, [Float64Array.of(0.1, 0.2, 0.4), Float64Array.of(0.5, 0.3, 0.1)]);
  expect(Array.from(z).map(v => Number(v.toFixed(6)))).toEqual([-0.22, 0, 0.28]);
  const [h, n] = decoded(CTX, pca, [Float64Array.of(0.28, 5)]);
  expect(h[0]).toBeCloseTo(0.2 + 0.6 * 0.28, 12);
  expect(h[1]).toBeCloseTo(0.2 + 0.6 * 5, 12);
  expect(n[1]).toBeCloseTo(0.3 - 0.8 * 5, 12);
});

test('KAM reads the gates from its steady-state curves, which cover every ψ', () => {
  const kam: Compressor = { part: 'parts/k', own: { kind: 'kam', criterion: 0.2 }, decode: DECODE };
  expect(decoded(CTX, kam, [Float64Array.of(0, 1)])).toEqual([Float64Array.of(0.5, 1), Float64Array.of(0.5, 0)]);
});

test('errorOf gives the RMSE against the rebuilt gate and the range of the gate, skipping values that are not finite', () => {
  const gate = new Float64Array([0, 1, NaN, 0.5]);
  expect(errorOf(gate, new Float64Array([0, 1, 0, 0.5]))).toEqual({ rmse: 0, range: 1 });
  expect(errorOf(gate, new Float64Array(4).fill(NaN))).toEqual({ rmse: null, range: 1 });
  expect(errorOf(new Float64Array([0, 1]), new Float64Array([1, 0])).rmse).toBe(1);
});
