import { expect, test } from 'bun:test';
import { TESTS, fnsOf, groupsOf, inputOf, learnerOf, modelFrom, partOf, trainSeries } from './schema/base.ts';
import { hashOf, inputKey } from '../../shared/hash.ts';
import { pointsOf } from '../../shared/spec.ts';
import { modelSpec, partSpec, resolved, stale, simSpec, trainKey } from './resolve.ts';
import { EXPERIMENTS, withTraining } from './schema/experiments.ts';
import { build } from './schema/schema.ts';

/** 宣言の models の 1 行と同じ書き方の、モデルの上書き。 */
const L = {
  kam: { cell: 'Traub', form: 'hybrid', parts: { group: { compressor: 'kam', d: 1, rhs: 'kam' } } },
  'pca-sindy': { cell: 'Traub', form: 'hybrid', parts: { group: { compressor: 'pca', d: 1, rhs: 'sindy' }, train_comps: ['soma'] } },
  'pca-sindy-d2': { cell: 'Traub', form: 'hybrid', parts: { group: { compressor: 'pca', d: 2, rhs: 'sindy' }, train_comps: ['soma'] } },
  'ae-sindy': { cell: 'Traub', form: 'hybrid', parts: { group: { compressor: 'ae', d: 1, rhs: 'sindy' }, train_comps: ['soma'] } },
};
/** 学習の電流（19 区画に学習電流）。 */
const TRAIN = { input: { spec: { target: 'traub19', current_type: 'train', dt: 0.01, current_params: { duration: 9000 } } } };
/** 学習器を組む。KAM は学習データを持たない。 */
const learner = (name: keyof typeof L) => learnerOf(L[name], name === 'kam' ? [] : [TRAIN]);
/** ここだけのネットの表。 */
const NETS = {
  traub1: { target: 'traub19', comps: ['soma'] as [string], stim: 'soma', replace_targets: ['soma'] as [string] },
  traub19soma: { target: 'traub19', stim: 'soma', replace_targets: ['soma'] as [string] },
  traub19somac00: { target: 'traub19', stim: 'soma', replace_targets: ['soma', 'c00'] as [string, ...string[]] },
  traub19c07soma: { target: 'traub19', comps: ['c07', 'soma'] as [string, ...string[]], stim: 'soma', replace_targets: ['c07', 'soma'] as [string, ...string[]] },
  traub19c05: { target: 'traub19', stim: 'c05', replace_targets: ['soma'] as [string] },
  traub19c07out: { target: 'traub19', comps: ['c07'] as [string], stim: 'soma', replace_targets: ['c07'] as [string] },
};

/** ここだけの小さな実験 x（学習の系列を足す前）。特定の動きはこれで確かめ、宣言（EXPERIMENTS）は全部の実験に共通の規則だけに使う（宣言の条件を変えても落ちないように）。 */
const STEADY = 'traub1-two';
/** ここだけの関数の表。 */
const CURRENTS = fnsOf(
  {
    one: { current_type: 'lin&steady', current_params: { duration: 300, silence_duration: 10 }, dt: 0.01 },
    two: { current_type: 'lin&steady', current_params: { duration: 300, silence_duration: 10, value: [0, 10] }, dt: 0.01 },
    'train(duration)': { current_type: 'train', current_params: { duration: '$duration' }, dt: 0.01 },
  },
  'resolve.test',
);
/** ここだけのモデルの関数の表。 */
const MODELS = fnsOf(
  {
    kam: { cell: 'Traub', form: 'hybrid', grouping: 'h+n', compressor: 'kam', d: 1, rhs: 'kam' },
    'pca-sindy': {
      cell: 'Traub',
      form: 'hybrid',
      grouping: 'h+n',
      compressor: 'pca',
      d: 1,
      rhs: 'sindy',
      fit: { net: 'traub19soma', current: 'train(duration=9000)' },
    },
  },
  'resolve.test',
);
const SMALL = build(
  'resolve.test',
  'x',
  { description: 'd', models: ['kam', 'pca-sindy'], sim: [STEADY], bench: { series: [STEADY], cells: [4], ncu: false } },
  MODELS,
  CURRENTS,
  NETS,
);

test('the model hash does not depend on the order the config was written in', () => {
  const train = TESTS._test_hh_sindy;
  const { config } = train;
  const reordered = {
    train_comps: config.train_comps,
    groups: config.groups,
    data: config.data,
    form: config.form,
    cell: config.cell,
  };
  expect(hashOf(modelSpec({ name: train.name, config: reordered }))).toBe(hashOf(modelSpec(train)));
});

