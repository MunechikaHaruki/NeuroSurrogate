// ビューアの状態。左の目次（./nav.svelte）と本文（../viewer.svelte）が同じものを読む。置く画面が一つ作り、二つの部品に渡す。
// 目次と実験は API が組んで返し、ここは宣言も run の形も読まない。active のあいだだけ、目次と開いているものを 5 秒ごとに読み直し、
// run が増えたときだけ図の答えを忘れて読み直させる（version）。active でなければ、目次を一度読むだけで問い合わせない。
import type { Component } from 'svelte';
import { filesAt, type Files } from 'svx-kit/slides/files';
import type { Hear } from 'svx-kit/slides/voice';
import { parse } from 'yaml';
import type { ExperimentView, Experiments, Rerun } from '../../shared/api/experiments.ts';
import { call, connect, forget } from '../lib/app/api.ts';
import { setCover, type Cover } from '../lib/app/cover.ts';
import type { Feedback } from '../lib/app/feedback.ts';
import { hash } from '../lib/app/hash.svelte.ts';
import type { Page, SvxMeta } from '../lib/app/report.ts';
import { connectThesis } from '../lib/app/thesis.ts';

/** Svelte のページ ../reports/[<まとまり>/]<名前>/index.svelte。module の page が道案内の一文を出す。 */
const SVELTE_PAGES = import.meta.glob<{ default: Component; page: Page }>(
  ['../reports/*/index.svelte', '../reports/*/*/index.svelte', '!../reports/scratch/**'],
  { eager: true },
);
/** svx の report ../reports/[<まとまり>/]<名前>/index.svx を読み込む関数。開いたときだけ呼ぶ。 */
const SVX_REPORTS = import.meta.glob<{ default: Component }>([
  '../reports/*/index.svx',
  '../reports/*/*/index.svx',
  '!../reports/scratch/**',
]);
/** 同じ svx の原文。目次は frontmatter だけを読み、本体（と置く図の計算）は開いたときに読み込む。 */
const SVX_SOURCES = import.meta.glob<string>(
  ['../reports/*/index.svx', '../reports/*/*/index.svx', '!../reports/scratch/**'],
  {
    eager: true,
    query: '?raw',
    import: 'default',
  },
);
/** svx の原文の frontmatter（--- で囲んだ先頭の YAML）。 */
const frontmatter = (source: string) => parse(source.split(/^---$/m)[1] ?? '') as SvxMeta;

/** パス ../reports/[<まとまり>/]<名前>/index.<拡張子> から report の名前と、まとまり（直下なら空）。 */
function placeOf(path: string): { name: string; group: string } {
  const parts = path.replace(/^\.\.\/reports\/|\/index\.(svelte|svx)$/g, '').split('/');
  return { name: parts.at(-1)!, group: parts.length > 1 ? parts[0]! : '' };
}
const sveltePages = Object.entries(SVELTE_PAGES).map(([path, m]) => ({ ...placeOf(path), ...m.page, page: m.default }));
const svxReports = Object.entries(SVX_REPORTS).map(([path, load]) => ({
  ...placeOf(path),
  ...frontmatter(SVX_SOURCES[path]!),
  load,
}));

/** 実験の段階：本人のもの、エージェントの試行錯誤、動作確認。ページの frontmatter の stage が持ち、目次はこの順にまとめる。hidden は、開いているときのほかは目次に出さない。 */
const STAGES = { main: '本番', sandbox: '砂場', hidden: '動作確認' };
type Stage = keyof typeof STAGES;
/** 実験のページ ../experiments/pages/<実験の id>.svx の原文から、id ごとの段階。 */
const stageOf = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../experiments/pages/*.svx', { eager: true, query: '?raw', import: 'default' }),
  ).map(([path, source]) => [
    path
      .split('/')
      .at(-1)!
      .replace(/\.svx$/, ''),
    (parse(source.split(/^---$/m)[1] ?? '') as { stage: Stage }).stage,
  ]),
);

/** 書き物のまとまりの、目次に出す呼び名。無いまとまりはディレクトリの名前で出す。 */
const GROUPS: Record<string, string> = { papers: '原典', materials: '手法の素材' };

/** 状態を見に行く間隔（ms）。 */
export const POLL = 5000;

/** 目次の一行。name は URL の #、title は代わりに出す題。実験なら、置き場ごとの進み progress（使わない置き場は省く）と、回し直しにかかる時間の目安 time を、書き物なら slides（スライドか）を添える。 */
export type Item = {
  name: string;
  title?: string;
  group: string;
  description?: string;
  progress?: { place: string; done: number; total: number }[];
  time?: string;
  slides?: boolean;
};

/** 回し直しの目安。回した run の計算にかかった時間の和。 */
function timeText({ seconds }: Rerun): string {
  return seconds < 90 ? `${Math.round(seconds)}秒` : `${Math.round(seconds / 60)}分`;
}

/** 読み直した答えの中身が前と同じなら、前のものを返す（同じ中身で図を描き直させない）。 */
const keep = <T>(before: T, next: T): T => (JSON.stringify(before) === JSON.stringify(next) ? before : next);

