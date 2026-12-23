import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { hashOf, inputKey } from '../shared/hash.ts';
import { FORMATS, type Plans, type Spec, pointsOf } from '../shared/spec.ts';
import type { ExperimentView, Experiments } from '../shared/api/experiments.ts';
import type { CompareReply } from '../shared/api/compare.ts';
import type { InputsReply } from '../shared/api/inputs.ts';
import type { TalkDeck, TalkReply, TalkSlide } from '../shared/api/talk.ts';
import type { Learner, ModelReply } from '../shared/api/model.ts';
import { seriesComparison } from './read/lib/comparison.ts';
import type { Context } from './read/lib/context.ts';
import { compare } from './read/compare.ts';
import { inputs } from './read/inputs.ts';
import { model } from './read/model.ts';
import { type RunFiles, type WaveMeta, runFiles } from './run/files.ts';
import { PROJECT, PYTHON, dirOf } from './run/places.ts';
import { server } from './serve.ts';

const runs = mkdtempSync(join(tmpdir(), 'runs-'));
const resolved = mkdtempSync(join(tmpdir(), 'resolved-'));
process.env.SINDY_RESOLVED = resolved;
const handle = server(runs);

const N = 1000;
const DT = 0.1;
const SIM = { target: 'hh', current_type: 'steady', dt: DT, current_params: { duration: N * DT } };
const GROUP = {
  gates: ['H'],
  compressor: 'pca' as const,
  d: 1,
  rhs: 'sindy' as const,
  compressor_params: {},
  rhs_params: {},
};
const INPUT = { spec: { ...SIM, stim: 'soma' } };
/** 系列 w：電流の amplitude を 2 と 10 に振る掃引。点ごとに入力 1 本の run になる。名前の順（amplitude=10 が先）と宣言の順が逆になる値にしてある。 */
const SWEPT = { ...INPUT, sweep: { param: 'amplitude', values: [2, 10] }, replace_targets: ['soma'] };
/** 系列 v：amplitude を 3 と 4 に振るが、置き換えたモデルは 1 点しか回していない（組はまだ）。 */
const HALF = { ...INPUT, sweep: { param: 'amplitude', values: [3, 4] }, replace_targets: ['soma'] };
/** 系列 s の元のモデル。単発の入力で、学習器の学習データも兼ねる（学習の系列）。 */
const ORIGINAL: Spec = { format: FORMATS.sim, device: 'cpu', kind: 'sim', input: INPUT, model: null };
const TRAIN = inputKey({ format: FORMATS.sim, device: 'cpu', input: INPUT });
const PART: Spec = {
  format: FORMATS.part,
  device: 'cpu',
  kind: 'part',
  input: TRAIN,
  cell: 'HodgkinHuxley',
  form: 'hybrid',
  train_comps: null,
  group: GROUP,
};
const MODEL: Spec = {
  format: FORMATS.model,
  device: 'cpu',
  kind: 'model',
  cell: 'HodgkinHuxley',
  form: 'hybrid',
  parts: [hashOf(PART)],
};
/** KAM の学習器とそれを組んだモデル。KAM の学習器は学習しないので学習の入力を指さない。 */
const KAM_GROUP = {
  gates: ['M', 'H'],
  compressor: 'kam' as const,
  d: 1,
  rhs: 'kam' as const,
  compressor_params: {},
  rhs_params: {},
};
const KAM_PART: Spec = {
  format: FORMATS.part,
  device: 'cpu',
  kind: 'part',
  cell: 'HodgkinHuxley',
  form: 'hybrid',
  group: KAM_GROUP,
};
const KAM_MODEL: Spec = { ...MODEL, parts: [hashOf(KAM_PART)] } as Spec;
/** 区画のゲートの組ごとに群を変えるモデル：soma には H の群、dend には M の群を当て、axon にはどちらも当てない。 */
const M_PART = { ...PART, group: { ...GROUP, gates: ['M'] } } as Spec;
const CELLS_MODEL = { ...MODEL, parts: [hashOf(PART), hashOf(M_PART)], comps: [['soma'], ['dend']] } as Spec;
const CELLS_INPUT = { spec: { ...SIM, target: 'hh-3comp', stim: 'soma' } };
const CELLS_ORIGINAL: Spec = { ...ORIGINAL, input: CELLS_INPUT };
const CELLS_TARGETS = ['soma', 'dend', 'axon'];
const CELLS_REPLACED: Spec = {
  ...CELLS_ORIGINAL,
  model: { surrogate: hashOf(CELLS_MODEL), replace_targets: CELLS_TARGETS },
};
const REPLACED: Spec = { ...ORIGINAL, model: { surrogate: hashOf(MODEL), replace_targets: ['soma'] } };
const KAM_REPLACED: Spec = { ...ORIGINAL, model: { surrogate: hashOf(KAM_MODEL), replace_targets: ['soma'] } };
/** GPU の実測。回し終えていない実験 k にだけ置く。 */
const BENCH: Spec = {
  format: FORMATS.bench,
  device: 'gpu',
  kind: 'bench',
  inputs: [INPUT],
  model: { surrogate: hashOf(KAM_MODEL), replace_targets: ['soma'] },
  cells: [1],
  ncu: false,
};
const PLANS: Plans = {
  experiments: [
    {
      id: 'e',
      description: '実験 e',
      groupings: ['h'],
      methods: ['pca'],
      models: [
        {
          name: 'm',
          method: 'pca',
          grouping: 'h',
          config: { cell: 'HodgkinHuxley', form: 'hybrid', data: SIM, groups: [GROUP], train_comps: null },
        },
      ],
      series: { s: { ...INPUT, sweep: null, replace_targets: ['soma'] }, w: SWEPT, v: HALF },
      pairs: [
        { model: 'm', series: 's' },
        { model: 'm', series: 'w' },
        { model: 'm', series: 'v' },
      ],
      benches: [],
      declared: 'learners: [m]\n',
    },
    {
      id: 'k',
      description: '実験 k',
      groupings: ['m+h'],
      methods: ['kam'],
      models: [
        {
          name: 'n',
          method: 'kam',
          grouping: 'm+h',
          config: { cell: 'HodgkinHuxley', form: 'hybrid', data: SIM, groups: [KAM_GROUP], train_comps: null },
        },
      ],
      series: { s: { ...INPUT, sweep: null, replace_targets: ['soma'] } },
      pairs: [{ model: 'n', series: 's' }],
      benches: [{ name: 'b', model: 'n', series: 's', cells: [1], ncu: false }],
      declared: 'learners: [m]\n',
    },
    {
      id: 'c',
      description: '実験 c',
      groupings: ['cells'],
      methods: ['pca'],
      models: [
        {
          name: 'c',
          method: 'pca',
          grouping: 'cells',
          config: {
            cell: 'HodgkinHuxley',
            form: 'hybrid',
            data: SIM,
            groups: [
              { ...GROUP, comps: ['soma'] },
              { ...GROUP, gates: ['M'], comps: ['dend'] },
            ],
            train_comps: null,
          },
        },
      ],
      series: {
        s: { ...INPUT, sweep: null, replace_targets: ['soma'] },
        x: { ...CELLS_INPUT, sweep: null, replace_targets: CELLS_TARGETS },
      },
      pairs: [{ model: 'c', series: 'x' }],
      benches: [],
      declared: 'learners: [c]\n',
    },
  ],
};

