import { expect, test } from 'bun:test';
import { fnsOf, groupings, inputOf, partOf, patched } from './base.ts';
import { build, catalogOf, plansOf } from './schema.ts';

/** ここだけの関数の表（宣言の learners・currents と同じ書き方）と、それを呼ぶ系列の名前。 */
const LEARNER_TABLE = {
  kam: { cell: 'Traub', form: 'hybrid', compressor: 'kam', d: 1, rhs: 'kam' },
  'pca-sindy': { cell: 'Traub', form: 'hybrid', compressor: 'pca', d: 1, rhs: 'sindy' },
  'pca-sindy-d2': { cell: 'Traub', form: 'hybrid', compressor: 'pca', d: 2, rhs: 'sindy' },
  'closure(compressor, anchor)': {
    cell: 'Traub',
    form: 'hybrid',
    compressor: '$compressor',
    d: 1,
    rhs: 'closure',
    rhs_params: { anchor: '$anchor' },
  },
  'galerkin(projection)': {
    cell: 'Traub',
    form: 'hybrid',
    compressor: 'pca',
    d: 1,
    rhs: 'galerkin',
    rhs_params: { projection: '$projection' },
  },
};
const CURRENT_TABLE = {
  one: { current_type: 'lin&steady', current_params: { duration: 300, silence_duration: 10 }, dt: 0.01 },
  'steady(value)': {
    current_type: 'lin&steady',
    current_params: { duration: 300, silence_duration: 10, value: '$value' },
    dt: 0.01,
  },
  'train(duration)': { current_type: 'train', current_params: { duration: '$duration' }, dt: 0.01 },
  'train-seed(duration, seed)': {
    current_type: 'train',
    current_params: { duration: '$duration', seed: '$seed' },
    dt: 0.01,
  },
};
/** ここだけのネットの表（宣言の nets と同じ書き方）。 */
const NETS = {
  traub1: { target: 'traub19', comps: ['soma'] as [string], stim: 'soma', replace_targets: ['soma'] as [string] },
  traub19soma: { target: 'traub19', stim: 'soma', replace_targets: ['soma'] as [string] },
  traub19NaDR: {
    target: 'traub19',
    stim: 'soma',
    replace_targets: ['c05', 'c07', 'soma', 'c09', 'c11'] as [string, ...string[]],
  },
  traub19c07soma: {
    target: 'traub19',
    comps: ['c07', 'soma'] as [string, ...string[]],
    stim: 'soma',
    replace_targets: ['c07', 'soma'] as [string, ...string[]],
  },
  traub19c05: { target: 'traub19', stim: 'c05', replace_targets: ['soma'] as [string] },
  traub19c07out: { target: 'traub19', comps: ['c07'] as [string], stim: 'soma', replace_targets: ['c07'] as [string] },
  traub19somac00: { target: 'traub19', stim: 'soma', replace_targets: ['soma', 'c00'] as [string, ...string[]] },
};
/** 学習するモデルの学習データ（19 区画の soma に学習電流）。 */
const F = '-fit-traub19soma-train(duration=9000)';
/** partOf に直に渡す学習の電流と、学習器の群。 */
const TRAIN = {
  input: { spec: { target: 'traub19', current_type: 'train', dt: 0.01, current_params: { duration: 9000 } } },
};
const MODEL = { cell: 'Traub', form: 'hybrid' };
const LEARNERS = fnsOf(LEARNER_TABLE, 'test');
const CURRENTS = fnsOf(CURRENT_TABLE, 'test');
const STEADY = 'traub1-steady(value=0+5)';

/** 学習の段を組み、テストの段の実験を 1 つ組む。rows は宣言の models の行（モデルの名前）。 */
const plan = (rows: string[], setting: Record<string, unknown>) =>
  build(
    'test',
    't',
    { description: 'd', sim: [STEADY], ...setting } as never,
    catalogOf('test', rows, LEARNERS, CURRENTS, NETS),
    CURRENTS,
    NETS,
  );

