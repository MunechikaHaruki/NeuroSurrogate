import { expect, test } from 'bun:test';
import { CURRENTS, LINES, firingRate, type IfCurves } from './ifcurve.ts';
import values from './ifcurve.json';

const curves = values as IfCurves;

test('the JSON holds every line and current, in the order ifcurve.ts declares', () => {
  expect(curves.lines.map(l => l.label)).toEqual(LINES.map(l => l.label));
  for (const line of curves.lines) expect(line.points.map(p => p.x)).toEqual(CURRENTS);
});

test('the JSON agrees with the current model at a few points (rerun ifcurve.ts if this fails)', () => {
  for (const [i, x] of [
    [0, 10],
    [1, 10],
    [2, 15],
  ] as const)
    expect(curves.lines[i]!.points.find(p => p.x === x)!.y).toBeCloseTo(firingRate(x, LINES[i]!.grouping), 6);
});
