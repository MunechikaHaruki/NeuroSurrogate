// 今のスライドの検査：画面から同じ設定を書いても変わらず、原稿の区切りの見出しは語句だけ。読み書きそのものの検査は svx-kit が持つ。
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Glob } from 'bun';
import { readScript, withVoice } from 'svx-kit/slides/script';
import { sections } from 'svx-kit/slides/voice';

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

test('原稿の区切りの見出しは 1 枚に 3 つまでで、文にしない語句だけ。付けるなら最初の文から', () => {
  const broken = SLIDES.flatMap(({ path, source }) =>
    readScript(source).scripts.flatMap((script, at) => {
      const heads = sections(script);
      return [
        ...(heads.length > 3 ? [`${path} ${at + 1} 枚目に ${heads.length} つ`] : []),
        ...((heads[0]?.line ?? 0) > 0 ? [`${path} ${at + 1} 枚目の最初の文に見出しが無い`] : []),
        ...heads
          .filter(({ title }) => title.length > 30 || title.includes('。'))
          .map(({ title }) => `${path} ${at + 1} 枚目「${title}」`),
      ];
    }),
  );
  expect(broken).toEqual([]);
});