test('a learner is shared by every model that has its group, whatever the other groups are', () => {
  const alone = modelFrom('pca-sindy.h+n', learner('pca-sindy'), 'h+n');
  const paired = modelFrom('pca-sindy.h+n_a+c', learner('pca-sindy'), 'h+n_a+c');
  expect(hashOf(partSpec(paired, paired.config.groups[0]))).toBe(hashOf(partSpec(alone, alone.config.groups[0])));
  const model = modelSpec(paired);
  if (model.kind !== 'model') throw new Error('model でない');
  expect(model.parts).toHaveLength(2);
});

test('a KAM group is a learner with no training input, shared by every model that has the same group, and KAM is not mixed with trained learners', () => {
  const kam = modelFrom('kam.h+n_a+c', learner('kam'), 'h+n_a+c');
  const model = modelSpec(kam);
  if (model.kind !== 'model') throw new Error('model でない');
  expect(model.parts).toHaveLength(2);
  const part = partSpec(kam, kam.config.groups[0]);
  if (part.kind !== 'part') throw new Error('part でない');
  expect([part.input, part.train_comps, part.device]).toEqual([undefined, undefined, 'cpu']);
  const alone = modelFrom('kam.h+n', learner('kam'), 'h+n');
  expect(hashOf(partSpec(alone, alone.config.groups[0]))).toBe(hashOf(part));
  expect(Object.keys(resolved(withTraining(SMALL))).some(path => path.startsWith('x/parts/kam.'))).toBe(true);
  const mixed = {
    ...kam,
    config: {
      ...kam.config,
      groups: [kam.config.groups[0], { ...kam.config.groups[1], compressor: 'pca' as const, rhs: 'sindy' as const }],
    },
  };
  expect(() => modelSpec(mixed)).toThrow();
});

test('the training data is the original run of a training series the experiment runs, and no model is run on it', () => {
  for (const plan of EXPERIMENTS) {
    const files = resolved(plan);
    const originals = new Map<string, string>();
    for (const [path, spec] of Object.entries(files))
      if (spec.kind === 'sim' && spec.model === null) originals.set(inputKey(spec), path);
    for (const m of plan.models) {
      if (!m.config.data) continue;
      const original = originals.get(trainKey(m));
      expect(original, `${plan.id} の ${m.name} の学習の入力を回さない`).toBeDefined();
      expect(files[original!.replace('/original/', `/${m.name}/`)]).toBeUndefined();
    }
  }
});

test('an experiment holds one file per distinct learner', () => {
  for (const plan of EXPERIMENTS) {
    const files = Object.entries(resolved(plan));
    const hashes = files.filter(([path]) => path.startsWith(`${plan.id}/parts/`)).map(([, spec]) => hashOf(spec));
    expect(new Set(hashes).size, `${plan.id} の parts/ に同じ中身のファイルがある`).toBe(hashes.length);
  }
});

test('series that differ only in what they replace send the same input', () => {
  const soma = inputOf('traub19soma-one', NETS, CURRENTS).series;
  const all = inputOf('traub19somac00-one', NETS, CURRENTS).series;
  const [a, b] = [soma, all].map(s => simSpec(pointsOf(s)[0].input, s.replace_targets, 't'));
  if (a.kind !== 'sim' || b.kind !== 'sim') throw new Error('sim でない');
  expect(a.input).toEqual(b.input);
  expect(a.model).not.toEqual(b.model);
});

test('a sweep opens into one input per value, named <param>=<value>, and a series without one is the single point', () => {
  const swept = inputOf(STEADY, NETS, CURRENTS).series;
  expect(pointsOf(swept).map(p => [p.name, p.input.spec.current_params.value])).toEqual([
    ['value=0', 0],
    ['value=10', 10],
  ]);
  expect(pointsOf(inputOf('traub1-one', NETS, CURRENTS).series).map(p => p.name)).toEqual(['single']);
  const paths = Object.keys(resolved(withTraining(SMALL)));
  expect(paths.filter(p => p.includes(`/sim/${STEADY}/original/`))).toEqual([
    `x/sim/${STEADY}/original/value=0.json`,
    `x/sim/${STEADY}/original/value=10.json`,
  ]);
  expect(() => partOf({ sweep: { value: [0] } })).toThrow();
});

test('a GPU bench assigns the points of its series to the cells in the declared order', () => {
  const plan = withTraining(SMALL);
  const bench = resolved(plan)[`x/bench/original@${STEADY}.json`];
  if (bench?.kind !== 'bench') throw new Error('bench でない');
  expect(bench.inputs).toEqual(pointsOf(plan.series[STEADY]).map(p => p.input));
});