/** ファイルを書く（ディレクトリも作る）。 */
function write(file: string, content: string | Buffer): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

/** 目録 meta の波形。どの区画も、1 つ目は 2 ms ごとに 0 mV を越える電位で shift [点] だけ発火を遅らせ、残りの変数は 0 から 1 へ増える。 */
function waves(dir: string, meta: WaveMeta, shift: number): void {
  write(join(dir, 'meta.json'), JSON.stringify(meta));
  write(join(dir, '0/I_ext.f64'), Buffer.from(new Float64Array(N).fill(1).buffer));
  for (const comp of new Set(meta.features.map(([id]) => id))) {
    const columns = meta.features.filter(([id]) => id === comp).length;
    const values = Float64Array.from({ length: columns * N }, (_, at) => {
      const i = at % N;
      if (at >= N) return i / N;
      return (i - shift) % 20 === 0 ? 30 : -65;
    });
    write(join(dir, `0/comp${comp}.f64`), Buffer.from(values.buffer));
  }
}

/** spec の run を置く。 */
function put(spec: Spec, kind: string, files: Record<string, unknown> = {}): string {
  const dir = join(runs, dirOf(spec));
  write(join(dir, 'spec.json'), JSON.stringify(spec));
  write(
    join(dir, 'meta.json'),
    JSON.stringify({ kind, name: kind, created: '2026-11-16T00:00:00', elapsed: 1, units: { amplitude: 'μA/cm²' } }),
  );
  for (const [name, value] of Object.entries(files)) write(join(dir, name), JSON.stringify(value));
  return dir;
}

/** 区画（名前の順に 0 から番号）ごとの、膜電位のあとに並ぶ変数から目録を作る。1 文字の名前がゲート。 */
const meta = (comps: Record<string, string[]>): WaveMeta => ({
  t0: 0,
  dt: DT,
  n: [N],
  features: Object.values(comps).flatMap((names, id) =>
    ['V', ...names].map((name): [number, string, boolean] => [id, name, name !== 'V' && name.length === 1]),
  ),
  nodes: null,
  names: Object.fromEntries(Object.keys(comps).map((name, id) => [name, id])),
});
/** 元のモデルの区画の変数と、群 H を置き換えた区画の変数。 */
const WHOLE = { soma: ['M', 'H'] };
const SWAPPED = { soma: ['M', 'h.z1'] };

