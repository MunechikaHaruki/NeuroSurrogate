<!-- 実験のページの枠。問い 1 文を題にして、本文（実験ごとの ../<実験の id>.svelte）を置く。
  本文は素の HTML で書き、節は <h3>、式は {@html eq`…`}、表は <table>。組版はここの style が持つ。 -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { experiment } from './context.ts';

  let { question, children }: { /** この実験が答える問い。 */ question: string; children: Snippet } = $props();
  const opened = experiment();
</script>

<article class="not-prose">
  <header>
    <p>{opened.view.id}</p>
    <h2>{question}</h2>
  </header>
  {@render children()}
</article>

<style>
  /* 色は ../../lib/draw/palette.ts と同じ値 */
  article {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    min-width: 0;
    color: #273530;
    font-size: 0.9375rem;
    line-height: 1.75;
  }
  header p {
    color: #68736d;
    font-size: 0.75rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  header h2 {
    margin: 0;
    font-weight: 700;
    font-size: 1.25rem;
    line-height: 1.6;
  }
  article > :global(h3) {
    margin: 1.25rem 0 0;
    border-top: 1px solid #dce1d8;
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
  article > :global(.katex-display) {
    margin: 0;
    padding: 0.375rem 0 0.375rem 1.25rem;
    max-width: 52rem;
    overflow-x: auto;
    overflow-y: hidden;
  }
  article > :global(.katex-display > .katex) {
    text-align: left;
  }
  article > :global(.caption) {
    color: #68736d;
    font-size: 0.8125rem;
  }
  article > :global(table) {
    border-collapse: collapse;
    width: fit-content;
    max-width: 100%;
    font-size: 0.875rem;
  }
  article > :global(table :is(td, th)) {
    border-bottom: 1px solid #dce1d8;
    padding: 0.375rem 1.25rem 0.375rem 0;
    text-align: left;
    vertical-align: top;
  }
  article > :global(table th) {
    color: #68736d;
    font-weight: 500;
    font-size: 0.8125rem;
  }
  /* 部品のカードの中の表（自分で余白を持つ .not-prose の中は除く） */
  article :global(.card-body table) {
    border-collapse: collapse;
    font-size: 0.8125rem;
  }
  article :global(.card-body :is(td, th):not(.not-prose *)) {
    padding: 0.25rem 1.25rem 0.25rem 0;
    text-align: left;
  }
</style>