test('a series with a point equal to a training input is refused', () => {
  const train = trainSeries(SMALL.models[1]!.config);
  const { duration, ...rest } = train.spec.current_params;
  const clash = { ...train, spec: { ...train.spec, current_params: rest }, sweep: { param: 'duration', values: [duration] } };
  expect(() => withTraining({ ...SMALL, series: { ...SMALL.series, clash } })).toThrow(/学習の入力と同じ/);
});

test('a model lays one learner over each group of a grouping', () => {
  expect(groupsOf('h+n_a+c')).toEqual([
    ['H', 'N'],
    ['A', 'C'],
  ]);
  const kam = modelFrom('kam.h+n_a+c', learner('kam'), 'h+n_a+c').config;
  expect(kam.groups.map(g => [g.gates, g.compressor, g.rhs, g.d])).toEqual([
    [['H', 'N'], 'kam', 'kam', 1],
    [['A', 'C'], 'kam', 'kam', 1],
  ]);
  expect(
    modelFrom('pca-sindy.h+n', learner('pca-sindy'), 'h+n').config.groups[0].rhs_params.library_specs?.length,
  ).toBeGreaterThan(0);
  const pca = modelFrom('pca-sindy.h+n', learner('pca-sindy'), 'h+n');
  const ae = modelFrom('ae-sindy.h+n', learner('ae-sindy'), 'h+n');
  expect(hashOf(modelSpec(pca))).not.toBe(hashOf(modelSpec(ae)));
  expect([
    partSpec(ae, ae.config.groups[0]).device,
    partSpec(TESTS._test_hh_ae, TESTS._test_hh_ae.config.groups[0]).device,
  ]).toEqual(['gpu', 'cpu']);
  expect(modelFrom('d2', learner('pca-sindy-d2'), 'h+n').config.groups[0].d).toBe(2);
  expect(() => partOf({ group: { d: 'two' } })).toThrow();
  expect(() => groupsOf('h+n_a')).toThrow();
});

test("a learner's compressor and right-hand side must fit together", () => {
  expect(() => learnerOf({ cell: 'Traub', form: 'hybrid', parts: { group: { compressor: 'kam', d: 1, rhs: 'sindy' } } }, [TRAIN])).toThrow(/KAM/);
  expect(() => learnerOf({ cell: 'Traub', form: 'hybrid', parts: { group: { compressor: 'kam', d: 1, rhs: 'kam', rhs_params: { library_specs: [{ type: 'basis' }] } } } })).toThrow(/項ライブラリ/);
  expect(() => learnerOf({ cell: 'Traub', form: 'hybrid', parts: { group: { compressor: 'pca', d: 1, rhs: 'ude' } } }, [TRAIN])).toThrow(/UDE/);
  expect(() => learnerOf(L['pca-sindy'], [])).toThrow(/学習データ/);
  expect(() => learnerOf(L.kam, [TRAIN])).toThrow(/KAM は学習しない/);
  // 学習に使う区画は学習データのネットだけが決め、補正の合わせる区画を別に書くと落ちる
  expect(() => learnerOf({ cell: 'Traub', form: 'hybrid', parts: { group: { compressor: 'pca', d: 1, rhs: 'closure', rhs_params: { targets: ['soma'] } }, train_comps: ['soma'] } }, [TRAIN])).toThrow(/targets は書けない/);
});

test('a series is built from its name: a net key (net, the compartments it cuts out, where it injects and what it replaces) and a current from the current table', () => {
  const cut = inputOf('traub19c07soma-one', NETS, CURRENTS).series;
  expect(cut.spec).toMatchObject({ target: 'traub19', comps: ['c07', 'soma'], stim: 'soma', current_type: 'lin&steady', dt: 0.01 });
  expect(cut.replace_targets).toEqual(['c07', 'soma']);
  expect(inputOf('traub19c05-one', NETS, CURRENTS).series.spec.stim).toBe('c05');
  expect(() => inputOf('traub19c07out-one', NETS, CURRENTS)).toThrow(/comps に入れていない/);
  expect(() => inputOf('traub19soma-three', NETS, CURRENTS)).toThrow(/関数 three が無い/);
  expect(() => inputOf('traub19soma-one(duration=100)', NETS, CURRENTS)).toThrow();
  expect(() => inputOf('nowhere-one', NETS, CURRENTS)).toThrow(/nets に無い/);
  // 学習の系列は fit. を頭に付け、学習器の名前の学習データ（ネットと電流の関数の呼び出し）を持つ。KAM は学習の系列を持たない
  expect(Object.keys(withTraining(SMALL).series)[0]).toBe('fit.traub19soma-train(duration=9000)');
});

test('resolved/ holds exactly the spec.json files the declarations send, so a change to them shows in the diff', () => {
  expect(stale(), 'resolved/ が宣言と違う（bun local/cli.ts write で書き直す）').toEqual([]);
});