for (const [path, spec] of Object.entries({
  'e/parts/p': PART,
  'e/models/m': MODEL,
  'e/sim/s/original/single': ORIGINAL,
  'e/sim/s/m/single': REPLACED,
  'k/sim/s/original/single': ORIGINAL,
  'k/parts/kam.m+h': KAM_PART,
  'k/models/n': KAM_MODEL,
  'k/sim/s/n/single': KAM_REPLACED,
  'k/bench/b': BENCH,
  'c/parts/h': PART,
  'c/parts/m': M_PART,
  'c/models/c': CELLS_MODEL,
  'c/sim/s/original/single': ORIGINAL,
  'c/sim/x/original/single': CELLS_ORIGINAL,
  'c/sim/x/c/single': CELLS_REPLACED,
}))
  write(join(resolved, `${path}.json`), JSON.stringify(spec));
write(join(resolved, 'plans.json'), JSON.stringify(PLANS));
const curve = { latent: 'h.z1', z: [-1, 1], gates: [[0, 1]] };
const PCA = { kind: 'pca', explained_variance_ratio: [0.9, 0.1], n_components: 1, components: [[1]], mean: [0.5] };
put(PART, 'part', {
  'compressor/decode.json': { gates: ['H'], order: ['M', 'H', 'N'], axes: [curve] },
  'compressor/own.json': PCA,
  'rhs/own.json': { kind: 'sindy', targets: ['z'], features: ['1'], xi: [[0.5]] },
  'rhs/field.json': {
    V: [-60, -40],
    latents: [
      {
        latent: 'h.z1',
        z: [0, 1, 2],
        learned: [
          [1, 1],
          [0, 0],
          [-1, -1],
        ],
        original: [
          [2, 2],
          [1, 1],
          [0, 0],
        ],
      },
    ],
  },
  'fit.json': { comps: ['soma'] },
});
put(M_PART, 'part', {
  'compressor/decode.json': { gates: ['M'], order: ['M', 'H', 'N'], axes: [{ ...curve, latent: 'm.z1' }] },
  'compressor/own.json': PCA,
});
put(CELLS_MODEL, 'model');
waves(
  join(put(CELLS_ORIGINAL, 'original'), 'waves'),
  meta({ soma: ['M', 'H'], dend: ['M', 'H'], axon: ['M', 'H'] }),
  10,
);
const cells = put(CELLS_REPLACED, 'replaced');
waves(join(cells, 'waves'), meta({ soma: ['M', 'h.z1'], dend: ['H', 'm.z1'], axon: ['M', 'H'] }), 10);
waves(join(cells, 'projected/soma'), meta({ soma: ['h.z1'] }), 10);
waves(join(cells, 'projected/dend'), meta({ soma: [], dend: ['m.z1'] }), 10);
put(KAM_PART, 'part', {
  'compressor/decode.json': {
    gates: ['M', 'H'],
    order: ['M', 'H', 'N'],
    axes: [
      {
        latent: 'm+h.z1',
        z: [-80, 20],
        gates: [
          [0, 1],
          [1, 0],
        ],
      },
    ],
  },
  'compressor/own.json': { kind: 'kam', criterion: 0.2 },
  'rhs/own.json': { kind: 'kam' },
});
put(KAM_MODEL, 'model');
put(MODEL, 'model');
/** 学習器そのもの（learner.joblib）。演算の回数はこれを Python で読んで数える。書き出しの中身は見ないので、どの学習器にも学習の要らない KAM を置く。 */
const LEARNERS = `
import json, sys
from pathlib import Path
from neurosurrogate.physics.cells import CELLS
from neurosurrogate.physics.kam import KamCompressor, KamRhs
from neurosurrogate.store import save_part
for root in map(Path, sys.argv[1:]):
    spec = json.loads((root / "spec.json").read_text())
    cell, gates = spec["cell"], spec["group"]["gates"]
    save_part(root, (KamCompressor(cell, gates, CELLS[cell].param_cls()), KamRhs(cell, gates)))
`;
const placed = Bun.spawnSync([...PYTHON, '-c', LEARNERS, ...[PART, M_PART, KAM_PART].map(s => join(runs, dirOf(s)))], {
  cwd: PROJECT,
  env: { ...process.env, JAX_PLATFORMS: 'cpu' },
});
if (placed.exitCode !== 0) throw new Error(placed.stderr.toString());
waves(join(put(ORIGINAL, 'original'), 'waves'), meta(WHOLE), 10);
const replaced = put(REPLACED, 'replaced');
waves(join(put(KAM_REPLACED, 'replaced'), 'waves'), meta({ soma: ['m+h.z1'] }), 10);
waves(join(replaced, 'waves'), meta(SWAPPED), 11);
waves(join(replaced, 'projected/soma'), meta({ soma: ['h.z1'] }), 10);
/** 系列 w の点ごとの元のモデルと置き換えたモデル。点 2 の置き換えたモデルは発火を 1 点だけ遅らせる。 */
const sweptRuns = pointsOf(SWEPT).map(({ name, input }, k) => {
  const original: Spec = { ...ORIGINAL, input };
  const swapped: Spec = { ...REPLACED, input };
  write(join(resolved, `e/sim/w/original/${name}.json`), JSON.stringify(original));
  write(join(resolved, `e/sim/w/m/${name}.json`), JSON.stringify(swapped));
  waves(join(put(original, 'original'), 'waves'), meta(WHOLE), 10);
  waves(join(put(swapped, 'replaced'), 'waves'), meta(SWAPPED), 10 + k);
  return dirOf(swapped);
});
pointsOf(HALF).forEach(({ name, input }, k) => {
  const original: Spec = { ...ORIGINAL, input };
  const swapped: Spec = { ...REPLACED, input };
  write(join(resolved, `e/sim/v/original/${name}.json`), JSON.stringify(original));
  write(join(resolved, `e/sim/v/m/${name}.json`), JSON.stringify(swapped));
  waves(join(put(original, 'original'), 'waves'), meta(WHOLE), 10);
  if (k === 0) waves(join(put(swapped, 'replaced'), 'waves'), meta(SWAPPED), 10);
});