test('an experiment runs the product of its models, groupings and series', () => {
  const built = plan(['kam.h+n', 'kam.a+c', `pca-sindy-d2${F}.h+n`, `pca-sindy-d2${F}.a+c`], {
    models: ['kam.*', `pca-sindy-d2${F}.*`],
  });
  expect(built.pairs.map(p => `${p.model}×${p.series}`)).toEqual([
    `kam.h+n×${STEADY}`,
    `kam.a+c×${STEADY}`,
    `pca-sindy-d2${F}.h+n×${STEADY}`,
    `pca-sindy-d2${F}.a+c×${STEADY}`,
  ]);
  expect(built.models.map(m => [m.method, m.grouping, m.config.groups[0].d])).toEqual([
    ['kam', 'h+n', 1],
    ['kam', 'a+c', 1],
    [`pca-sindy-d2${F}`, 'h+n', 2],
    [`pca-sindy-d2${F}`, 'a+c', 2],
  ]);
  expect(built.series[STEADY].sweep).toEqual({ param: 'value', values: [0, 5] });
  const single = plan([`pca-sindy${F}.h+n`], { models: [`pca-sindy${F}.h+n`], sim: ['traub1-one'] });
  expect(single.series['traub1-one'].sweep).toBeNull();
});

test('every grouping of the gates can be spanned', () => {
  const names = groupings(['h', 'n', 'a', 'c']);
  expect(names.length).toBe(14);
  expect(names).toContain('h+n_a+c');
  expect(names).toContain('h+c_n+a');
  expect(names[names.length - 1]).toBe('h+n+a+c');
});

test('a diff is a JSON merge patch: objects merge field by field, null removes a field, arrays and values replace', () => {
  expect(patched({ a: { b: 1, c: [1, 2] }, d: 1 }, { a: { c: [3] }, d: null, e: 2 })).toEqual({
    a: { b: 1, c: [3] },
    e: 2,
  });
  const ude = partOf(
    { group: { compressor: 'ae', d: 1, rhs: 'ude', rhs_params: { library_specs: null, epochs: 3 } } },
    [TRAIN],
    '',
    'x',
    MODEL,
  );
  expect(ude.group.rhs_params).toEqual({ epochs: 3 });
});

test('a model is a call of a learner function: every argument written in order, and only the canonical writing is accepted', () => {
  const cat = (rows: string[]) => catalogOf('test', rows, LEARNERS, CURRENTS, NETS);
  const [short] = cat(['pca-sindy-fit-traub19soma-train-seed(duration=1000,seed=2).h+n']);
  expect(short!.config.data).toMatchObject({ target: 'traub19', current_params: { duration: 1000, seed: 2 } });
  const [closure] = cat([`closure(compressor=kam,anchor=true)${F}.h+n`]);
  expect(closure!.config.groups[0]).toMatchObject({
    compressor: 'kam',
    rhs: 'closure',
    rhs_params: { anchor: true },
  });
  expect(cat([`galerkin(projection=current)${F}.h+n`])[0]!.config.groups[0]!.rhs_params).toEqual({
    projection: 'current',
  });
  expect(cat(['kam.{h,n,a}']).map(m => m.grouping)).toEqual(groupings(['h', 'n', 'a']));
  // 引数の順・省略・余り・無い関数は落ちる
  expect(() => cat([`closure(anchor=true,compressor=kam)${F}.h+n`])).toThrow(/順に全部/);
  expect(() => cat([`closure(compressor=kam)${F}.h+n`])).toThrow(/順に全部/);
  expect(() => cat(['kam(anchor=true).h+n'])).toThrow(/順に全部/);
  // 古い書き方（. で引数をつなぐ）や空白の入った呼び出しは落ちる
  expect(() => cat([`closure.compressor=kam.anchor=true${F}.h+n`])).toThrow(/でない/);
  expect(() => cat([`closure(compressor=kam, anchor=true)${F}.h+n`])).toThrow();
  expect(() => cat(['sindy.h+n'])).toThrow(/関数 sindy が無い/);
  // 学習する学習器は学習データをいつも書き、KAM には書けない。学習データの電流も関数の呼び出し
  expect(() => cat(['pca-sindy.h+n'])).toThrow(/学習データ/);
  expect(() => cat(['pca-sindy-fit-traub19soma.h+n'])).toThrow(/でない/);
  expect(() => cat(['pca-sindy-fit-traub19soma-train.h+n'])).toThrow(/順に全部/);
  // 学習する区画は名前に書かない（ネットの鍵の置き換える区画で学ぶ）
  expect(() => cat(['pca-sindy-fit-traub19soma-train(duration=9000)-soma.h+n'])).toThrow(/でない/);
  expect(() => cat(['pca-sindy-fit-nowhere-train(duration=9000).h+n'])).toThrow(/nets に無い/);
  expect(() => cat(['kam-fit-traub1-train(duration=9000).h+n'])).toThrow(/KAM/);
  // 中身の同じ学習器を二つの名前で書くと落ちる
  expect(() => cat([`pca-sindy${F}.h+n`, `galerkin(projection=pca)${F}.h+n`, `pca-sindy${F}.a+c`])).not.toThrow();
  expect(() =>
    catalogOf(
      'test',
      [`a${F}.h+n`, `b${F}.h+n`],
      fnsOf(
        {
          a: { cell: 'Traub', form: 'hybrid', compressor: 'pca', d: 1, rhs: 'sindy' },
          b: { cell: 'Traub', form: 'hybrid', compressor: 'pca', d: 1, rhs: 'sindy' },
        },
        'test',
      ),
      CURRENTS,
      NETS,
    ),
  ).toThrow(/中身が同じ/);
  expect(() => cat(['kam.h+n', 'kam.h+n'])).toThrow(/二つ/);
  // 関数の鍵と本体の $ が合わなければ落ちる
  expect(() => fnsOf({ 'f(a)': { compressor: 'pca' } }, 'test')).toThrow(/引数と本体/);
  expect(() => fnsOf({ f: { compressor: '$a' } }, 'test')).toThrow(/引数と本体/);
});

