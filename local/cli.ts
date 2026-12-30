// エージェントの入口。手元でできることを全部ここから起こす。ここは振り分けるだけで、処理はそれぞれの置き場が持つ（人の入口は画面 ./viewer.svelte）。
//   bun local/cli.ts        できることの一覧
// 計算する機械の名前や、公開しないファイルの場所は repo に書かず、Git の外の ./cli.json に置く（形は Settings）。
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import type { Progress } from '../shared/api/experiments.ts';
import { direct } from './lib/app/api.ts';

const SETTINGS = join(import.meta.dirname, 'cli.json');
/** ./cli.json の形。host は計算する機械（ssh と API の名前）、cover は修論の表紙の情報の YAML（local/ からのパス）、slides はスライドを開く URL（# の後ろは report の名前に替える）。 */
const Settings = z.strictObject({
  host: z.string().min(1),
  cover: z.string().optional(),
  slides: z.string().optional(),
});

/** Git の外の設定を読む。無ければ書き方を添えて投げる。 */
function settings(): z.infer<typeof Settings> {
  if (!existsSync(SETTINGS))
    throw new Error(
      `${SETTINGS} が無い。{ "host": "<計算する機械>", "cover": "<修論の表紙の YAML>", "slides": "<スライドの URL>" } を置く（cover と slides は省ける）`,
    );
  return Settings.parse(JSON.parse(readFileSync(SETTINGS, 'utf8')));
}

/** 名前を省いたときのスライド（研究報告）。 */
const DECK = 'slide';

/** report の名前（reports/ からのディレクトリのパス）のスライドの svx と、それを開く URL（settings の slides の # の後ろを、まとまりを除いた名前に替える。ビューアは report をその名前で開く）。 */
function deck(name = DECK): { svx: string; url: string } {
  const svx = join(import.meta.dirname, 'reports', name, 'index.svx');
  if (!existsSync(svx)) throw new Error(`${svx} が無い`);
  if (!/^slides: true$/m.test(readFileSync(svx, 'utf8').split(/^---$/m)[1] ?? ''))
    throw new Error(`${svx} はスライドでない（frontmatter に slides: true が無い）`);
  const { slides } = settings();
  if (!slides) throw new Error(`${SETTINGS} に slides（スライドを開く URL）が無い`);
  return { svx, url: `${slides.split('#')[0]}#${name.split('/').at(-1)}` };
}

/** 人に渡すスライドの書き出し先。手元の Downloads に、report の名前の末尾で置く。 */
const download = (name = DECK, ext: string) => join(homedir(), `Downloads/${name.split('/').at(-1)}.${ext}`);

/** 計算する機械の API。 */
const api = () => `http://${settings().host}:8787`;

/** 実験を並べる順。手を動かす所を先に。 */
const PROGRESS: Progress[] = ['結果あり', '計算中', '途中', '未着手'];

/** 実験を状態ごとに、タブ区切りで書く。 */
async function status(): Promise<void> {
  const { experiments } = await direct(api())('experiments', {});
  for (const progress of PROGRESS)
    for (const e of experiments) if (e.progress === progress) console.log(`${progress}\t${e.id}`);
}

/** 計算する機械との通信（./experiments/remote.sh）を起こし、終了コードを引き継ぐ。 */
function remote(args: string[]): void {
  const done = spawnSync(join(import.meta.dirname, 'experiments/remote.sh'), args, {
    stdio: 'inherit',
    env: { ...process.env, SINDY_HOST: settings().host },
  });
  if (done.error) throw done.error;
  process.exitCode = done.status ?? 1;
}

/** できること 1 つ。args は引数の書き方、help は何をするか、least は要る引数の数、most は受ける引数の数。 */
type Command = {
  args?: string;
  help: string;
  least?: number;
  most?: number;
  run: (args: string[]) => void | Promise<void>;
};

