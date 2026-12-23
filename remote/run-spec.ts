// spec を回す。計算する機械の上の段取りの入口で、手元の local/cli.ts run がこれを使う。
//   bun remote/run-spec.ts run <resolved/ の下のパスか、実験の id>...   その spec を回す（並列に。同じ run は 1 度だけ）
//   … list                                                 完成した run の一覧（--runs <dir> で置き場を変えられる）
// resolved/ の spec を読み、指す run（学習の入力の元のモデル・学習器・モデル）と（評価なら）同じ入力の元のモデルを先に用意してから、
// Python の計算の入口（neurosurrogate/run.py）を起こして置き場を埋める。置き場があれば回さず、終了コードで置換できない組と、別のプロセスが回している run を見分ける。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Spec } from '../shared/spec.ts';
import {
  dirOf,
  pointsTo,
  PROJECT,
  PYTHON,
  resolvedDir,
  RUNS,
  running,
  scan,
  specAt,
  unreplaceableMark,
} from './run/places.ts';

const REPO = fileURLToPath(new URL('..', import.meta.url));
/** run.py が「置換できない」で返す終了コード */
const NOT_REPLACEABLE = 3;
/** run.py が「同じ run を別のプロセスが回している」で返す終了コード */
const RUNNING = 4;

/** 回す spec と、run に付ける名前（resolved/ の下のパスから .json を除いたもの）。 */
type Named = { spec: Spec; name: string };

/** resolved/ の下のパスの spec。 */
function named(path: string): Named {
  return { spec: specAt(path), name: path.replace(/\.json$/, '') };
}

/** ほかの spec が指す spec（学習の入力の元のモデル・学習器・モデル）を、置き場で引く表。resolved/<実験>/ の parts/・models/・sim/<系列>/original/ の下にある。 */
function pointables(): Map<string, Named> {
  const dir = resolvedDir();
  const found = new Map<string, Named>();
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !['parts', 'models', 'original'].includes(basename(entry.parentPath))) continue;
    const one = named(relative(dir, join(entry.parentPath, entry.name)));
    const id = dirOf(one.spec);
    if (!found.has(id)) found.set(id, one);
  }
  return found;
}

/** resolved/ の下のパス。ディレクトリ（実験の id など）なら、その下の spec の全部。 */
function expand(path: string): string[] {
  if (path.endsWith('.json')) return [path];
  const dir = resolvedDir();
  const found = readdirSync(join(dir, path), { recursive: true, withFileTypes: true });
  return found.filter(e => e.isFile()).map(e => relative(dir, join(e.parentPath, e.name)));
}

/** 同時に学習する学習器の数。 */
const PARTS = 4;

/** 段の順。前の段の run を後の段が読むので、段は前から順に、段の中は並列に回す。
 * width は同時に回す数：学習器は 1 本が複数のスレッドを使い、GPU の実測は 1 本ずつでないと時間が測れない。 */
const STAGES: { is: (spec: Spec) => boolean; width: number }[] = [
  { is: spec => spec.kind === 'sim' && spec.model === null, width: 8 },
  { is: spec => spec.kind === 'part', width: PARTS },
  { is: spec => spec.kind === 'model', width: 8 },
  { is: spec => spec.kind === 'sim' && spec.model !== null, width: 12 },
  { is: spec => spec.kind === 'bench', width: 1 },
];

/** resolved/ の spec と、それが指す run を全部回す。同じ run は 1 度だけ。1 本が落ちてもほかを回し、最後にまとめて投げる。 */
async function runSpecs(runs: string, paths: string[]): Promise<void> {
  const known = pointables();
  const wanted = new Map<string, Named>();
  const want = (one: Named): void => {
    const id = dirOf(one.spec);
    if (wanted.has(id)) return;
    wanted.set(id, one);
    for (const pointed of pointsTo(one.spec)) {
      const found = known.get(pointed);
      if (!found) throw new Error(`${pointed} の spec が resolved/ に無い`);
      want(found);
    }
    if (one.spec.kind === 'sim' && one.spec.model !== null)
      want({ spec: { ...one.spec, model: null }, name: `${one.name} の元のモデル` });
  };
  for (const path of paths.flatMap(expand)) want(named(path));

  const failed: string[] = [];
  for (const { is, width } of STAGES) {
    const queue = [...wanted.values()].filter(one => is(one.spec));
    const work = async (): Promise<void> => {
      for (let one = queue.shift(); one; one = queue.shift())
        try {
          const missing = pointsTo(one.spec).filter(id => !existsSync(join(runs, id)));
          if (missing.length > 0) console.log(`${one.name}: 指す run（${missing.join('、')}）が無いので回さない`);
          else if (!(await ensure(runs, one))) console.log(`${one.name}: 置換できないので回さない`);
        } catch (e) {
          failed.push(e instanceof Error ? e.message : String(e));
        }
    };
    await Promise.all(Array.from({ length: width }, work));
  }
  if (failed.length > 0) throw new Error(failed.join('\n'));
}

