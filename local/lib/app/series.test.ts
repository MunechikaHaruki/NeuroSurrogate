import { expect, test } from 'bun:test';
import { partsOf, seriesTable } from './series.ts';

const TRAIN = 'fit.traub1-train(duration=9000)';

test('a series name splits into the net key and the current, even with negative values', () => {
  expect(partsOf('traub19c07somaNaDR-kistler(mean=0,sigma=20)')).toEqual({
    net: 'traub19c07somaNaDR',
    current: 'kistler(mean=0,sigma=20)',
  });
  expect(partsOf('traub19somaNaDR-release(hold=12,value=-3.33)')?.current).toBe('release(hold=12,value=-3.33)');
  expect(partsOf(TRAIN)).toEqual({ net: 'fit.traub1', current: 'train(duration=9000)' });
  expect(partsOf('nonsense')).toBeNull();
});

test('only the parts that differ between the inputs become columns, and values every input shares are dropped from the current', () => {
  const nets = [TRAIN, 'traub19somaNaDR-kistler(duration=2000,sigma=20)', 'traub19c07NaDR-kistler(duration=2000,sigma=20)'];
  const byNet = seriesTable(nets, new Set([TRAIN]));
  expect(byNet.heads).toEqual(['ネット']);
  expect(byNet.rows[2].cells).toEqual(['traub19c07NaDR']);
  const currents = [
    'traub19somaNaDR-steady',
    'traub19somaNaDR-release(duration=60,hold=12,value=-3.33)',
    'traub19somaNaDR-quasi(duration=520,period=80)',
  ];
  const byCurrent = seriesTable(currents, new Set());
  expect(byCurrent.heads).toEqual(['電流']);
  expect(byCurrent.rows.map(r => r.cells[0])).toEqual([
    'steady',
    'release duration=60 hold=12 value=-3.33',
    'quasi duration=520 period=80',
  ]);
  expect(seriesTable(['traub1-steady'], new Set()).heads).toEqual(['電流']);
});