test('a diff may only write what the sent shape has, and errors name where they come from', () => {
  expect(() => partOf({ grop: { d: 2 } }, [], 'ここ：', 'x', MODEL)).toThrow(/^ここ：学習器 x に差分/);
  expect(() => partOf({ group: { compresor: 'ae' } })).toThrow();
  expect(() => partOf({}, [{ input: { spec: { traget: 'traub' } } }])).toThrow();
  // resolve が埋める欄（基準で null）は差分で書けない
  expect(() => partOf({ group: { gates: ['H'] } })).toThrow();
  expect(() => partOf({ cell: 'Traub' })).toThrow();
  // 学習の入力は電流だけを持ち、置き換える区画は書けない
  expect(() =>
    partOf(
      { group: { compressor: 'pca', d: 1, rhs: 'sindy' } },
      [TRAIN, { model: { replace_targets: ['c05'] } }],
      '',
      'x',
      MODEL,
    ),
  ).toThrow(/学習の系列/);
  expect(inputOf('traub1-one', NETS, CURRENTS).series.spec.current_params).toEqual({
    duration: 300,
    silence_duration: 10,
  });
});

test('the declaration file lists whole experiments with a description in the written order, and anything else is refused', () => {
  const doc = (
    experiments: unknown,
    models: unknown = ['kam.h+n'],
    currents: unknown = { 'steady(value)': CURRENT_TABLE['steady(value)'] },
    learners: unknown = { kam: LEARNER_TABLE.kam },
    nets: unknown = { traub1: NETS.traub1 },
  ) => [{ description: 'test' }, { nets, currents, learners, models, experiments }];
  const one = { description: 'd', models: ['kam.h+n'], sim: [STEADY] };
  expect(plansOf(doc({ b: one, a: one })).map(p => [p.id, p.description])).toEqual([
    ['b', 'd'],
    ['a', 'd'],
  ]);
  const wrong = [
    doc({}),
    doc({ e: { models: ['kam.h+n'], sim: [STEADY] } }),
    doc({ e: { ...one, description: '発火は 3 回' } }),
    doc({ e: { description: 'd', models: ['kam.h+n'] } }),
    doc({ e: { ...one, part: {} } }),
    doc({ e: { ...one, models: ['pca-sindy.h+n'] } }),
    doc({ e: one }, ['kam-sindy.h+n']),
    doc({ e: one }, ['kam.h+n'], undefined, { kam: LEARNER_TABLE.kam, 'pca-sindy': LEARNER_TABLE['pca-sindy'] }),
    doc({ e: one }, ['kam.h+n', 'kam.a+c']),
    doc({ e: one }, [{ model: {}, groupings: ['h+n'] }]),
    [{ description: 'test' }, { models: ['kam.h+n'], experiments: { e: one } }],
    doc({ e: one }, ['kam.h+n'], undefined, undefined, { traub1: NETS.traub1, traub19soma: NETS.traub19soma }),
    doc({ e: one }, ['kam.h+n'], undefined, undefined, { 'traub-1': NETS.traub1 }),
    doc({ e: one }, ['kam.h+n'], { ...CURRENT_TABLE }),
    doc({ e: { ...one, sim: ['traub1-steady(value=0+0)'] } }),
    doc({ e: { ...one, sim: ['traub1-steady(value=0)', 'traub1-steady(value=0,duration=1)'] } }),
    doc({ e: { ...one, sim: [{ sweep: { value: [0] } }] } }),
    [
      { description: 'x', extra: 1 },
      {
        nets: { traub1: NETS.traub1 },
        currents: CURRENT_TABLE,
        learners: LEARNER_TABLE,
        models: ['kam.h+n'],
        experiments: { e: one },
      },
    ],
  ];
  for (const w of wrong) expect(() => plansOf(w)).toThrow();
});

