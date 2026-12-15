import { expect, test } from 'bun:test';
import { groupings, inputOf, partOf, patched } from './base.ts';
import { build, catalogOf, plansOf } from './schema.ts';

/** 学習の段を組み、テストの段の実験を 1 つ組む。rows は宣言の models の行（モデルの名前）。 */
const plan = (rows: string[], setting: Record<string, unknown>) =>
  build('test', 't', { description: 'd', sim: [STEADY], ...setting } as never, catalogOf('test', rows), CURRENTS);

/** ここだけの電流の段と、それを引く系列の名前。 */
const CURRENTS = {
  one: { current_type: 'lin&steady', current_params: { duration: 300, silence_duration: 10 } },
  two: { current_type: 'lin&steady', current_params: { duration: 300, silence_duration: 10, value: [0, 5] } },
};
const STEADY = 'traub1-two-in.soma-sub.soma';

test('an experiment runs the product of its models, groupings and series', () => {
  const built = plan(
    ['kam.h+n', 'kam.a+c', 'pca-sindy-d2.h+n', 'pca-sindy-d2.a+c'],
    { models: ['kam.*', 'pca-sindy-d2.*'] },
  );
  expect(built.pairs.map(p => `${p.model}×${p.series}`)).toEqual([
    'kam.h+n×traub1-two-in.soma-sub.soma',
    'kam.a+c×traub1-two-in.soma-sub.soma',
    'pca-sindy-d2.h+n×traub1-two-in.soma-sub.soma',
    'pca-sindy-d2.a+c×traub1-two-in.soma-sub.soma',
  ]);
  expect(built.models.map(m => [m.method, m.grouping, m.config.groups[0].d])).toEqual([
    ['kam', 'h+n', 1],
    ['kam', 'a+c', 1],
    ['pca-sindy-d2', 'h+n', 2],
    ['pca-sindy-d2', 'a+c', 2],
  ]);
  expect(built.series[STEADY].sweep).toEqual({ param: 'value', values: [0, 5] });
  const single = plan(['pca-sindy.h+n'], { models: ['pca-sindy.h+n'], sim: ['traub1-one-in.soma-sub.soma'] });
  expect(single.series['traub1-one-in.soma-sub.soma'].sweep).toBeNull();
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
  const ude = partOf({ group: { compressor: 'ae', rhs: 'ude', rhs_params: { library_specs: null, epochs: 3 } } });
  expect(ude.group.rhs_params).toEqual({ epochs: 3 });
});

test('a model is built from its name, every setting shows in the name, and only the canonical name is accepted', () => {
  const [short] = catalogOf('test', ['pca-sindy-fit-traub19-train.duration=1000.seed=2-soma.h+n']);
  expect(short!.config.data).toMatchObject({ target: 'traub19', current_params: { duration: 1000, seed: 2 } });
  const [closure] = catalogOf('test', ['kam-closure.anchor=true.lr=0.0001.targets=c05+c07+soma+c09+c11.h+n']);
  expect(closure!.config.groups[0]).toMatchObject({ compressor: 'kam', rhs: 'closure', rhs_params: { anchor: true, lr: 0.0001, targets: ['c05', 'c07', 'soma', 'c09', 'c11'] } });
  const [one] = catalogOf('test', ['pca-closure.targets=soma+.h+n']);
  expect(one!.config.groups[0]!.rhs_params.targets).toEqual(['soma']);
  expect(catalogOf('test', ['pca-galerkin.projection=current.h+n'])[0]!.config.groups[0]!.rhs_params).toEqual({ projection: 'current' });
  expect(catalogOf('test', ['kam.{h,n,a}']).map(m => m.grouping)).toEqual(groupings(['h', 'n', 'a']));
  // 中身が同じでも、名前の順や書き方が違えば落ちる
  expect(() => catalogOf('test', ['kam-closure.lr=0.0001.anchor=true.h+n'])).toThrow(/中身から付く名前/);
  expect(() => catalogOf('test', ['kam-fit-traub1-soma.h+n'])).toThrow(/中身から付く名前/);
  expect(() => catalogOf('test', ['pca-sindy-fit-traub19-soma.h+n'])).toThrow(/中身から付く名前/);
  expect(() => catalogOf('test', ['kam.h+n', 'kam.h+n'])).toThrow(/二つ/);
});

test('a diff may only write what the sent shape has, and errors name where they come from', () => {
  expect(() => partOf({ grop: { d: 2 } }, [], 'ここ：', 'x')).toThrow(/^ここ：学習器 x に差分/);
  expect(() => partOf({ group: { compresor: 'ae' } })).toThrow();
  expect(() => partOf({}, [{ input: { spec: { traget: 'traub' } } }])).toThrow();
  // resolve が埋める欄（基準で null）は差分で書けない
  expect(() => partOf({ group: { gates: ['H'] } })).toThrow();
  expect(() => partOf({ cell: 'Traub' })).toThrow();
  expect(() => partOf({}, [{ model: { replace_targets: ['c05'] } }])).toThrow(/sim\.fit\.json/);
  expect(inputOf('traub1-one-in.soma-sub.soma', CURRENTS).series.spec.current_params).toEqual({ duration: 300, silence_duration: 10 });
});