async function post<T>(op: string, body: unknown): Promise<{ status: number; reply: T }> {
  const response = await handle(
    new Request(`http://x/${op}`, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    }),
  );
  return { status: response.status, reply: response.ok ? ((await response.json()) as T) : (undefined as T) };
}

/** model の画面の学習器（その学習器の run を回し終えているはず）。 */
async function learnerOf(body: {
  experiment: string;
  model: string;
  part: string;
  comps?: string[];
  window?: [number, number];
}): Promise<Learner> {
  const { reply } = await post<ModelReply>('model', body);
  if (!reply.learner) throw new Error(`${body.part} の学習器が無い`);
  return reply.learner;
}

test('the experiments come in the declared order with their progress and run names', async () => {
  const { reply } = await post<Experiments>('experiments', {});
  expect(reply.experiments.map(e => e.id)).toEqual(['e', 'k', 'c']);
  expect(reply.experiments[0]).toMatchObject({
    id: 'e',
    description: '実験 e',
    progress: '途中',
    runs: { models: ['m'], inputs: ['s', 'w', 'v'], bench: [] },
  });
  expect(reply.experiments[0].runs.parts).toHaveLength(1);
  expect(reply.experiments[0].rerun.places.parts.total).toBeGreaterThan(0);
  // 組 v はまだ回していないので、inputs だけが 1 本足りない
  const { places } = reply.experiments[0].rerun;
  expect(places.inputs.done).toBe(places.inputs.total - 1);
  expect(places.parts.done).toBe(places.parts.total);
  expect(reply.measures.coincidenceWindow).toBe(2);
});

test('the GPU benches count in the progress and in the running ones, like the models and the pairs', async () => {
  // 実験 k はモデルも組も回し終え、GPU の実測だけが残っている
  const entry = async () => {
    const { reply } = await post<Experiments>('experiments', {});
    return [reply.experiments.find(e => e.id === 'k')?.progress, reply.running];
  };
  expect(await entry()).toEqual(['途中', 0]);
  const partial = join(runs, `${dirOf(BENCH)}.partial`);
  write(join(partial, 'pid'), String(process.pid));
  expect(await entry()).toEqual(['計算中', 1]);
  rmSync(partial, { recursive: true });
  // 先に要るモデルを組み直しているあいだは、組と同じく実測も計算中
  const model = join(runs, dirOf(KAM_MODEL));
  const pid = join(`${model}.partial`, 'pid');
  renameSync(model, `${model}.partial`);
  write(pid, String(process.pid));
  const { benches } = (await post<ExperimentView>('experiment', { experiment: 'k' })).reply;
  expect(benches).toEqual([{ name: 'b', state: 'running' }]);
  rmSync(pid);
  renameSync(`${model}.partial`, model);
});

test('an experiment gives its declaration as written, the training input and learners of each model and the state of each pair', async () => {
  const { reply } = await post<ExperimentView>('experiment', { experiment: 'e' });
  expect(reply.declared).toBe('learners: [m]\n');
  expect(reply.models[0].name).toBe('m');
  expect(reply.models[0].train).toBe('s');
  expect(reply.parts.map(p => p.name)).toEqual(reply.models[0].parts);
  expect(reply.pairs).toEqual([
    { input: 's', model: 'm', state: 'done' },
    { input: 'w', model: 'm', state: 'done' },
    { input: 'v', model: 'm', state: 'todo' },
  ]);
});