/** 回すコードの版。計算する機械へ送ったコード（.git が無い）は local/experiments/remote.sh が .code-version に書き、手元では git から組む。書きかけなら差分（未追跡のファイルは名前と中身）のハッシュを足す。 */
function codeVersion(): string {
  const sent = join(REPO, '.code-version');
  if (!existsSync(join(REPO, '.git')) && existsSync(sent)) return readFileSync(sent, 'utf8').trim();
  const git = (...args: string[]) => Bun.spawnSync(['git', ...args], { cwd: REPO }).stdout.toString();
  const head = git('rev-parse', '--short=12', 'HEAD').trim();
  let diff = git('diff', 'HEAD');
  for (const file of git('ls-files', '-z', '--others', '--exclude-standard').split('\0').filter(Boolean))
    diff += `${file}\n${readFileSync(join(REPO, file), 'utf8')}`;
  return diff === '' ? head : `${head}+${createHash('sha1').update(diff).digest('hex').slice(0, 12)}`;
}

/** spec の run を用意する。あれば回さない。置換できなければ偽。 */
async function ensure(runs: string, { spec, name }: Named): Promise<boolean> {
  const id = dirOf(spec);
  const root = join(runs, id);
  if (existsSync(unreplaceableMark(runs, id))) return false;
  if (existsSync(root)) {
    console.log(`${id} ${name}: 回してある`);
    return true;
  }
  if (spec.kind === 'sim') {
    // 入力のディレクトリを開いた人が読むための写し
    mkdirSync(dirname(root), { recursive: true });
    writeFileSync(join(dirname(root), 'input.json'), JSON.stringify(spec.input, null, 2));
  }
  const file = join(mkdtempSync(join(tmpdir(), 'spec-')), 'spec.json');
  writeFileSync(file, JSON.stringify(spec, null, 2));
  console.log(`${id} ${name}: 回す`);
  const exitCode = await Bun.spawn([...PYTHON, '-m', 'neurosurrogate.run', file, root, '--name', name], {
    cwd: PROJECT,
    env: {
      ...process.env,
      // 学習器の C++ は複数のスレッドを使う。同時に回す数で分け、取り合わせない
      OMP_NUM_THREADS: String(Math.max(1, Math.floor(availableParallelism() / PARTS))),
      JAX_PLATFORMS: spec.device === 'gpu' ? 'cuda,cpu' : 'cpu',
      SINDY_CODE: codeVersion(),
    },
    stdio: ['inherit', 'inherit', 'inherit'],
  }).exited;
  if (exitCode === NOT_REPLACEABLE) {
    writeFileSync(unreplaceableMark(runs, id), '');
    return false;
  }
  if (exitCode === RUNNING) {
    // 別の段取りが同じ run を回している（元のモデルを共有する二つの評価など）。終わるのを待って使う。
    console.log(`${id} ${name}: 別のプロセスが回しているので待つ`);
    while (!existsSync(root) && running(join(runs, `${id}.partial`))) await Bun.sleep(5000);
    return ensure(runs, { spec, name });
  }
  if (exitCode !== 0) throw new Error(`${id} ${name}: run.py が ${exitCode} で落ちた`);
  return true;
}

// ---- CLI

/** 引数から `--名前 値` を抜き出す。無ければ undefined。 */
function option(argv: string[], flag: string): string | undefined {
  const at = argv.indexOf(flag);
  return at >= 0 ? argv.splice(at, 2)[1] : undefined;
}

async function main(argv: string[]): Promise<void> {
  const dir = option(argv, '--runs');
  const runs = dir ? resolve(dir) : RUNS;
  const [command, ...paths] = argv;
  if (command === 'run') await runSpecs(runs, paths);
  else if (command === 'list')
    for (const e of scan(runs)) console.log(`${e.id} ${e.kind.padEnd(8)} ${e.created} ${e.name}`);
  else console.log('run <resolved/ の下のパスか、実験の id>... | list');
}

if (import.meta.main) await main(process.argv.slice(2));
