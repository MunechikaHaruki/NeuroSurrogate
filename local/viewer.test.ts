// ビューアの置き方の検査：入口 viewer.svelte（本文）と viewer/（状態と左の目次）が、実験の画面（experiments/ の experiments.svelte と pages/）と書き物 reports/ を並べ、両方が使う部品は lib/（app/・draw/）に置く。実験の画面と書き物は互いを使わず、実験の画面は隣の宣言（config/・resolved/）も読まない（API の答えだけを使う）。
// 実験と書き物の名前は URL の # で重ならず、svx の report と Svelte のページは道案内を持ち、
// ビューアの外から引くのは口の型と元のモデルの物理定数と、local/package.json の依存だけ。
import { expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import type { Plans } from '../shared/spec.ts';
import { parseAllDocuments } from 'yaml';

/** 研究コードの repo。 */
const CODE = resolve(import.meta.dir, '..');
/** 宣言の写し。ビューアは宣言を読まないので、置き方の検査もこれを読む。 */
const PLANS = JSON.parse(readFileSync(join(CODE, 'local/experiments/resolved/plans.json'), 'utf8')) as Plans;
/** 手元の npm の依存。ビューアが名前で引いてよいパッケージ。 */
const DEPENDENCIES = Object.keys(
  (JSON.parse(readFileSync(join(CODE, 'local/package.json'), 'utf8')) as { dependencies: Record<string, string> })
    .dependencies,
);
/** 書き物の置き場。 */
const REPORTS = join(import.meta.dir, 'reports');
/** 書き物の置き場のうち report でないもの：書き物が共有する模式図と、固まる前の試作の作業場（Git の外）。 */
const APART = ['diagrams', 'scratch'];

/** ビューアを作る場所と、そこから引いてよい場所。入口は全部、実験のページの文章（svx）は自分の部品だけ、その部品は自分のディレクトリと blocks/ と lib/、書き物は自分と lib/ だけ、lib/ は自分だけ。 */
const PLACES: Record<string, string[]> = {
  'viewer.svelte': ['viewer.css', 'experiments/experiments.svelte', 'viewer/', 'lib/'],
  'viewer/': ['viewer/', 'lib/'],
  'experiments/experiments.svelte': ['experiments/pages/', 'lib/'],
  'experiments/pages/blocks/': ['experiments/pages/blocks/', 'lib/'],
  ...Object.fromEntries(
    PLANS.experiments.flatMap(({ id }) => [
      [`experiments/pages/${id}.svx`, [`experiments/pages/${id}/`]],
      [`experiments/pages/${id}/`, [`experiments/pages/${id}/`, 'experiments/pages/blocks/', 'lib/']],
    ]),
  ),
  'reports/': ['reports/', 'lib/'],
  'lib/': ['lib/'],
};

/** 場所 place の、テストでない .ts と .svelte と svx の report の絶対パス（作業場は除く）。 */
function sources(place: string): string[] {
  const path = join(import.meta.dir, place);
  if (!place.endsWith('/')) return [path];
  return readdirSync(path, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile() && /\.(svelte|ts|svx)$/.test(e.name) && !e.name.endsWith('.test.ts'))
    .filter(e => !e.parentPath.startsWith(join(REPORTS, 'scratch')))
    .map(e => join(e.parentPath, e.name));
}

/** svx の report と Svelte のページを束ねるまとまり：reports/ の直下で、直下の report の図のディレクトリでなく、svx か Svelte を持つディレクトリ。 */
const groups = () =>
  readdirSync(REPORTS, { withFileTypes: true })
    .filter(
      e =>
        e.isDirectory() &&
        !APART.includes(e.name) &&
        !existsSync(join(REPORTS, `${e.name}.svx`)) &&
        !existsSync(join(REPORTS, `${e.name}.svelte`)) &&
        readdirSync(join(REPORTS, e.name)).some(f => /\.(svx|svelte)$/.test(f)),
    )
    .map(e => e.name);

/** まとまりの中の、拡張子 ext のファイルの reports/ からのパス（拡張子なし）。 */
const groupedOf = (ext: string) =>
  groups().flatMap(g =>
    readdirSync(join(REPORTS, g))
      .filter(f => f.endsWith(ext))
      .map(f => `${g}/${f.slice(0, -ext.length)}`),
  );

/** 拡張子 ext の report の、reports/ からのパス（拡張子なし）。まとまりの中も数える。 */
const reportsOf = (ext: string) => [
  ...readdirSync(REPORTS)
    .filter(f => f.endsWith(ext))
    .map(f => f.slice(0, -ext.length)),
  ...groupedOf(ext),
];

/** まとまりの原典のディレクトリ。核の書誌 core.bib と、その下の background/ に背景の書誌 background.bib を持つ。 */
const SOURCES = 'sources';
const BACKGROUND = 'background';

/** 書誌 bib のキー。無ければ空。 */
const keysIn = (bib: string) =>
  existsSync(bib) ? [...readFileSync(bib, 'utf8').matchAll(/^@\w+\{([^,\s]+),/gm)].map(m => m[1]!) : [];

/** まとまり group の原典の、核の書誌のキー。 */
const keysOf = (group: string) => keysIn(join(REPORTS, group, SOURCES, 'core.bib'));

/** まとまり group の原典の、背景の書誌のキー。 */
const backgroundKeysOf = (group: string) => keysIn(join(REPORTS, group, SOURCES, BACKGROUND, 'background.bib'));

/** Svelte のページの、reports/ からのパス（拡張子なし）。 */
const pages = () => reportsOf('.svelte');

test('the papers a report cites with <Refs keys> are in the core.bib or background.bib of its group', () => {
  for (const group of groups()) {
    const known = [...keysOf(group), ...backgroundKeysOf(group)];
    for (const file of readdirSync(join(REPORTS, group)).filter(f => f.endsWith('.svx'))) {
      const cited = [
        ...readFileSync(join(REPORTS, group, file), 'utf8').matchAll(/<Refs keys=\{\[([^\]]*)\]\}/g),
      ].flatMap(m => [...m[1]!.matchAll(/'([^']+)'/g)].map(k => k[1]!));
      for (const key of cited)
        expect(known, `reports/${group}/${file} が引く ${key} が core.bib にも background.bib にも無い`).toContain(key);
    }
  }
});

test('experiments, Svelte pages and Markdown reports have different names, so the # of the URL opens one thing', () => {
  const all = [
    ...PLANS.experiments.map(e => e.id),
    ...reportsOf('.svx').map(p => p.split('/').at(-1)!),
    ...pages().map(p => p.split('/').at(-1)!),
    ...groups(),
    'all',
  ];
  expect(all.filter((n, i) => all.indexOf(n) !== i)).toEqual([]);
});

test('each Svelte page says what it shows in its module page', () => {
  for (const name of pages()) {
    const source = readFileSync(join(REPORTS, `${name}.svelte`), 'utf8');
    expect(source, `reports/${name}.svelte が module で page を出さない`).toMatch(
      /export const page: Page = \{\s*description: '[^']+'/,
    );
  }
});

test('each Markdown report says what it shows in the description of its frontmatter', () => {
  for (const name of reportsOf('.svx')) {
    const [front] = parseAllDocuments(readFileSync(join(REPORTS, `${name}.svx`), 'utf8').split(/^---$/m)[1] ?? '').map(
      d => d.toJS() as { description?: unknown },
    );
    expect(
      typeof front?.description === 'string' && front.description !== '',
      `reports/${name}.svx の frontmatter に description が無い`,
    ).toBe(true);
  }
});

test('experiments/pages/ holds, per experiment of the declaration, its text <id>.svx and its figures <id>/, and the blocks they share', () => {
  const names = readdirSync(join(import.meta.dir, 'experiments/pages')).filter(
    n => n !== '.DS_Store' && n !== 'blocks',
  );
  expect(names.sort()).toEqual(PLANS.experiments.flatMap(e => [e.id, `${e.id}.svx`]).sort());
});

test('each experiment page asks its question and gives its stage in its frontmatter and imports every component it places', () => {
  for (const { id } of PLANS.experiments) {
    const [, front, body] = readFileSync(join(import.meta.dir, `experiments/pages/${id}.svx`), 'utf8').split(/^---$/m);
    expect(front, `experiments/pages/${id}.svx の frontmatter に description が無い`).toMatch(
      /^description: "[^"]+"$/m,
    );
    expect(front, `experiments/pages/${id}.svx の frontmatter に stage（目次の段階）が無い`).toMatch(
      /^stage: (main|sandbox|hidden)$/m,
    );
    const imported = [...body!.matchAll(/import (\w+) from/g)].map(m => m[1]!);
    const placed = [...body!.matchAll(/^<([A-Z]\w*)/gm)].map(m => m[1]!);
    expect(placed.sort(), `experiments/pages/${id}.svx が置く部品と import が違う`).toEqual(imported.sort());
  }
});

/** ビューアの外で引いてよいもの：口の型（shared/api.ts と画面ごとの shared/api/<画面>.ts）と、元のモデルの物理定数（その場で計算する図が使う）。 */
const OPEN = (path: string) =>
  path === 'shared/api.ts' ||
  /^shared\/api\/[^/]+\.ts$/.test(path) ||
  /^remote\/neurosurrogate\/physics\/[^/]+\.json$/.test(path);

test('the experiment page and reports/ do not use each other, both use lib/, the page does not read the declaration, and only the API types, the physical constants and the packages of local/package.json come from outside', () => {
  const crossing: string[] = [];
  for (const [place, allowed] of Object.entries(PLACES)) {
    for (const file of sources(place)) {
      const at = relative(import.meta.dir, file);
      for (const [, path] of readFileSync(file, 'utf8').matchAll(/(?:from |import\()'([^']+)'/g)) {
        if (path.startsWith('.')) {
          const target = resolve(dirname(file), path);
          const inside = allowed.some(a => relative(import.meta.dir, target).startsWith(a));
          if (!inside && !OPEN(relative(CODE, target))) crossing.push(`${at} → ${relative(CODE, target)}`);
          continue;
        }
        const name = path.startsWith('@') ? path.split('/').slice(0, 2).join('/') : path.split('/')[0]!;
        if (!/^(node|bun):/.test(name) && !DEPENDENCIES.includes(name)) crossing.push(`${at} → ${path}`);
      }
    }
  }
  expect(crossing).toEqual([]);
});
