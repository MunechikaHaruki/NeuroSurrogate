import { expect, test } from 'bun:test';
import { hashOf, inputKey } from '../../shared/hash.ts';
import { pointsOf } from '../../shared/spec.ts';
import { EXPERIMENTS, type Experiment } from './config/experiments.ts';
import { alone, into, steady, trainFor } from './config/inputs.ts';
import { STANDARD, kam, pcaSindy, shared } from './config/models.ts';
import { planOf } from './plan.ts';
import { modelSpec, partSpec, resolved, simSpec, stale } from './resolve.ts';

/** ここだけの小さな実験。特定の動きはこれで確かめ、宣言（EXPERIMENTS）は全部の実験に共通の約束だけに使う。 */
const SMALL: Experiment = {
  id: 'x',
  models: { kam: kam(STANDARD), pca: pcaSindy(shared('hn')) },
  inputs: { one: into('soma', steady([5])), two: into('soma', steady([0, 10])), cut: alone(steady([5])) },
  bench: { input: 'two', models: ['kam'], cells: [4], ncu: false },
};

test('the model hash does not depend on the order the config was written in', () => {
  const { cell, form, data, groups } = SMALL.models.pca!;
  expect(hashOf(modelSpec({ groups, data, form, cell }))).toBe(hashOf(modelSpec(SMALL.models.pca!)));
});

test('a learner is shared by every model that has the same group, whatever the other groups are', () => {
  const one = pcaSindy(shared('hn'));
  const two = pcaSindy(shared('hn ac'));
  expect(hashOf(partSpec(two, two.groups[0]!))).toBe(hashOf(partSpec(one, one.groups[0]!)));
});

test('a KAM learner names no training input, and a trained one learns on the compartments it is put on', () => {
  const { models } = SMALL;
  expect(partSpec(models.kam!, models.kam!.groups[0]!)).not.toHaveProperty('input');
  expect(partSpec(models.pca!, models.pca!.groups[0]!)).toMatchObject({ train_comps: models.pca!.groups[0]!.comps });
});

test('a model replaces only the compartments that the cell of the input has', () => {
  const files = resolved(planOf(SMALL));
  const targets = (path: string) => {
    const spec = files[path];
    if (spec?.kind !== 'sim') throw new Error(`${path} が sim でない`);
    return spec.model?.replace_targets.toSorted();
  };
  expect(targets('x/sim/one/kam/single.json')).toEqual(['c05', 'c07', 'c09', 'c11', 'soma']);
  expect(targets('x/sim/cut/kam/single.json')).toEqual(['soma']);
});

test('a sweep opens into one input per value, and a bench gives its points to the cells in order', () => {
  const plan = planOf(SMALL);
  const files = resolved(plan);
  expect(Object.keys(files).filter(p => p.startsWith('x/sim/two/original/'))).toEqual(['x/sim/two/original/value=0.json', 'x/sim/two/original/value=10.json']);
  const bench = files['x/bench/kam.json'];
  if (bench?.kind !== 'bench') throw new Error('bench でない');
  expect(bench.inputs).toEqual(pointsOf(plan.series.two!).map(p => p.input));
});

test('the training data is the original run of a training series the experiment runs, and no model is run on it', () => {
  for (const plan of EXPERIMENTS.map(planOf)) {
    const files = resolved(plan);
    const originals = new Map(Object.entries(files).flatMap(([path, spec]) => (spec.kind === 'sim' && spec.model === null ? [[inputKey(spec), path]] : [])));
    for (const { name, config } of plan.models) {
      if (!config.data) continue;
      const original = originals.get(inputKey(simSpec({ spec: config.data }, null)));
      expect(original, `${plan.id} の ${name} の学習の入力を回さない`).toBeDefined();
      expect(files[original!.replace('/original/', `/${name}/`)]).toBeUndefined();
    }
  }
});

test('a declaration that says the same thing twice, or names what it does not have, is refused', () => {
  const pca = SMALL.models.pca!;
  expect(() => planOf({ ...SMALL, models: { a: pca, b: pca } })).toThrow(/中身が同じ/);
  expect(() => planOf({ ...SMALL, inputs: { a: into('soma', steady([5])), b: into('soma', steady([5])) } })).toThrow(/中身が同じ/);
  expect(() => planOf({ ...SMALL, inputs: { a: { spec: trainFor(9000), sweep: null } } })).toThrow(/中身が同じ/);
  expect(() => planOf({ ...SMALL, models: { original: pca } })).toThrow(/名前/);
  expect(() => planOf({ ...SMALL, bench: { ...SMALL.bench!, models: ['nowhere'] } })).toThrow(/が無い/);
  expect(() => planOf({ ...SMALL, models: { a: pcaSindy([{ gates: 'rc', comps: ['c01'] }]) } })).toThrow(/置き換えない/);
});

test('the experiments have different ids', () => {
  const ids = EXPERIMENTS.map(e => e.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test('resolved/ holds exactly what the declaration sends, so a change to it shows in the diff', () => {
  expect(stale(), 'resolved/ が宣言と違う（bun local/cli.ts write で書き直す）').toEqual([]);
});
