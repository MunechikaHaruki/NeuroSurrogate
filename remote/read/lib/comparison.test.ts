import { expect, test } from 'bun:test';
import {
  type TraceFeatures,
  coincidence,
  crossingRow,
  crossings,
  diverged,
  rheobase,
  seriesMetrics,
  stuck,
} from './comparison.ts';

/** 張り付きの線（mV）と、続く長さ（ms）。 */
const STUCK = { stuckLine: -40, stuckTime: 5 };
/** 山を 2 つ持つ波形（dt = 0.5 ms で 2 ms の窓は ±4 点）。 */
const v = new Float64Array([
  -65, -65, -65, -65, -65, 0, 30, 0, -65, -65, -65, -65, -65, -65, 0, 30, 0, -65, -65, -65, -65, -65, -65,
]);

test('crossings count upward passes through −10 mV with their peaks, so a low peak still counts', () => {
  expect(crossings(v, 0.5, -10)).toEqual({ times: [2.5, 7], peaks: [30, 30] });
  expect(crossings(new Float64Array([-65, -65, -65, -65, -65, -65, 0, 20, 0, -65]), 0.5, -10)).toEqual({
    times: [3],
    peaks: [20],
  });
  expect(crossings(new Float64Array([-65, -4, -65, -12, -65]), 0.5, -10)).toEqual({ times: [0.5], peaks: [-4] });
});

test('a NaN or a runaway potential counts as diverged', () => {
  const broken = Float64Array.from(v);
  broken[3] = NaN;
  expect(diverged(broken)).toBe(true);
  expect(diverged(new Float64Array([0, 2000]))).toBe(true);
  expect(diverged(v)).toBe(false);
});

test('stuck adds the stretches that stay above −40 mV longer than 5 ms, not the spikes', () => {
  const dt = 1;
  const spike = [-65, -20, 20, -20, -65];
  const plateau = Array.from({ length: 8 }, () => 0);
  expect(stuck([...spike, ...plateau, -65, ...spike], dt, STUCK)).toBe(8);
  expect(stuck([...spike, ...spike], dt, STUCK)).toBe(0);
  expect(stuck(plateau, dt, STUCK)).toBe(8);
});

test('rheobase is the smallest swept value that fires', () => {
  expect(rheobase([0, 2.5, 5], [0, 0, 4])).toBe(5);
  expect(rheobase([5, 0], [1, 0])).toBe(5);
  expect(rheobase([0, 2.5], [0, 0])).toBeNull();
});

/** 2 つの山を持つ波形 1 本の特徴量（山の時刻は 2.5 ms と 7 ms）。 */
const spiking: TraceFeatures = {
  spikes: { peak_time: [3, 7.5], peak_voltage: [30, 30] },
  crossings: { times: [2.5, 7], peaks: [30, 30] },
  diverged: false,
  stuck: 0,
  duration: 11.5,
};

test('a crossing row compares the last shared spike and the mean peak', () => {
  const late = { ...spiking, crossings: { times: [3], peaks: [20] }, stuck: 6 };
  expect(crossingRow(spiking, late, 2)).toMatchObject({ count: [2, 1], peak: -10, lastShift: 0.5, stuck: [0, 6] });
  const silent = { ...spiking, crossings: { times: [], peaks: [] } };
  expect(crossingRow(spiking, silent, 2)).toMatchObject({ count: [2, 0], peak: null, lastShift: null });
});

test('a point where the column or the original diverged has no Γ', () => {
  const blown = { ...spiking, diverged: true };
  expect(crossingRow(spiking, spiking, 2)).toMatchObject({ gamma: { matched: 2 }, diverged: false });
  expect(crossingRow(spiking, blown, 2)).toMatchObject({ gamma: null, diverged: true });
  expect(crossingRow(blown, spiking, 2)).toMatchObject({ gamma: null, diverged: false });
});

test('the series metrics pair each column with the original point by point', () => {
  const silent = { ...spiking, spikes: { peak_time: [] }, crossings: { times: [], peaks: [] } };
  const m = seriesMetrics([silent, spiking], { r: [silent, { ...spiking, diverged: true }] }, [5, 10], 2);
  expect(m.lost).toEqual([false, false]);
  expect(m.fired).toEqual([0, 2]);
  expect(m.crossings.r.map(c => [c.count, c.diverged])).toEqual([
    [[0, 0], false],
    [[2, 2], true],
  ]);
  expect(m.summaries.r).toEqual({ rheobase: [10, 10] });
  // AP の山の時刻と、AP ごとの特徴量に分ける
  expect(m.spikes.columns.r[1]).toEqual({ times: [3, 7.5], features: { peak_voltage: [30, 30] } });
  // 掃引しなければ発火の始まりは決まらない
  expect(seriesMetrics([spiking], { r: [spiking] }, [], 2).summaries.r).toEqual({ rheobase: [null, null] });
});

test('coincidence is 1 for the same spikes, near 0 for unrelated ones, and null with no spikes', () => {
  expect(coincidence([10, 50, 90], [10, 50, 90], 100, 2)?.value).toBeCloseTo(1);
  expect(coincidence([10, 50, 90], [11.5, 51, 88.5], 100, 2)?.value).toBeCloseTo(1);
  expect(coincidence([10, 50, 90], [30, 70], 100, 2)?.value).toBeLessThan(0);
  expect(coincidence([], [], 100, 2)).toBeNull();
  expect(coincidence([10], [], 100, 2)?.value).toBe(0);
});

test('coincidence follows Kistler et al. 1997 eq. (4.1) when the rates differ', () => {
  // 10 s で元 300 回、置き換え 450 回、一致 280 回。K = 2500、Γ = (280 − 450·300/2500) / 375 / (1 − 300/2500)
  const original: number[] = [];
  const model: number[] = [];
  for (let i = 0; i < 300; i++) original.push(10 + i * 33);
  for (let i = 0; i < 280; i++) model.push(10 + i * 33);
  for (let i = 0; i < 170; i++) model.push(26.5 + i * 33);
  model.sort((a, b) => a - b);
  const expected = (280 - (450 * 300) / 2500) / (0.5 * (300 + 450)) / (1 - 300 / 2500);
  const terms = coincidence(original, model, 10000, 2);
  expect(terms?.value).toBeCloseTo(expected, 6);
  expect([terms?.matched, terms?.bins, terms?.expected]).toEqual([280, 2500, (450 * 300) / 2500]);
});
