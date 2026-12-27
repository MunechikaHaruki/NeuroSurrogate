import { expect, test } from 'bun:test';
import { decimate, path, zoomOf } from './waves.ts';

test('decimation keeps each bucket’s extremes in time order, so a spike survives', () => {
  const values = new Float64Array(1000).fill(-65);
  values[503] = 40; // スパイクの頂上
  values[507] = -80; // 後過分極の谷
  const points = decimate(values, { t0: 0, dt: 0.01, start: 0, end: 9.99 }, 50);
  expect(points.length).toBeLessThanOrEqual(100);
  let top = -Infinity;
  let bottom = Infinity;
  for (const point of points) {
    top = Math.max(top, point.y);
    bottom = Math.min(bottom, point.y);
  }
  expect([top, bottom]).toEqual([40, -80]);
  for (let i = 1; i < points.length; i++) expect(points[i].x).toBeGreaterThanOrEqual(points[i - 1].x);
});

test('decimation reads only the shown window and skips values that are not finite', () => {
  const values = new Float64Array([0, 1, Number.NaN, 3, 4, 5, 6, 7, 8, 9]);
  const points = decimate(values, { t0: 0, dt: 1, start: 2, end: 5 }, 4);
  const xs: number[] = [];
  for (const point of points) xs.push(point.x);
  expect(xs).toEqual([3, 4, 5]);
});

test('a path keeps time order and fewer than twice max points of the window', () => {
  const xs = new Float64Array(1000).map((_, i) => i);
  const ys = new Float64Array(1000).map((_, i) => -i);
  const points = path(xs, ys, { t0: 0, dt: 1, start: 100, end: 899 }, 50);
  expect(points.length).toBeLessThan(100);
  expect(points[0]).toEqual({ x: 100, y: -100 });
  for (let i = 1; i < points.length; i++) expect(points[i].x).toBeGreaterThan(points[i - 1].x);
});

test('zoomOf starts 5 ms before the first upward crossing of −10 mV and keeps a requested range inside the span', () => {
  const v = new Float64Array([-60, -60, -60, 10, 10, -60, -60, -60, -60, -60, -60]);
  const span = { t0: 0, dt: 10, start: 0, end: 100 };
  expect(zoomOf(v, span, undefined, -10)).toEqual([25, 75]);
  expect(zoomOf(new Float64Array(11).fill(-60), span, undefined, -10)).toEqual([0, 50]);
  expect(zoomOf(v, span, [80, 130], -10)).toEqual([50, 100]);
});