/**
 * 置く画面が渡すもの。endpoint は中継の URL（{ op, body } を POST すると API の口 op の答えを返す。../lib/app/api.ts）、
 * thesis は修論を組む口の URL（無ければ修論は組めない）、script はスライドの原稿と声の設定を書き戻す口の URL（無ければ原稿は読むだけ）、hear は声を文字にする口（無ければ原稿を声で言い直せない）、cover はスライドの表紙に出す発表者（無ければ出さない）、
 * feedback は書き物の名前ごとの、受けた指摘（無ければ出さない）。
 */
type Links = { endpoint: string; thesis?: string; script?: string; hear?: Hear; cover?: Cover; feedback?: Record<string, Feedback[]> };

export class Viewer {
  /** 実験の目次（読み直すたびに入れ替わる）。 */
  nav = $state.raw<Experiments | null>(null);
  /** 開いている実験（実験を開いていなければ null）。読み直すたびに入れ替わる。 */
  view = $state.raw<ExperimentView | null>(null);
  /** 完成した run の数。増えたら図の答えを忘れて読み直させる。 */
  version = $state(0);
  error = $state('');
  /** スライドの原稿の置き場。置く画面が口を渡さなければ無く、原稿は読むだけになる。 */
  scripts: Files | undefined;
  /** 声を文字にする口。置く画面が渡さなければ無く、原稿を声で言い直せない。 */
  hear: Hear | undefined;
  /** 書き物の名前ごとの、受けた指摘。 */
  private feedback: Record<string, Feedback[]>;
  /** 本文を見せているか。置く画面がほかのものを開いているあいだは偽。 */
  active = $state(false);

  /** 開いているもの。URL の # の頭（実験の id か report の名前）。 */
  opened = $derived(this.openedOf(this.nav, hash().split('/')[0]!));
  experiment = $derived(this.nav?.experiments.find(e => e.id === this.opened));
  svxReport = $derived(svxReports.find(r => r.name === this.opened));
  sveltePage = $derived(sveltePages.find(r => r.name === this.opened));

  /** 左の目次の二つ。宣言の実験を段階ごとにまとめた experiments と、svx の report と Svelte のページを、直下を先に、まとまりごとに名前の順に並べた reports。fold なら、まとまりを畳んで出す（直下だけが見えている）。 */
  layers = $derived<{ title: string; note: string; fold: boolean; items: Item[] }[]>([
    {
      title: 'experiments',
      note: '宣言の実験をそのまま見る',
      fold: false,
      items: (Object.keys(STAGES) as Stage[]).flatMap(stage =>
        (this.nav?.experiments ?? [])
          .filter(e => stageOf[e.id] === stage && (stage !== 'hidden' || e.id === this.opened))
          .map(e => ({
            name: e.id,
            group: STAGES[stage],
            progress: Object.entries(e.rerun.places)
              .map(([place, count]) => ({ place, ...count }))
              .filter(p => p.total > 0),
            time: timeText(e.rerun),
          })),
      ),
    },
    {
      title: 'reports',
      note: '結果と考えをまとめる',
      fold: true,
      items: [...sveltePages.map(p => ({ ...p, title: undefined, slides: false })), ...svxReports]
        .sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name))
        .map(({ name, title, group, description, slides }) => ({
          name,
          title,
          group: GROUPS[group] ?? group,
          description,
          slides,
        })),
    },
  ]);

  constructor({ endpoint, thesis = '', script = '', hear, cover, feedback = {} }: Links) {
    connect(endpoint);
    connectThesis(thesis);
    this.scripts = script ? filesAt(script) : undefined;
    this.hear = hear;
    setCover(cover);
    this.feedback = feedback;
  }

  /** 書き物 name が受けた指摘。 */
  feedbackOf = (name: string): Feedback[] => this.feedback[name] ?? [];

  /** # が空なら最初の実験。知らない名前はそのまま返し、本文が無いと言う（黙って別のものを開かない）。 */
  private openedOf(current: Experiments | null, head: string): string {
    return head || (current?.experiments[0]?.id ?? '');
  }

  /** 目次と、active なら開いている実験を読み直す。run が増えていれば図の答えを忘れる。 */
  private async refresh(): Promise<void> {
    const current = await call('experiments', {});
    if (current.runs !== this.version) {
      forget();
      this.version = current.runs;
    }
    this.nav = keep(this.nav, current);
    if (this.active) {
      const head = this.openedOf(current, hash().split('/')[0]!);
      const next = current.experiments.some(e => e.id === head) ? await call('experiment', { experiment: head }) : null;
      this.view = keep(this.view, next);
    }
    this.error = '';
  }

  read = (): Promise<void> =>
    this.refresh().catch((e: unknown) => {
      this.error = e instanceof Error ? e.message : String(e);
    });

  /** active のあいだの読み直しを始め、止める手続きを返す。$effect か onMount から呼ぶ。 */
  start = (): (() => void) => {
    const timer = setInterval(() => this.active && void this.read(), POLL);
    return () => clearInterval(timer);
  };
}