test('series that differ only in what they replace share the current, and series names are unique', () => {
  const built = plan(['kam.h+n'], {
    models: ['kam.h+n'],
    sim: ['traub19soma-one', 'traub19NaDR-one'],
  });
  expect(Object.keys(built.series)).toEqual(['traub19soma-one', 'traub19NaDR-one']);
  expect(built.series['traub19soma-one'].spec).toEqual(built.series['traub19NaDR-one'].spec);
  expect(() => plan(['kam.h+n'], { models: ['kam.h+n'], sim: [STEADY, STEADY] })).toThrow(/二つ/);
});

test('a bench measures the original and every model on each of its series', () => {
  const built = plan(['kam.h+n'], {
    models: ['kam.h+n'],
    bench: { series: [STEADY], cells: [1024], ncu: false },
  });
  expect(built.benches.map(b => b.name)).toEqual([`original@${STEADY}`, `kam.h+n@${STEADY}`]);
  const missing = { series: ['nowhere'], cells: [1024] as [number], ncu: false };
  expect(() => plan(['kam.h+n'], { models: ['kam.h+n'], bench: missing })).toThrow();
});

test("a learner names its training data by net key and current call, learns on the net key's replaced compartments, and KAM has none", () => {
  const catalog = catalogOf(
    'test',
    [
      'kam.h+n',
      `pca-sindy${F}.h+n`,
      'pca-sindy-fit-traub1-train(duration=9000).h+n',
      'pca-sindy-fit-traub19NaDR-train(duration=9000).h+n',
      'pca-sindy-fit-traub19c07soma-train(duration=9000).h+n',
    ],
    LEARNERS,
    CURRENTS,
    NETS,
  );
  expect(catalog.map(m => m.method)).toEqual([
    'kam',
    `pca-sindy${F}`,
    'pca-sindy-fit-traub1-train(duration=9000)',
    'pca-sindy-fit-traub19NaDR-train(duration=9000)',
    'pca-sindy-fit-traub19c07soma-train(duration=9000)',
  ]);
  const of = (method: string) => catalog.find(m => m.method === method)!.config;
  expect(of(`pca-sindy${F}`).train_comps).toEqual(['soma']);
  expect(of('pca-sindy-fit-traub19NaDR-train(duration=9000)').train_comps).toEqual([
    'c05',
    'c07',
    'soma',
    'c09',
    'c11',
  ]);
  expect(of('pca-sindy-fit-traub1-train(duration=9000)').data).toMatchObject({
    target: 'traub19',
    comps: ['soma'],
    stim: 'soma',
  });
  expect(of('pca-sindy-fit-traub19c07soma-train(duration=9000)').data?.comps).toEqual(['c07', 'soma']);
  expect(of('kam').data).toBeNull();
});

test('a GPU bench measures the original and the named models, or every model when none is named', () => {
  const series = [STEADY];
  const measured = (models?: string[]) =>
    plan(['kam.h+n', `pca-sindy${F}.h+n`], {
      models: ['kam.h+n', `pca-sindy${F}.h+n`],
      bench: { series, ...(models && { models }), cells: [4], ncu: false },
    }).benches.map(b => b.model);
  expect(measured()).toEqual([null, 'kam.h+n', `pca-sindy${F}.h+n`]);
  expect(measured(['kam.h+n'])).toEqual([null, 'kam.h+n']);
  expect(() => measured(['ae-sindy.h+n'])).toThrow(/ae-sindy/);
});
