// 段取り（./run-spec.ts）の約束を、計算の代わりに記録だけ残す偽の Python で確かめる。
import { expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { hashOf, inputKey } from '../shared/hash.ts';
import type { Spec } from '../shared/spec.ts';
import { dirOf } from './run/places.ts';

const sim = { format: 1, device: 'cpu', kind: 'sim', input: { spec: { target: 'x', dt: 1, current_type: 'a', current_params: {} } }, model: null } as unknown as Extract<Spec, { kind: 'sim' }>;
const parts = [0, 1, 2].map(i => ({ format: 1, device: 'cpu', kind: 'part', group: { i }, input: inputKey(sim) }) as unknown as Spec);
/** 学習器 which を組んだモデルと、その評価。 */
function assembled(which: number[]): [Spec, Spec] {
  const model = { format: 1, device: 'cpu', kind: 'model', parts: which.map(i => hashOf(parts[i]!)) } as unknown as Spec;
  return [model, { ...sim, model: { surrogate: hashOf(model), replace_targets: ['soma'] } } as Spec];
}
const [first, firstSim] = assembled([0, 1]);
const [second, secondSim] = assembled([1, 2]);

/** 実験 e を回す。fail の置き場の計算は落とす。返すのは終了コードと、起こした計算の置き場（始めた順）と、run の置き場。 */
function run(fail = ''): { code: number; started: string[]; has: (spec: Spec) => boolean } {
  const work = mkdtempSync(join(tmpdir(), 'run-spec-'));
  const files: Record<string, Spec> = { 'sim/s/original/single': sim, 'models/first': first, 'models/second': second, 'sim/s/first/single': firstSim, 'sim/s/second/single': secondSim };
  parts.forEach((part, i) => (files[`parts/p${i}`] = part));
  for (const [name, spec] of Object.entries(files)) {
    const file = join(work, 'resolved/e', `${name}.json`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(spec));
  }
  const fake = join(work, 'python');
  const log = join(work, 'log');
  // 引数は -m neurosurrogate.run <spec> <置き場> --name <名前>
  writeFileSync(fake, `#!/bin/sh\necho "$4" >> ${log}\ncase "$4" in *"${fail || '落とさない'}"*) exit 1;; esac\nsleep 0.05\nmkdir -p "$4"\n`);
  chmodSync(fake, 0o755);
  const runs = join(work, 'runs');
  const done = Bun.spawnSync(['bun', join(import.meta.dir, 'run-spec.ts'), 'run', 'e', '--runs', runs], {
    env: { ...process.env, SINDY_RESOLVED: join(work, 'resolved'), SINDY_PYTHON: fake },
  });
  const started = readFileSync(log, 'utf8').trim().split('\n').map(path => path.slice(runs.length + 1));
  return { code: done.exitCode, started, has: spec => existsSync(join(runs, dirOf(spec))) };
}

test('an experiment runs every spec once, and nothing before what it points to', () => {
  const { code, started } = run();
  expect(code).toBe(0);
  const ids = [sim, ...parts, first, second, firstSim, secondSim].map(dirOf);
  expect([...started].sort()).toEqual([...ids].sort());
  const at = (spec: Spec) => started.indexOf(dirOf(spec));
  expect(at(sim)).toBe(0);
  for (const model of [first, second]) for (const part of parts) expect(at(part)).toBeLessThan(at(model));
  for (const each of [firstSim, secondSim]) for (const model of [first, second]) expect(at(model)).toBeLessThan(at(each));
});

test('one failure skips only what depends on it, and the exit code reports it', () => {
  const { code, has } = run(dirOf(parts[2]!));
  expect(code).not.toBe(0);
  expect([sim, parts[0]!, parts[1]!, first, firstSim].every(has)).toBe(true);
  expect([parts[2]!, second, secondSim].some(has)).toBe(false);
});