test('an input compares the original with each model, keyed by model name', async () => {
  const { reply } = await post<InputsReply>('inputs', { experiment: 'e', input: 's' });
  expect(reply.input.points).toEqual(['単発']);
  expect(reply.input.trained).toEqual(['m']);
  expect(reply.columns.map(c => c.model)).toEqual(['m']);
  expect(reply.points[0].voltages.map(v => v.model)).toEqual([null, 'm']);
  expect(reply.points[0].voltages[0].points.length).toBeLessThanOrEqual(800);
  expect(reply.crossings.m[0].gamma?.value).toBeGreaterThan(0.9);
  expect(reply.spikes.original[0].times.length).toBe(reply.spikes.columns.m[0].times.length);
  expect((await post('inputs', { experiment: 'e', input: 's', comp: 'dend' })).status).toBe(400);
});

test('the comparison is one table of Γ over every series and every model run on any of them', async () => {
  const { reply } = await post<CompareReply>('compare', { experiment: 'e' });
  expect(reply.comps).toEqual(['soma']);
  expect(reply.models).toEqual([{ model: 'm', method: 'pca', grouping: 'h', reduced: 0 }]);
  expect(reply.series.map(s => [s.input, s.comp, s.points.length])).toEqual([
    ['s', 'soma', 1],
    ['w', 'soma', 2],
    ['v', 'soma', 2],
  ]);
  // マスの値は、その系列を開いた inputs の値と同じ。まだ回し終えていない組のマスは無い
  const w = (await post<InputsReply>('inputs', { experiment: 'e', input: 'w' })).reply;
  expect(reply.series[1].cells.m.map(c => c.gamma)).toEqual(w.crossings.m.map(c => c.gamma?.value ?? null));
  expect(reply.series[2].cells).toEqual({});
  expect((await post('compare', { experiment: 'e', comp: 'dend' })).status).toBe(400);
});

test('an input gives the spike count of the original even with no model laid over it', async () => {
  const { reply } = await post<InputsReply>('inputs', { experiment: 'e', input: 's', models: [], waves: false });
  expect(reply.columns).toEqual([]);
  expect(reply.points[0].fired).toBe(50);
});

test('a swept input lines up one run per point in the declared order, and compares each point with its own runs', async () => {
  const { reply } = await post<InputsReply>('inputs', { experiment: 'e', input: 'w' });
  expect([reply.input.param, reply.input.values, reply.input.unit]).toEqual(['amplitude', [2, 10], 'μA/cm²']);
  expect(reply.input.points).toEqual(['amplitude = 2 μA/cm²', 'amplitude = 10 μA/cm²']);
  expect(reply.input.original.map(o => o.run)).toEqual(
    pointsOf(SWEPT).map(({ input }) => dirOf({ ...ORIGINAL, input })),
  );
  expect(reply.columns[0].runs).toEqual(sweptRuns);
  expect(reply.points).toHaveLength(2);
  expect(reply.crossings.m.map(c => c.count)).toEqual([
    [50, 50],
    [50, 50],
  ]);
  expect(reply.summaries.m.rheobase).toEqual([2, 2]);
  const half = (await post<InputsReply>('inputs', { experiment: 'e', input: 'v' })).reply;
  expect(half.columns).toEqual([]);
});

test('the model screen gives how the model is built, the op cost and, unless asked for another, its first learner', async () => {
  const { reply } = await post<ModelReply>('model', { experiment: 'e', model: 'm' });
  expect(reply.model).toMatchObject({
    model: 'm',
    cell: 'HodgkinHuxley',
    form: 'hybrid',
    run: { state: 'done' },
  });
  expect(reply.model.parts).toHaveLength(1);
  // 群が区画を限らないモデルは、置き換えた区画がどれも同じ 1 種類
  expect(reply.model.cost?.kinds.map(k => [k.comps, k.reduced])).toEqual([[null, 0]]);
  expect(Object.keys(reply.model.cost?.original ?? {})).toEqual(['exp', 'div', 'pm', 'mul']);
  expect(reply.learner?.run).toBe(dirOf(PART));
  expect((await post('model', { experiment: 'e', model: 'm', part: 'x' })).status).toBe(400);
});

test('a model that changes its groups by compartment counts its ops once per kind of compartment, the way compare counts what it reduced', async () => {
  const { cost } = (await post<ModelReply>('model', { experiment: 'c', model: 'c', net: 's' })).reply.model;
  expect(cost?.kinds.map(k => [k.comps, k.reduced])).toEqual([
    [['soma'], 0],
    [['dend'], 0],
  ]);
  // h と m はレートの式が違うので、種類ごとの回数も違う
  expect(cost?.kinds[0].ops).not.toEqual(cost?.kinds[1].ops);
  // soma 1 区画（V・m・h・n）のゲート 1 本を変数 1 つへ置き換えるので、細胞の状態の数は変わらない
  expect(cost?.states).toEqual({ original: 4, replaced: 4 });
  const { models } = (await post<CompareReply>('compare', { experiment: 'c' })).reply;
  expect(models.map(m => m.reduced)).toEqual([Math.max(...(cost?.kinds.map(k => k.reduced) ?? []))]);
});

