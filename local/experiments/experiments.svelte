<!-- 左の experiments を開いたページ。中身は実験ごとに ./pages/<実験の id>.svelte が書き（問い、結果、比べた形の式、条件）、ここは開いている実験を渡して置くだけ。
  結果の表（./pages/blocks/compare.svelte）のような、2 つ以上のページが使う部品は ./pages/blocks/ にあり、行と列と言葉はページが決める。宣言の実験がみなページを持つことは ../viewer.test.ts が確かめる。 -->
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
  import { provide } from './pages/blocks/context.ts';

  /** 実験ごとのページ。 */
  const PAGES = import.meta.glob<{ default: Component }>('./pages/*.svelte', { eager: true });

  let { view, version, measures }: ExperimentProps = $props();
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
  });
  const page = $derived(PAGES[`./pages/${view.id}.svelte`]);
</script>

{#if page}
  {@const Page = page.default}
  <Page />
{:else}
  <p class="note"><span class="font-mono">{view.id}</span> のページ（experiments/pages/{view.id}.svelte）がまだ無い。</p>
{/if}
