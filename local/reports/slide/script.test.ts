// 今のスライドの検査：画面から同じ設定を書いても変わらず、要点は語句だけ。読み書きそのものの検査は svx-kit が持つ。
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Glob } from 'bun';
import { readPoints, readScript, withVoice } from 'svx-kit/slides/script';

/** 今のスライド（frontmatter に slides: true を持つ ../ と ../<まとまり>/ の svx）の名前と中身。 */
const SLIDES = [...new Glob('**/*.svx').scanSync(join(import.meta.dir, '..'))]
  .filter(path => path.split('/').length <= 2 && !path.startsWith('scratch/'))
  .map(path => ({ path, source: readFileSync(join(import.meta.dir, '..', path), 'utf8') }))
  .filter(({ source }) => /^slides: true$/m.test(source.split(/^---$/m)[1] ?? ''));

test('今のスライドがある', () => {
  expect(SLIDES.map(s => s.path)).toContain('slide.svx');
});

test('今のスライドも、同じ設定を書けば 1 字も変わらない', () => {
  for (const { source } of SLIDES) expect(withVoice(source, readScript(source).voice!)).toBe(source);
});

test('今のスライドの要点は 1 枚に 3 つまでで、文にしない語句だけ', () => {
  const broken = SLIDES.flatMap(({ path, source }) =>
    readPoints(source).flatMap((points, at) => [
      ...(points.length > 3 ? [`${path} ${at + 1} 枚目に ${points.length} つ`] : []),
      ...points
        .filter(point => point.length > 30 || point.includes('。'))
        .map(point => `${path} ${at + 1} 枚目「${point}」`),
    ]),
  );
  expect(broken).toEqual([]);
});