const COMMANDS: Record<string, Command> = {
  status: { help: '実験を状態ごとに並べる', run: status },
  names: {
    help: '宣言の実験ごとに、モデルと系列の名前を並べる',
    run: async () => (await import('./experiments/resolve.ts')).names(),
  },
  write: {
    help: '宣言（experiments/config/）から、送る spec を experiments/resolved/ に書き直す',
    run: async () => (await import('./experiments/resolve.ts')).write(),
  },
  check: {
    help: 'experiments/resolved/ が今の宣言と同じか確かめる（違えば挙げて落ちる）',
    run: async () => (await import('./experiments/resolve.ts')).check(),
  },
  up: { help: 'コードと spec を計算する機械へ送り、イメージを用意し、API を立てる', run: () => remote(['up']) },
  run: {
    args: '<実験の id か、experiments/resolved/ の下のパス>...',
    help: '送ってから、その spec を計算する機械で並列に回す（指す run を先に回す）',
    least: 1,
    most: Infinity,
    run: paths => remote(['run', ...paths]),
  },
  runs: { help: '計算する機械にある、完成した run の一覧', run: () => remote(['runs']) },
  test: { help: '送ってから、Python と TS のテストを計算する機械で回す', run: () => remote(['test']) },
  fetch: {
    args: '<run の id>',
    help: 'run を 1 つ、手元の runs/ へ持ってくる',
    least: 1,
    most: 1,
    run: ([id]) => remote(['fetch', id!]),
  },
  thesis: {
    args: '[fresh]',
    help: '修論を組む。fresh は計算する機械の値を全部取り直す（run を回し直したとき）',
    most: 1,
    run: async ([mode]) => {
      if (mode !== undefined && mode !== 'fresh') throw new Error(`${mode} は無い（fresh だけ）`);
      const { build, PDF } = await import('./reports/thesis/build.ts');
      const { cover } = settings();
      await build({ api: api(), meta: cover && resolve(import.meta.dirname, cover), fresh: mode === 'fresh' });
      console.log(PDF);
    },
  },
  slides: {
    args: '[report の名前]',
    help: 'スライドを 1 枚 1 ページの PDF にして ~/Downloads/<名前>.pdf に書く（既定は slide。画面と API が動いている間だけ）',
    most: 1,
    run: async ([name]) => {
      const { url } = deck(name);
      console.log(await (await import('svx-kit/slides/export')).exportSlides(url, download(name, 'pdf')));
    },
  },
  shots: {
    args: '<report の名前>',
    help: 'スライドを 1 枚ずつ reports/slide/out/shots/<名前>/<番号>.png に撮り、パスを並べる（エージェントが画面を確かめる口。画面と API が動いている間だけ）',
    least: 1,
    most: 1,
    run: async ([name]) => {
      const { url } = deck(name);
      console.log(
        await (
          await import('svx-kit/slides/export')
        ).writeShots(url, join(import.meta.dirname, 'reports/slide/out/shots', name!)),
      );
    },
  },
  script: {
    args: '[report の名前]',
    help: 'スライドの原稿を、1 枚ごとに番号と見出しを付けた文字にして ~/Downloads/<名前>.txt に書く（既定は slide。人に読んでもらうため）',
    most: 1,
    run: async ([name]) => {
      const { writeFileSync } = await import('node:fs');
      const { plainScript } = await import('svx-kit/slides/script');
      const { svx } = deck(name);
      const file = download(name, 'txt');
      writeFileSync(file, plainScript(readFileSync(svx, 'utf8')));
      console.log(file);
    },
  },
  video: {
    args: '[report の名前]',
    help: 'スライドを、原稿の読み上げと焼き込んだ字幕の付いた MP4 にして ~/Downloads/<名前>.mp4 に書く（既定は slide。画面と API と VOICEVOX が動いている間だけ。ffmpeg を使う）',
    most: 1,
    run: async ([name]) => {
      const { url, svx } = deck(name);
      console.log(await (await import('svx-kit/slides/video')).exportVideo(url, svx, download(name, 'mp4')));
    },
  },
};

/** できることの一覧。 */
function usage(): string {
  const lines = Object.entries(COMMANDS).map(
    ([name, c]) => `  ${[name, c.args].filter(Boolean).join(' ')}\n      ${c.help}`,
  );
  return `bun local/cli.ts <コマンド>\n${lines.join('\n')}`;
}

/** 引数を確かめて、コマンドを 1 つ起こす。 */
async function main([name, ...args]: string[]): Promise<void> {
  if (name === undefined) return console.log(usage());
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (!command) throw new Error(`${name} は無い\n${usage()}`);
  if (args.length < (command.least ?? 0) || args.length > (command.most ?? 0))
    throw new Error(`引数が合わない：${[name, command.args].filter(Boolean).join(' ')}`);
  await command.run(args);
}

try {
  await main(process.argv.slice(2));
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
}