test('the declaration file lists whole experiments with a description in the written order, and anything else is refused', () => {
  const doc = (experiments: unknown, models: unknown = ['kam.h+n'], currents: unknown = { two: CURRENTS.two }) => [{ description: 'test' }, { currents, models, experiments }];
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
    doc({ e: one }, ['kam.h+n', 'kam.a+c']),
    doc({ e: one }, [{ model: {}, groupings: ['h+n'] }]),
    [{ description: 'test' }, { models: ['kam.h+n'], experiments: { e: one } }],
    doc({ e: one }, ['kam.h+n'], { two: CURRENTS.two, idle: CURRENTS.one }),
    doc({ e: one }, ['kam.h+n'], { two: CURRENTS.two, same: CURRENTS.two }),
    doc({ e: one }, ['kam.h+n'], { two: { ...CURRENTS.two, current_params: { value: [0, 0] } } }),
    doc({ e: { ...one, sim: [{ sweep: { value: [0] } }] } }),
    [{ description: 'x', extra: 1 }, { currents: { two: CURRENTS.two }, models: ['kam.h+n'], experiments: { e: one } }],
  ];
  for (const w of wrong) expect(() => plansOf(w)).toThrow();
});

test('series that differ only in what they replace share the current, and series names are unique', () => {
  const built = plan(['kam.h+n'], {
    models: ['kam.h+n'],
    sim: ['traub19-one-in.soma-sub.soma', 'traub19-one-in.soma-sub.c05+c07+soma+c09+c11'],
  });
  expect(Object.keys(built.series)).toEqual(['traub19-one-in.soma-sub.soma', 'traub19-one-in.soma-sub.c05+c07+soma+c09+c11']);
  expect(built.series['traub19-one-in.soma-sub.soma'].spec).toEqual(built.series['traub19-one-in.soma-sub.c05+c07+soma+c09+c11'].spec);
  expect(() => plan(['kam.h+n'], { models: ['kam.h+n'], sim: [STEADY, STEADY] })).toThrow(/二つ/);
});

test('a bench measures the original and every model on each of its series', () => {
  const built = plan(['kam.h+n'], {
    models: ['kam.h+n'],
    bench: { series: [STEADY], cells: [1024], ncu: false },
  });
  expect(built.benches.map(b => b.name)).toEqual([
    `original@${STEADY}`,
    `kam.h+n@${STEADY}`,
  ]);
  const missing = { series: ['nowhere'], cells: [1024] as [number], ncu: false };
  expect(() => plan(['kam.h+n'], { models: ['kam.h+n'], bench: missing })).toThrow();
});

test('a learner trained on other data is named by its net, current and compartment', () => {
  const catalog = catalogOf('test', [
    'kam.h+n',
    'pca-sindy.h+n',
    'pca-sindy-fit-traub1-soma.h+n',
    'pca-sindy-fit-traub19-c07.h+n',
    'pca-sindy-fit-traub19.c07+soma-soma.h+n',
  ]);
  expect(catalog.map(m => m.method)).toEqual([
    'kam',
    'pca-sindy',
    'pca-sindy-fit-traub1-soma',
    'pca-sindy-fit-traub19-c07',
    'pca-sindy-fit-traub19.c07+soma-soma',
  ]);
  expect(catalog.find(m => m.method === 'pca-sindy-fit-traub19-c07')!.config.train_comp).toBe('c07');
  expect(catalog.find(m => m.method === 'pca-sindy-fit-traub1-soma')!.config.data.target).toBe('traub1');
  expect(catalog.find(m => m.method === 'pca-sindy-fit-traub19.c07+soma-soma')!.config.data.comps).toEqual(['c07', 'soma']);
});

test('a GPU bench measures the original and the named models, or every model when none is named', () => {
  const series = [STEADY];
  const measured = (models?: string[]) =>
    plan(
      ['kam.h+n', 'pca-sindy.h+n'],
      { models: ['kam.h+n', 'pca-sindy.h+n'], bench: { series, ...(models && { models }), cells: [4], ncu: false } },
    ).benches.map(b => b.model);
  expect(measured()).toEqual([null, 'kam.h+n', 'pca-sindy.h+n']);
  expect(measured(['kam.h+n'])).toEqual([null, 'kam.h+n']);
  expect(() => measured(['ae-sindy.h+n'])).toThrow(/ae-sindy/);
});
