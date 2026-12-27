<!-- 左の experiments を開いたページ。文章は実験ごとに ./pages/<実験の id>.svx が書き（frontmatter の description が答える問い、本文が結果・比べた形の式・条件）、図と表は同じ名前のディレクトリの部品が描く。ここは開いている実験を渡し、問いを題にして組版する。
  スライド ./pages/<実験の id>/slides.svx を持つ実験は、見る画面をスライドだけにし、ページは下の「資料」に畳む（開くまで描かない）。スライドの図の詳しい中身は、窓 ./pages/blocks/popup.svelte に重ねて開く。
  結果の表（./pages/blocks/compare.svelte）のような、2 つ以上のページが使う部品は ./pages/blocks/ にあり、行と列と言葉はページの部品が決める。宣言の実験がみなページを持つことは ../viewer.test.ts が確かめる。 -->
<script lang="ts" module>
  import type { ExperimentView, Experiments } from '../../shared/api/experiments.ts';

  /** 実験のページが受け取るもの。実験（計算する機械が組んだ設定と組の状態。読み直すたびに入れ替わる）、run の数（増えたら読み直す）、比べ方の物差し。 */
  export type ExperimentProps = {
    view: ExperimentView;
    version: number;
    measures: Experiments['measures'];
  };
</script>

<script lang="ts">
  import type { Component } from 'svelte';
  import Deck from 'svx-kit/Deck.svelte';
  import { provide, type Popup } from './pages/blocks/context.ts';
  import PopupWindow from './pages/blocks/popup.svelte';

  /** 実験ごとのページ。metadata は frontmatter。 */
  const PAGES = import.meta.glob<{ default: Component; metadata: { description: string } }>('./pages/*.svx', { eager: true });

  /** 実験のスライド。無い実験はページをそのまま見せる。 */
  const SLIDES = import.meta.glob<{ default: Component }>('./pages/*/slides.svx', { eager: true });

  let { view, version, measures }: ExperimentProps = $props();
  /** 重ねて開いている窓の中身。 */
  let popup = $state.raw<Popup | null>(null);
  /** 資料を開いているか。 */
  let referring = $state(false);
  provide({
    get view() {
      return view;
    },
    get version() {
      return version;
    },
    get measures() {
      return measures;
    },
    show: content => (popup = content),
  });
  const page = $derived(PAGES[`./pages/${view.id}.svx`]);
  const slides = $derived(SLIDES[`./pages/${view.id}/slides.svx`]);
</script>

{#if page}
  {@const Page = page.default}
  <article class="not-prose">
    <header>
      <p>{view.id}</p>
      <h1>{page.metadata.description}</h1>
    </header>
    {#if !slides}<Page />{/if}
  </article>
  {#if slides}
    {@const Slides = slides.default}
    <Deck name={view.id}><Slides /></Deck>
    <details bind:open={referring}>
      <summary>資料</summary>
      {#if referring}<article class="not-prose"><Page /></article>{/if}
    </details>
  {/if}
  {#if popup}<PopupWindow content={popup} onclose={() => (popup = null)} />{/if}
{:else}
  <p class="note"><span class="font-mono">{view.id}</span> のページ（experiments/pages/{view.id}.svx）がまだ無い。</p>
{/if}

<style>
  article {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    min-width: 0;
    color: var(--svx-ink);
    font-size: 0.9375rem;
    line-height: 1.75;
  }
  header p {
    color: var(--svx-subtle);
    font-size: 0.75rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  header h1 {
    margin: 0;
    font-weight: 700;
    font-size: 1.25rem;
    line-height: 1.6;
  }
  details {
    margin-top: 1.5rem;
  }
  summary {
    cursor: pointer;
    color: var(--svx-subtle);
  }
  article > :global(h2) {
    margin: 1.25rem 0 0;
    border-top: 1px solid var(--svx-line);
    padding-top: 1rem;
    font-weight: 700;
    font-size: 1rem;
  }
  article > :global(p),
  article > :global(ul),
  article > :global(dl) {
    max-width: 52rem;
  }
  article > :global(ul) {
    padding-left: 1.25rem;
    list-style: disc;
  }
  /* 独立した式は本文と同じ左端から */
  article > :global(.math-display > .katex-display) {
    margin: 0;
    padding: 0.375rem 0 0.375rem 1.25rem;
    max-width: 52rem;
    overflow-x: auto;
    overflow-y: hidden;
  }
  article > :global(.math-display > .katex-display > .katex) {
    text-align: left;
  }
  /* 図のすぐ下の説明。svx では <div class="caption"> の中に段落で書く */
  article > :global(.caption) {
    max-width: 52rem;
    color: var(--svx-subtle);
    font-size: 0.8125rem;
  }
  article > :global(table) {
    border-collapse: collapse;
    width: fit-content;
    max-width: 100%;
    font-size: 0.875rem;
  }
  article > :global(table :is(td, th)) {
    border-bottom: 1px solid var(--svx-line);
    padding: 0.375rem 1.25rem 0.375rem 0;
    text-align: left;
    vertical-align: top;
  }
  article > :global(table th) {
    color: var(--svx-subtle);
    font-weight: 500;
    font-size: 0.8125rem;
  }
  /* 部品のカードの中の表（自分で余白を持つ .not-prose の中は除く） */
  article :global(.card-body table) {
    border-collapse: collapse;
    font-size: 0.8125rem;
  }
  article :global(.card-body :is(td, th):not(.card-body .not-prose *)) {
    padding: 0.25rem 1.25rem 0.25rem 0;
    text-align: left;
  }
</style>
