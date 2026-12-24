import { describe, expect, test } from 'bun:test';
import {
  EPS0,
  REST,
  SPIKE,
  coincidenceRate,
  comparePeaks,
  crossingTime,
  derivative,
  fluctuatingCurrent,
  gainCurves,
  isolatedSpike,
  runHH,
  runIF,
  runSRM,
  secondOrderSlice,
  spikeFigure,
} from './model.ts';

/** t = 10 ms から 1 ms の矩形電流を入れたときの膜電位の最大（原著 図2）。 */
function pulsePeak(amplitude: number): number {
  function current(t: number): number {
    return t >= 10 && t < 11 ? amplitude : 0;
  }
  const voltage = runHH(current, 30, 0.01);
  let top = -Infinity;
  for (let i = 0; i < voltage.length; i++) top = Math.max(top, voltage[i]);
  return top;
}

describe('Hodgkin–Huxley（式(3.1),(3.2)、表1）', () => {
  test('入力 0 の定常解 ū は静止電位 0 の近くで止まっている', () => {
    expect(REST.v).toBeCloseTo(0.000278, 6);
    expect(REST.m).toBeCloseTo(0.05293, 5);
    expect(REST.h).toBeCloseTo(0.59611, 5);
    expect(REST.n).toBeCloseTo(0.31768, 5);
    const d = derivative(REST, 0, 1);
    expect(d.v).toBeCloseTo(0, 10);
    expect(d.m).toBeCloseTo(0, 10);
    expect(d.h).toBeCloseTo(0, 10);
    expect(d.n).toBeCloseTo(0, 10);
  });

  test('1 ms のパルスのしきい値は 6.9 と 7.0 µA/cm² の間（図2）', () => {
    expect(pulsePeak(6.9)).toBeCloseTo(8.1885, 3);
    expect(pulsePeak(7.0)).toBeCloseTo(99.833, 2);
  });
});

describe('カーネル（§2.4）', () => {
  test('ε0^(1) は強さ 1 のパルスの直後に約 1 mV から始まり、減衰して負へ振れる', () => {
    expect(EPS0[0]).toBe(0);
    expect(EPS0[1]).toBeCloseTo(0.96928, 5);
    expect(EPS0[10]).toBeCloseTo(0.67789, 5);
    expect(EPS0[100]).toBeCloseTo(-0.089395, 5);
  });

  test('η を作る軌道は約 105 mV の活動電位で、ϑ = 4.7 mV を強いパルスの最中に越える', () => {
    let top = -Infinity;
    for (let i = 0; i < SPIKE.length; i++) top = Math.max(top, SPIKE[i]);
    expect(top).toBeCloseTo(105.41, 2);
    expect(crossingTime(4.7)).toBeCloseTo(0.031667, 6);
  });

  test('2 次のカーネル ε0^(2) は 1 次の数 % の小さな補正', () => {
    const slice = secondOrderSlice(0);
    expect(slice[5].y).toBeCloseTo(0.01624, 5);
    expect(slice[20].y).toBeCloseTo(0.04921, 5);
  });
});

describe('入力電流と発火（§3.1）', () => {
  test('種 1 のランダム電流は再現でき、1 s の HH の発火は 35 回', () => {
    const current = fluctuatingCurrent(3, 1010, 1);
    expect(current(0)).toBeCloseTo(2.8979222, 7);
    expect(current(7.3)).toBeCloseTo(2.3568708, 7);
    expect(comparePeaks.length).toBe(35);
    expect(comparePeaks[0]).toBeCloseTo(5.35, 9);
    expect(isolatedSpike()).toBeCloseTo(704.675, 9);
  });
});

describe('一致率 Γ（式(4.1)）', () => {
  test('冊の例（10 s、HH 330 回、モデル 340 回、一致 300 回）で約 0.88', () => {
    expect(coincidenceRate(330, 340, 300, 10000)).toBeCloseTo(0.87736, 5);
  });

  test('完全に一致すれば 1', () => {
    expect(coincidenceRate(250, 250, 250, 10000)).toBeCloseTo(1, 12);
  });

  test('1 s の SRM と i&f の発火を数える（ϑ = 4.25 mV、δ = 3 ms）', () => {
    const current = fluctuatingCurrent(3, 1010, 1);
    const srm = runSRM(current, 1000, 4.25, 3, comparePeaks);
    expect([srm.spikes.length, srm.coincident, srm.wrong, srm.missed]).toEqual([42, 33, 9, 2]);
    expect(coincidenceRate(comparePeaks.length, srm.spikes.length, srm.coincident, 1000)).toBeCloseTo(0.81909, 5);
    const plain = runIF(current, 1000, comparePeaks, false, 3);
    const dynamic = runIF(current, 1000, comparePeaks, true, 3);
    expect([plain.spikes.length, plain.coincident]).toEqual([71, 23]);
    expect([dynamic.spikes.length, dynamic.coincident]).toEqual([18, 17]);
  });
});

describe('スライドの図（図1・図3）', () => {
  test('式(2.1) の 1 次が ϑ を越えた時刻 tᶠ は、HH の頂点の約 2.2 ms 前（原典の δ = 2.15 ms）', () => {
    const figure = spikeFigure();
    expect(isolatedSpike() - figure.fired).toBeCloseTo(2.2, 6);
    expect(figure.traces.map(t => t.label)).toEqual(['HH', '静止のまわりの 1 次', '発火のまわりの 1 次']);
    expect(figure.traces[2].points[0].x).toBeCloseTo(0, 9);
  });

  test('一定の電流での反復発火は、HH が 6〜6.5、ϑ = 4.7 mV が 3.5〜4、9 mV が 7〜7.5 µA/cm² で始まる（原典の図11）', () => {
    const onsets = gainCurves().map(line => line.points.find(p => p.y > 0)!.x);
    expect(onsets).toEqual([6.5, 4, 7.5]);
  });
});