test('an input gives one pair in latent space, with the original projected, and the whole original on request', async () => {
  const { reply } = await post<InputsReply>('inputs', {
    experiment: 'e',
    input: 's',
    waves: false,
    pair: { model: 'm', point: 0 },
    whole: { point: 0, comps: ['soma'] },
  });
  if (reply.pair?.family !== 'learned') throw new Error('学習した縮約の 1 組のはず');
  expect(Object.keys(reply.pair.latents)).toEqual(['h.z1']);
  expect(reply.pair?.latents['h.z1'].map(l => l.label)).toEqual(['元のモデル', '置き換えたモデル']);
  expect(Object.keys(reply.pair?.phases ?? {})).toEqual(['h.z1']);
  expect(reply.pair?.phases['h.z1'].map(l => l.label)).toEqual(['元のモデル', '置き換えたモデル']);
  expect(Object.keys(reply.crossings)).toEqual(['m']);
  expect(reply.crossings.m[0]).toMatchObject({ diverged: false });
  expect(reply.pair?.rebuilt.map(r => [r.gate, r.comp])).toEqual([['H', 'soma']]);
  expect(reply.pair?.rebuilt[0].rebuilt.length).toBeGreaterThan(0);
  expect(reply.pair?.order).toEqual(['M', 'H', 'N']);
  expect(reply.pair?.errors.map(e => e.gate)).toEqual(['H']);
  expect(reply.whole?.voltage.map(l => l.label)).toEqual(['soma']);
  expect(reply.whole?.gates.map(l => l.label)).toEqual(['M', 'H']);
  expect((await post('inputs', { experiment: 'e', input: 's', pair: { model: 'x', point: 0 } })).status).toBe(400);
});

test('a model that changes its groups by compartment gives, in each compartment, only the latents of the groups put there', async () => {
  const at = async (comp: string) => {
    const pair = { model: 'c', point: 0 };
    const { reply } = await post<InputsReply>('inputs', { experiment: 'c', input: 'x', comp, waves: false, pair });
    if (reply.pair?.family !== 'learned') throw new Error('学習した縮約の 1 組のはず');
    return {
      latents: Object.keys(reply.pair.latents),
      gates: reply.pair.errors.map(e => e.gate),
      order: reply.pair.order,
      replaced: reply.pair.replaced,
    };
  };
  // axon は系列の置き換える区画に入っていても、当たる群が無いので元のまま
  const replaced = ['soma', 'dend'];
  expect(await at('soma')).toEqual({ latents: ['h.z1'], gates: ['H'], order: ['M', 'H', 'N'], replaced });
  expect(await at('dend')).toEqual({ latents: ['m.z1'], gates: ['M'], order: ['M', 'H', 'N'], replaced });
  expect(await at('axon')).toEqual({ latents: [], gates: [], order: [], replaced });
});

test('the model screen reads its learner by declared name, with the training trail in gate space', async () => {
  const view = (await post<ExperimentView>('experiment', { experiment: 'e' })).reply;
  const name = view.models[0].parts[0];
  const part = {
    reply: await learnerOf({ experiment: 'e', model: 'm', part: name, comps: ['soma'], window: [10, 50] }),
  };
  expect(part.reply.setup.find(r => r.label === '群のゲート')?.value).toBe('H');
  expect(part.reply.setup.find(r => r.label === '圧縮器')?.value).toBe('pca');
  const reply = part.reply;
  expect(reply.train).toBe('s');
  expect(reply.trail).toEqual({ comps: ['soma'], shown: ['soma'], duration: N * DT, window: [10, 50] });
  expect(reply.gateOrder).toEqual(['M', 'H', 'N']);
  expect(reply.gates).toEqual(['H']);
  // 学習データ：学習の入力の元のモデルを回した電流と、学習に使った区画。学習器の入出力の列
  expect(reply.training?.run).toMatch(/^inputs\/[0-9a-f]+\/original$/);
  expect(reply.training?.comps).toEqual(['soma']);
  expect(reply.dataset?.voltage.map(l => l.label)).toEqual(['V']);
  expect(reply.dataset?.gates.map(l => l.label)).toEqual(['h']);
  expect(reply.dataset?.voltage[0].points.every(p => p.x >= 10 && p.x <= 50)).toBe(true);
  expect(reply.training?.chosen).toBe(false);
  expect(reply.training?.duration).toBe(N * DT);
  expect(reply.io).toEqual({
    compressor: { from: ['h'], to: ['h.z1'] },
    rhs: { state: ['h.z1'], given: ['V'], target: ['dh.z1/dt'] },
  });
  // 元のゲートの言葉で：z∞ を decode の曲線で戻したゲートと、z の時定数を、元のゲート（区画の型の式）と並べる
  const [gate] = reply.field?.gates ?? [];
  expect(gate.gate).toBe('H');
  expect(gate.steady.map(l => l.label)).toEqual(['元のゲート', '学習器']);
  expect(gate.steady[1].points).toEqual([
    { x: -60, y: 1 },
    { x: -40, y: 1 },
  ]);
  expect(gate.tau[1].points).toEqual([
    { x: -60, y: 1 },
    { x: -40, y: 1 },
  ]);
  expect(gate.steady[0].points.every(p => p.y > 0 && p.y < 1)).toBe(true);
  expect(reply.space?.axes).toEqual([{ latent: 'h.z1', points: [[0], [1]], z: [-1, 1] }]);
  expect(reply.space?.data.map(d => d.label)).toEqual(['soma']);
  expect(reply.space?.levels).toEqual([]);
  expect(reply.space?.data[0].points.length).toBeGreaterThan(0);
  expect(reply.space?.data[0].points.every(p => p.length === 1)).toBe(true);
  expect(reply.compressor).toEqual({
    kind: 'pca',
    ratios: [0.9, 0.1],
    kept: 1,
    explained: 0.9,
    components: [[1]],
    mean: [0.5],
  });
  if (reply.rhs?.kind !== 'sindy') throw new Error('SINDy の右辺のはず');
  expect(reply.rhs.nnz).toBe(1);
  expect(reply.rhs.equations).toEqual([{ target: 'z', groups: [{ rate: '', terms: [{ monomial: '1', xi: 0.5 }] }] }]);
  expect((await learnerOf({ experiment: 'e', model: 'm', part: name })).trail?.shown).toEqual(['soma']);
});

