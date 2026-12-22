// spec を回す。計算する機械の上の段取りの入口で、手元の local/cli.ts run がこれを使う。
//   bun remote/run-spec.ts run <resolved/ の下のパス>...   その spec を回す
//   … list                                                 完成した run の一覧（--runs <dir> で置き場を変えられる）
// resolved/ の spec を読み、指す run（学習の入力の元のモデル・学習器・モデル）と（評価なら）同じ入力の元のモデルを先に用意してから、
// Python の計算の入口（neurosurrogate/run.py）を起こして置き場を埋める。置き場があれば回さず、終了コードで置換できない組と、別のプロセスが回している run を見分ける。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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

/** resolved/ の spec を順に回す。指す run を先に用意し、評価は同じ入力の元のモデルも先に回す。 */
function runSpecs(runs: string, paths: string[]): void {
  const known = pointables();
  /** spec が指す run を、それが指す run から順に用意する。 */
  const prepare = (spec: Spec): void => {
    for (const id of pointsTo(spec)) {
      const found = known.get(id);
      if (!found) throw new Error(`${id} の spec が resolved/ に無い`);
      prepare(found.spec);
      ensure(runs, found);
    }
  };
  for (const path of paths) {
    const { spec, name } = named(path);
    prepare(spec);
    if (spec.kind === 'sim' && spec.model !== null)
      ensure(runs, { spec: { ...spec, model: null }, name: `${name} の元のモデル` });
    if (!ensure(runs, { spec, name })) console.log(`${name}: 置換できないので回さない`);
  }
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
function ensure(runs: string, { spec, name }: Named): boolean {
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
  const { exitCode } = Bun.spawnSync([...PYTHON, '-m', 'neurosurrogate.run', file, root, '--name', name], {
    cwd: PROJECT,
    env: {
      ...process.env,
      JAX_PLATFORMS: spec.device === 'gpu' ? 'cuda,cpu' : 'cpu',
      SINDY_CODE: codeVersion(),
    },
    stdio: ['inherit', 'inherit', 'inherit'],
  });
  if (exitCode === NOT_REPLACEABLE) {
    writeFileSync(unreplaceableMark(runs, id), '');
    return false;
  }
  if (exitCode === RUNNING) {
    // 別の段取りが同じ run を回している（元のモデルを共有する二つの評価など）。終わるのを待って使う。
    console.log(`${id} ${name}: 別のプロセスが回しているので待つ`);
    while (!existsSync(root) && running(join(runs, `${id}.partial`))) Bun.sleepSync(5000);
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

function main(argv: string[]): void {
  const dir = option(argv, '--runs');
  const runs = dir ? resolve(dir) : RUNS;
  const [command, ...paths] = argv;
  if (command === 'run') runSpecs(runs, paths);
  else if (command === 'list')
    for (const e of scan(runs)) console.log(`${e.id} ${e.kind.padEnd(8)} ${e.created} ${e.name}`);
  else console.log('run <resolved/ の下のパス>... | list');
}

if (import.meta.main) main(process.argv.slice(2));
