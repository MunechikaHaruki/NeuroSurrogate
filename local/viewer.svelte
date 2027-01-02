<!--
  ビューアの本文。左の目次（./viewer/nav.svelte）で選んだものを描く。状態（./viewer/state.svelte.ts の Viewer）は置く画面が一つ作り、目次とここに渡して、左列と本文に置くだけにする。
  並べるのは 2 つ。実験の画面： ./experiments/experiments.svelte（宣言 config/experiments.ts の実験 1 つのページ。文章は ./experiments/pages/<実験の id>.svx、図と表は同じ名前のディレクトリ、2 つ以上のページが使う部品は ./experiments/pages/blocks/）、
  書き物：./reports/（人が文章を書く svx の report と、Svelte のページ（修論 thesis など）。1 つが 1 つのディレクトリ <名前>/ で、本文は index.svx か index.svelte、置く図と計算と原稿はその隣。
  どちらも一段のディレクトリ <まとまり>/ に束ねてよい）。目次は、実験をページの frontmatter の stage（段階）ごとに、書き物をまとまりごとに字下げして並べる。
  画面に出ない仕組み（API への口、URL の # の読み取り、選び方、report の約束）は ./lib/app/、描く部品（グラフの土台、決まった形の図、数式、枠）は ./lib/draw/（色、カード、スライドの枠は svx-kit）、固まる前の試作の作業場（Git の外。目次に出さず、置く画面が並べる）は ./reports/scratch/。実験の画面と書き物は互いを使わず、両方が ./lib/ を使う。
  URL の # で開くものを選ぶ：無ければ最初の実験、当たらなければ無いと出す、#<実験の id> で実験、#<report の名前> で report。置き方は ./viewer.test.ts が確かめる。
-->
<script lang="ts">
  import './viewer.css';
  import Experiment from './experiments/experiments.svelte';
  import Deck from 'svx-kit/Deck.svelte';
  import { call } from './lib/app/api.ts';
  import Feedback from './viewer/feedback.svelte';
  import type { Viewer } from './viewer/state.svelte.ts';

  let { viewer }: { viewer: Viewer } = $props();
  const { nav, view, version, experiment, svxReport, sveltePage } = $derived(viewer);

  // ここが置かれているあいだだけ読み直す
  $effect(() => {
    viewer.active = true;
    const stop = viewer.start();
    return () => {
      viewer.active = false;
      stop();
    };
  });
  // 開くものを替えたらすぐ読む
  $effect(() => {
    void viewer.opened;
    void viewer.read();
  });
</script>

<div class="viewer">
  {#if sveltePage}
    {@const SveltePage = sveltePage.page}
    <header>
      <h2 class="!mt-0 font-mono">
        {#if sveltePage.group}<span class="font-normal text-subtle">{sveltePage.group}/</span>{/if}{sveltePage.name}
      </h2>
      <p>{sveltePage.description}</p>
    </header>
    {#key sveltePage.name}<Feedback groups={viewer.feedbackOf(sveltePage.name)}><SveltePage /></Feedback>{/key}
  {:else if svxReport?.slides}
    {#key svxReport.name}
      {#await svxReport.load()}<p class="note">読み込んでいる。</p>{:then { default: SvxPage }}<Feedback groups={viewer.feedbackOf(svxReport.name)}><Deck name={svxReport.name} voice={svxReport.voice} files={viewer.scripts} hear={viewer.hear} relay={body => call('talk', body)}><SvxPage /></Deck></Feedback>{/await}
    {/key}
  {:else if svxReport}
    <header>
      <h2 class="!mt-0 font-mono">
        {#if svxReport.group}<span class="font-normal text-subtle">{svxReport.group}/</span>{/if}{svxReport.name}
      </h2>
    </header>
    <article class="prose-column w-full min-w-0">
      {#key svxReport.name}
        {#await svxReport.load()}<p class="note">読み込んでいる。</p>{:then { default: SvxPage }}<SvxPage />{/await}
      {/key}
    </article>
  {:else if !nav}
    <p class="note">{viewer.error ? `停止：${viewer.error}` : '目次を読んでいる。'}</p>
  {:else if experiment}
    {#if view?.id === experiment.id}
      {#key experiment.id}<Experiment {view} {version} measures={nav.measures} />{/key}
    {:else}
      <p class="note">実験を読んでいる。</p>
    {/if}
  {:else}
    <p class="note">「{viewer.opened}」という実験も書き物も無い。</p>
  {/if}
</div>