test('a KAM learner is a part with no training input: its model has no training series and the part answers its eq. (10) criterion', async () => {
  const view = (await post<ExperimentView>('experiment', { experiment: 'k' })).reply;
  expect(view.models[0].parts).toEqual(['kam.m+h']);
  expect(view.models[0].train).toBeNull();
  const reply = await learnerOf({ experiment: 'k', model: 'n', part: 'kam.m+h' });
  expect(reply.train).toBeNull();
  expect(reply.trail).toBeNull();
  expect(reply.space.data).toEqual([]);
  expect(reply.training).toBeNull();
  expect(reply.dataset).toBeNull();
  expect(reply.compressor).toEqual({ kind: 'kam', criterion: 0.2 });
  expect(reply.rhs).toEqual({ kind: 'kam' });
  expect((await post<ModelReply>('model', { experiment: 'k', model: 'n' })).reply.model.parts).toEqual(['kam.m+h']);
});

test('a KAM pair gives the equivalent potentials of the original gates on the same mV axis as the replaced ψ (Kepler 1992 fig. 2)', async () => {
  const { reply } = await post<InputsReply>('inputs', {
    experiment: 'k',
    input: 's',
    waves: false,
    pair: { model: 'n', point: 0 },
  });
  if (reply.pair?.family !== 'kam') throw new Error('KAM の 1 組のはず');
  expect(reply.pair.voltage.length).toBeGreaterThan(0);
  const [group] = reply.pair.groups;
  expect(group).toMatchObject({ latent: 'm+h.z1', criterion: 0.2 });
  // ψ = −80 から 20 mV の decode の曲線は、M が 0 から 1、H が 1 から 0 なので、i/N は M では −80 + 100 i/N、H では 20 − 100 i/N mV
  expect(group.gates.map(g => g.gate)).toEqual(['M', 'H']);
  const [m, h] = group.gates.map(g => g.potential[0]);
  expect(m.y).toBeCloseTo(-80 + (100 * m.x) / (N * DT), 0);
  expect(h.y).toBeCloseTo(20 - (100 * h.x) / (N * DT), 0);
  expect(group.psi?.length).toBeGreaterThan(0);
  // 図 4 の形：全区間の (V, v_i) と、置き換えたモデルの (V, ψ)
  expect(group.gates[0].phase.length).toBeGreaterThan(0);
  expect(group.psiPhase?.length).toBeGreaterThan(0);
});

