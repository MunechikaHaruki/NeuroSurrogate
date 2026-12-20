import { expect, test } from 'bun:test';
import { fnsOf, groupings, inputOf, modelOf, partOf, patched } from './base.ts';
import { build, plansOf } from './schema.ts';

/** ここだけのモデルの関数の表（宣言の models と同じ書き方）。 */
const MODEL_TABLE = {
  'kam(grouping)': { cell: 'Traub', form: 'hybrid', grouping: '$grouping', compressor: 'kam', d: 1, rhs: 'kam' },
  'sindy(net, grouping)': {
    cell: 'Traub',
    form: 'hybrid',
    grouping: '$grouping',
    compressor: 'pca',
    d: 1,
    rhs: 'sindy',
    fit: { net: '$net', current: 'train(duration=9000)' },
  },
  'sindy2(grouping)': {
    cell: 'Traub',
    form: 'hybrid',
    grouping: '$grouping',
    compressor: 'pca',
    d: 2,
    rhs: 'sindy',
    fit: { net: 'traub19soma', current: 'train(duration=9000)' },
  },
  'short(duration, seed)': {
    cell: 'Traub',
    form: 'hybrid',
    grouping: 'h+n',
    compressor: 'pca',
    d: 1,
    rhs: 'sindy',
    fit: { net: 'traub19soma', current: 'train-seed(duration=$duration,seed=$seed)' },
  },
  'closure(compressor, anchor)': {
    cell: 'Traub',
    form: 'hybrid',
    grouping: 'h+n',
    compressor: '$compressor',
    d: 1,
    rhs: 'closure',
    rhs_params: { anchor: '$anchor' },
    fit: { net: 'traub19soma', current: 'train(duration=9000)' },
  },
  'galerkin(projection)': {
    cell: 'Traub',
    form: 'hybrid',
    grouping: 'h+n',
    compressor: 'pca',
    d: 1,
    rhs: 'galerkin',
    rhs_params: { projection: '$projection' },
    fit: { net: 'traub19soma', current: 'train(duration=9000)' },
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
};
/** partOf に直に渡す学習の電流と、モデルの細胞と形。 */
const TRAIN = {
  input: { spec: { target: 'traub19', current_type: 'train', dt: 0.01, current_params: { duration: 9000 } } },
};
const MODEL = { cell: 'Traub', form: 'hybrid' };
const MODELS = fnsOf(MODEL_TABLE, 'test');
const CURRENTS = fnsOf(CURRENT_TABLE, 'test');
const STEADY = 'traub1-steady(value=0+5)';
/** 19 区画の soma で学ぶ PCA と SINDy の群 h+n。 */
const SINDY = 'sindy(net=traub19soma,grouping=h+n)';

/** 実験を 1 つ組む。models はモデルの関数の呼び出しの並び。 */
const plan = (setting: Record<string, unknown>) =>
  build('test', 't', { description: 'd', sim: [STEADY], ...setting } as never, MODELS, CURRENTS, NETS);
/** モデルの関数の呼び出しを値にする。 */
const model = (call: string) => modelOf(call, MODELS, CURRENTS, NETS, 'test：');

test('an experiment runs the product of its models and series', () => {
  const built = plan({
    models: ['kam(grouping=h+n)', 'kam(grouping=a+c)', 'sindy2(grouping=h+n)', 'sindy2(grouping=a+c)'],
  });
  expect(built.pairs.map(p => `${p.model}×${p.series}`)).toEqual([
    `kam(grouping=h+n)×${STEADY}`,
    `kam(grouping=a+c)×${STEADY}`,
    `sindy2(grouping=h+n)×${STEADY}`,
    `sindy2(grouping=a+c)×${STEADY}`,
  ]);
  // method は呼び出しから群分けの引数を除いたもの
  expect(built.models.map(m => [m.method, m.grouping, m.config.groups[0].d])).toEqual([
    ['kam', 'h+n', 1],
    ['kam', 'a+c', 1],
    ['sindy2', 'h+n', 2],
    ['sindy2', 'a+c', 2],
  ]);
  expect(built.series[STEADY].sweep).toEqual({ param: 'value', values: [0, 5] });
  const single = plan({ models: [SINDY], sim: ['traub1-one'] });
  expect(single.series['traub1-one'].sweep).toBeNull();
  expect(single.models[0]!.method).toBe('sindy(net=traub19soma)');
  expect(model('closure(compressor=kam,anchor=true)').method).toBe('closure(compressor=kam,anchor=true)');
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

test('a model is a call of a model function: every argument written in order, and only the canonical writing is accepted', () => {
  // 本体の文の中の $ も呼び出しの値に置き換わる（教師電流の呼び出し）
  expect(model('short(duration=1000,seed=2)').config.data).toMatchObject({
    target: 'traub19',
    current_params: { duration: 1000, seed: 2 },
  });
  expect(model('closure(compressor=kam,anchor=true)').config.groups[0]).toMatchObject({
    compressor: 'kam',
    rhs: 'closure',
    rhs_params: { anchor: true },
  });
  expect(model('galerkin(projection=current)').config.groups[0]!.rhs_params).toEqual({ projection: 'current' });
  expect(model('kam(grouping=h+n_a+c)').config.groups.map(g => g.gates)).toEqual([
    ['H', 'N'],
    ['A', 'C'],
  ]);
  // 引数の順・省略・余り・無い関数は落ちる
  expect(() => model('closure(anchor=true,compressor=kam)')).toThrow(/順に全部/);
  expect(() => model('closure(compressor=kam)')).toThrow(/順に全部/);
  expect(() => model('kam(grouping=h+n,anchor=true)')).toThrow(/順に全部/);
  // 古い書き方（. で引数をつなぐ、名前の後ろに群分けや学習データ）や空白の入った呼び出しは落ちる
  expect(() => model('closure.compressor=kam.anchor=true')).toThrow(/でない/);
  expect(() => model('kam.h+n')).toThrow(/でない/);
  expect(() => model('closure(compressor=kam, anchor=true)')).toThrow();
  expect(() => model('nothing')).toThrow(/関数 nothing が無い/);
  // 学習データのネットの鍵と教師電流は表にあるものだけ
  expect(() => model('sindy(net=nowhere,grouping=h+n)')).toThrow(/nets に無い/);
  // 関数の鍵と本体の $ が合わなければ落ちる（文の中の $ も数える）
  expect(() => fnsOf({ 'f(a)': { compressor: 'pca' } }, 'test')).toThrow(/引数と本体/);
  expect(() => fnsOf({ f: { compressor: '$a' } }, 'test')).toThrow(/引数と本体/);
  expect(() => fnsOf({ f: { fit: { current: 'train(duration=$a)' } } }, 'test')).toThrow(/引数と本体/);
});

test("a learned model has training data and KAM has none, and a model learns on its net key's replaced compartments", () => {
  const kam = (body: Record<string, unknown>) =>
    modelOf('k', fnsOf({ k: { ...MODEL_TABLE['kam(grouping)'], grouping: 'h+n', ...body } }, 'test'), CURRENTS, NETS);
  expect(() => kam({ fit: { net: 'traub19soma', current: 'train(duration=9000)' } })).toThrow(/KAM/);
  const learned = (body: Record<string, unknown>) =>
    modelOf(
      's',
      fnsOf({ s: { ...MODEL_TABLE['sindy2(grouping)'], grouping: 'h+n', ...body } }, 'test'),
      CURRENTS,
      NETS,
    );
  expect(() => learned({ fit: undefined })).toThrow(/学習データ/);
  expect(model(SINDY).config.train_comps).toEqual(['soma']);
  expect(model('sindy(net=traub19NaDR,grouping=h+n)').config.train_comps).toEqual(['c05', 'c07', 'soma', 'c09', 'c11']);
  expect(model('sindy(net=traub1,grouping=h+n)').config.data).toMatchObject({
    target: 'traub19',
    comps: ['soma'],
    stim: 'soma',
  });
  expect(model('sindy(net=traub19c07soma,grouping=h+n)').config.data?.comps).toEqual(['c07', 'soma']);
  expect(model('sindy(net=traub19c07soma,grouping=h+n)').fit).toBe('traub19c07soma-train(duration=9000)');
  expect(model('kam(grouping=h+n)').config.data).toBeNull();
  expect(model('kam(grouping=h+n)').fit).toBeNull();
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
    models: unknown = { 'kam(grouping)': MODEL_TABLE['kam(grouping)'] },
    currents: unknown = { 'steady(value)': CURRENT_TABLE['steady(value)'] },
    nets: unknown = { traub1: NETS.traub1 },
  ) => [{ description: 'test' }, { nets, currents, models, experiments }];
  const one = { description: 'd', models: ['kam(grouping=h+n)'], sim: [STEADY] };
  expect(plansOf(doc({ b: one, a: one })).map(p => [p.id, p.description])).toEqual([
    ['b', 'd'],
    ['a', 'd'],
  ]);
  // 部品の並びのモデルの中だけで呼ぶ関数も、呼ばれていると数える
  const layered = { 'kam(grouping)': MODEL_TABLE['kam(grouping)'], cells: [{ model: 'kam(grouping=h+n)', net: 'traub1' }] };
  expect(plansOf(doc({ e: { ...one, models: ['cells'] } }, layered)).map(p => p.id)).toEqual(['e']);
  const wrong = [
    doc({}),
    doc({ e: { models: ['kam(grouping=h+n)'], sim: [STEADY] } }),
    doc({ e: { ...one, description: '発火は 3 回' } }),
    doc({ e: { description: 'd', models: ['kam(grouping=h+n)'] } }),
    doc({ e: { ...one, part: {} } }),
    doc({ e: { ...one, models: ['sindy(net=traub1,grouping=h+n)'] } }),
    doc({ e: { ...one, models: ['kam(grouping=h+n)', 'kam(grouping=h+n)'] } }),
    // どの実験も呼ばないモデルの関数・電流の関数・ネットの鍵は落ちる
    doc(
      { e: one },
      { 'kam(grouping)': MODEL_TABLE['kam(grouping)'], 'sindy2(grouping)': MODEL_TABLE['sindy2(grouping)'] },
    ),
    doc({ e: one }, undefined, { ...CURRENT_TABLE }),
    doc({ e: one }, undefined, undefined, { traub1: NETS.traub1, traub19soma: NETS.traub19soma }),
    doc({ e: one }, undefined, undefined, { 'traub-1': NETS.traub1 }),
    // 中身の同じモデルを二つの呼び出しで書くと落ちる
    doc(
      { e: { ...one, models: ['kam(grouping=h+n)', 'k'] } },
      { 'kam(grouping)': MODEL_TABLE['kam(grouping)'], k: { ...MODEL_TABLE['kam(grouping)'], grouping: 'h+n' } },
    ),
    // 学習器の段 learners と、名前の並びの models は無い
    [
      { description: 'test' },
      { nets: { traub1: NETS.traub1 }, currents: {}, learners: {}, models: ['kam.h+n'], experiments: { e: one } },
    ],
    doc({ e: { ...one, sim: ['traub1-steady(value=0+0)'] } }),
    doc({ e: { ...one, sim: ['traub1-steady(value=0)', 'traub1-steady(value=0,duration=1)'] } }),
    doc({ e: { ...one, sim: [{ sweep: { value: [0] } }] } }),
    [
      { description: 'x', extra: 1 },
      { nets: { traub1: NETS.traub1 }, currents: CURRENT_TABLE, models: MODEL_TABLE, experiments: { e: one } },
    ],
  ];
  for (const w of wrong) expect(() => plansOf(w)).toThrow();
});

test('a model whose body lists parts puts the groups of each part on its own compartments, and learns each part there', () => {
  const table = {
    ...MODEL_TABLE,
    cells: [{ model: 'kam(grouping=h+n+c)', net: 'traub19soma' }, { model: 'kam(grouping=h+n)', net: 'traub1' }],
    'learned(grouping)': [{ model: 'sindy(net=traub19soma,grouping=$grouping)' }, { model: 'sindy(net=traub19NaDR,grouping=h+n)' }],
  };
  const models = fnsOf(table, 'test');
  const kam = modelOf('cells', models, CURRENTS, NETS);
  expect(kam.config.groups.map(g => [g.gates, g.comps])).toEqual([
    [['H', 'N', 'C'], ['soma']],
    [['H', 'N'], ['soma']],
  ]);
  expect(kam.nets).toEqual(['traub19soma', 'traub1']);
  expect(kam.fit).toBeNull();
  const learned = modelOf('learned(grouping=a+c)', models, CURRENTS, NETS);
  expect(learned.config.groups.map(g => g.comps)).toEqual([['soma'], ['c05', 'c07', 'soma', 'c09', 'c11']]);
  expect(learned.config.train_comps).toEqual(['soma', 'c05', 'c07', 'c09', 'c11']);
  expect(learned.method).toBe('learned(grouping=a+c)');
  const wrong = (layers: unknown) => () => modelOf('w', fnsOf({ ...MODEL_TABLE, w: layers }, 'test'), CURRENTS, NETS);
  // 学習しない部品は当てる区画のネットを書き、学習する部品は学習データのネットに当たる
  expect(wrong([{ model: 'kam(grouping=h+n)' }])).toThrow(/net/);
  expect(wrong([{ model: 'sindy(net=traub19soma,grouping=h+n)', net: 'traub1' }])).toThrow(/net は書かない/);
  // 学習の入力は部品でそろえる
  expect(wrong([{ model: 'sindy(net=traub19soma,grouping=h+n)' }, { model: 'short(duration=1000,seed=1)' }])).toThrow(/そろわない/);
});

test('a function whose body is a call binds some arguments, and resolves to the body of the call it binds', () => {
  const currents = fnsOf({ ...CURRENT_TABLE, train9k: 'train(duration=9000)' }, 'test');
  const models = fnsOf(
    { 'sindy(teacher, grouping)': { ...MODEL_TABLE['sindy(net, grouping)'], fit: { net: 'traub19soma', current: '$teacher' } } },
    'test',
  );
  const m = modelOf('sindy(teacher=train9k,grouping=h+n)', models, currents, NETS);
  expect(m.fit).toBe('traub19soma-train9k');
  expect(m.method).toBe('sindy(teacher=train9k)');
  expect(m.config.data).toMatchObject({ current_type: 'train', current_params: { duration: 9000 } });
  expect(inputOf('traub1-train9k', NETS, currents).series.spec.current_params).toEqual({ duration: 9000 });
  expect(() => fnsOf({ ...CURRENT_TABLE, bad: 'train(duration=$d)' }, 'test')).toThrow(/引数と本体/);

  const doc = (sim: string[], currentTable: unknown) => [
    { description: 'test' },
    {
      nets: { traub1: NETS.traub1 },
      currents: currentTable,
      models: { 'kam(grouping)': MODEL_TABLE['kam(grouping)'] },
      experiments: { e: { description: 'd', models: ['kam(grouping=h+n)'], sim } },
    },
  ];
  const table = { 'train(duration)': CURRENT_TABLE['train(duration)'], train9k: 'train(duration=9000)' };
  // 束ねた電流だけを引けば、束ねられた関数も使ったことになる
  expect(plansOf(doc(['traub1-train9k'], table))).toHaveLength(1);
  // 同じ中身の電流を、束ねた名前と元の呼び出しの両方で引くと落ちる
  expect(() => plansOf(doc(['traub1-train9k', 'traub1-train(duration=9000)'], table))).toThrow(/中身が同じ/);
});

test('series that differ only in what they replace share the current, and series names are unique', () => {
  const built = plan({ models: ['kam(grouping=h+n)'], sim: ['traub19soma-one', 'traub19NaDR-one'] });
  expect(Object.keys(built.series)).toEqual(['traub19soma-one', 'traub19NaDR-one']);
  expect(built.series['traub19soma-one'].spec).toEqual(built.series['traub19NaDR-one'].spec);
  expect(() => plan({ models: ['kam(grouping=h+n)'], sim: [STEADY, STEADY] })).toThrow(/二つ/);
});

test('a GPU bench measures the original and the named models, or every model when none is named', () => {
  const measured = (models?: string[]) =>
    plan({
      models: ['kam(grouping=h+n)', SINDY],
      bench: { series: [STEADY], ...(models && { models }), cells: [4], ncu: false },
    }).benches.map(b => b.model);
  expect(measured()).toEqual([null, 'kam(grouping=h+n)', SINDY]);
  expect(measured(['kam(grouping=h+n)'])).toEqual([null, 'kam(grouping=h+n)']);
  expect(() => measured(['nowhere'])).toThrow(/nowhere/);
  expect(
    plan({ models: ['kam(grouping=h+n)'], bench: { series: [STEADY], cells: [1024], ncu: false } }).benches.map(
      b => b.name,
    ),
  ).toEqual([`original@${STEADY}`, `kam(grouping=h+n)@${STEADY}`]);
  expect(() =>
    plan({ models: ['kam(grouping=h+n)'], bench: { series: ['nowhere'], cells: [1024], ncu: false } }),
  ).toThrow();
});
