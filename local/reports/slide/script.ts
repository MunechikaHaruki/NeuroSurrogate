// スライドの原稿と声の設定を、画面から読み書きする口の、ファイルの決め方。読み書きそのものは svx-kit がする。
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { scriptsIn } from 'svx-kit/slides/script';

const REPORTS = resolve(import.meta.dirname, '..');

/** report の名前の svx。ビューアと同じく、直下か一段のまとまり <まとまり>/ の中の <名前>/index.svx を探す（作業場 scratch/ は除く）。 */
function fileOf(name: string): string {
  if (!/^[\w-]+$/.test(name)) throw new Error(`${name} は report の名前でない`);
  const groups = readdirSync(REPORTS, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name !== 'scratch')
    .map(entry => join(REPORTS, entry.name));
  const found = [REPORTS, ...groups].map(dir => join(dir, name, 'index.svx')).find(path => existsSync(path));
  if (!found) throw new Error(`report ${name} の svx が無い`);
  return found;
}

/** report の原稿の読み書き。 */
export const reportScripts = scriptsIn(fileOf);
