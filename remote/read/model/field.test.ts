import { expect, test } from 'bun:test';
import { gateCurvesOf } from '../lib/python.ts';
import { correctionOf, stableRoot, steadyOf } from './field.ts';

test('the steady latent is where the right-hand side falls through zero as z grows, and tau is minus one over its slope there', () => {
  // f = 2 − z（z∞ = 2、∂f/∂z = −1 なので τ = 1）
  const z = [0, 1, 2, 3, 4];
  expect(stableRoot(z, [2, 1, 0, -1, -2], null)).toEqual({ z: 2, slope: -1 });
  // 負から正へ横切る 0 は不安定なので取らない
  expect(stableRoot(z, [-2, -1, 0.5, 1, 2], null)).toBeNull();
  // 安定な 0 が 2 つなら、前の列に近い方
  expect(stableRoot(z, [1, -1, 1, -1, -1], 2.4)?.z).toBe(2.5);
  const grid = [
    [2, 4],
    [1, 2],
    [0, 0],
    [-1, -2],
    [-2, -4],
  ];
  const { steady, tau } = steadyOf([-60, -40], z, grid);
  expect(steady).toEqual([
    { x: -60, y: 2 },
    { x: -40, y: 2 },
  ]);
  expect(tau).toEqual([
    { x: -60, y: 1 },
    { x: -40, y: 0.5 },
  ]);
});

test('the correction of a KAM closure is the features summed with the rates of the original gates, times (ψ − V) when anchored', () => {
  const field = { V: [-60, -40], latents: [{ latent: 'n.z1', z: [-50, -30], learned: [], original: [] }] };
  const own = {
    kind: 'closure' as const,
    base: 'kam' as const,
    targets: ['z_{1}'],
    features: ['z_{1}', '1'],
    xi: [[2, 1]],
    losses: { galerkin: 1, closure: 0.5 },
    history: [],
  };
  expect(correctionOf(own, field, 'Traub', ['N'])?.values).toEqual([
    [-99, -99],
    [-59, -59],
  ]);
  expect(correctionOf({ ...own, anchor: true }, field, 'Traub', ['N'])?.values).toEqual([
    [-990, 990],
    [-1770, -590],
  ]);
  // レートの因子は元のゲートの式の値：α_n + β_n = 1/τ
  const rates = [String.raw`\alpha_{n traub}{\left(V \right)}`, String.raw`\beta_{n traub}{\left(V \right)}`];
  const sum = correctionOf({ ...own, features: rates, xi: [[1, 1]] }, field, 'Traub', ['N']);
  const [curve] = gateCurvesOf('Traub', ['N'], field.V);
  expect(sum?.values[0][1]).toBeCloseTo(1 / curve.tau[1], 12);
  // 土台が KAM でない補正と、読めない項を持つ補正は null
  expect(correctionOf({ ...own, base: undefined }, field, 'Traub', ['N'])).toBeNull();
  expect(correctionOf({ ...own, features: ['z_{1}^{2}', '1'] }, field, 'Traub', ['N'])).toBeNull();
});