test('talk hands the script once and the position to the pad, and the pad presses back to the deck once', async () => {
  expect((await post<TalkReply>('talk', { from: 'pad', have: null })).reply.slide).toBeNull();
  const deck: TalkDeck = {
    version: 'v1',
    titles: ['表紙', '題'],
    lines: [[], ['一文目。', '二文目。']],
    points: [[], ['要点']],
    seconds: [2, 5],
  };
  const slide: TalkSlide = { at: 1, line: 1, started: 1 };
  // 中継が原稿を持っていなければ、deck は原稿を添える。持っている印は返事の version で分かる
  expect((await post<TalkReply>('talk', { from: 'deck', slide, version: 'v1', deck })).reply).toMatchObject({
    version: 'v1',
    commands: [],
  });
  // iPad は原稿を持っていなければ受け取り、同じ印を持っていれば受け取らない
  const first = (await post<TalkReply>('talk', { from: 'pad', have: null, command: 'next' })).reply;
  expect(first.deck).toEqual(deck);
  expect(first.slide).toEqual(slide);
  expect((await post<TalkReply>('talk', { from: 'pad', have: 'v1', command: 'prev' })).reply.deck).toBeNull();
  // シークバーで選んだスライドの番号も送れる。番号でないものは捨てる
  await post('talk', { from: 'pad', have: 'v1', command: 1 });
  await post('talk', { from: 'pad', have: 'v1', command: 'rm' });
  // 押したものは deck に一度だけ渡る
  expect((await post<TalkReply>('talk', { from: 'deck', slide, version: 'v1' })).reply.commands).toEqual([
    'next',
    'prev',
    1,
  ]);
  expect((await post<TalkReply>('talk', { from: 'deck', slide, version: 'v1' })).reply.commands).toEqual([]);
  // iPad の画面は GET で返す（ほかの口は POST だけ）
  const page = await handle(new Request('http://x/talk/'));
  expect(page.status).toBe(200);
  expect(page.headers.get('content-type')).toContain('text/html');
  expect((await handle(new Request('http://x/model'))).status).toBe(405);
});

test('unknown ops are refused', async () => {
  expect((await post('shell', {})).status).toBe(404);
  expect((await post('json', { run: '..', path: 'etc/passwd.json' })).status).toBe(404);
  expect((await post('experiment', { experiment: 'x' })).status).toBe(400);
});

/** 開いた run を数える読み口。口ごとに、開いた run の集合を返す。 */
function recording(): { ctx: Context; opened: Set<string> } {
  const files = runFiles(runs);
  const opened = new Set<string>();
  const note = (run: string) => opened.add(run);
  const watched: RunFiles = {
    column: (run, ...rest) => (note(run), files.column(run, ...rest)),
    json: <T>(run: string, file: string): T => (note(run), files.json<T>(run, file)),
    text: (run, file) => (note(run), files.text(run, file)),
  };
  return { ctx: { runs, files: watched, metrics: seriesComparison(watched) }, opened };
}

test('each screen opens only the runs it shows and the runs their specs point to by hash', async () => {
  const view = (await post<ExperimentView>('experiment', { experiment: 'e' })).reply;
  const read = (answer: (ctx: Context) => unknown) => {
    const { ctx, opened } = recording();
    answer(ctx);
    return [...opened].sort();
  };
  // model の画面は、見る学習器の run と、その学習の入力の元のモデル（学習データ）を読む（モデルの run は、演算の回数を数える Python が読む）
  expect(read(ctx => model(ctx, { experiment: 'e', model: 'm', part: view.models[0].parts[0] }))).toEqual(
    [dirOf(ORIGINAL), dirOf(PART)].sort(),
  );
  expect(read(ctx => model(ctx, { experiment: 'k', model: 'n' }))).toEqual([dirOf(KAM_PART)]);
  // 比べは、全部の系列の元のモデルと、回し終えた置き換えたモデルだけを読む
  expect(read(ctx => compare(ctx, { experiment: 'k' }))).toEqual([dirOf(ORIGINAL), dirOf(KAM_REPLACED)].sort());
  const pair = { input: 's', pair: { model: 'm', point: 0 }, whole: { point: 0, comps: ['soma'] } };
  // 1 組の潜在空間は、置き換えたモデルの spec が指すモデルと、その spec が指す学習器の decoder も読む（入力の上の圧縮）
  expect(read(ctx => inputs(ctx, { experiment: 'e', ...pair }))).toEqual(
    [dirOf(ORIGINAL), dirOf(REPLACED), dirOf(MODEL), dirOf(PART)].sort(),
  );
});

test('remote/read/ holds only the screen ops at its top, and no op reaches into another op or its directory', () => {
  const read = join(import.meta.dir, 'read');
  const top = readdirSync(read).filter(name => name.endsWith('.ts'));
  expect(top.sort()).toEqual(['bench.ts', 'compare.ts', 'experiments.ts', 'inputs.ts', 'model.ts']);
  const ops = ['bench', 'compare', 'experiments', 'inputs', 'model'];
  const crossing: string[] = [];
  for (const file of readdirSync(read, { recursive: true }) as string[]) {
    if (!file.endsWith('.ts')) continue;
    const own = file.split('/')[0].replace(/\.ts$/, '');
    for (const [, path] of readFileSync(join(read, file), 'utf8').matchAll(/from '(\.[^']+)'/g)) {
      const target = relative(read, resolve(dirname(join(read, file)), path));
      const op = target.split('/')[0].replace(/\.ts$/, '');
      if (ops.includes(op) && op !== own) crossing.push(`${file} → ${target}`);
    }
  }
  expect(crossing).toEqual([]);
});
