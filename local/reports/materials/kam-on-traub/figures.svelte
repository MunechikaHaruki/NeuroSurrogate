<!-- スライド kam-on-traub（../kam-on-traub.svx）が置く図。図の名前 name を受け、その場で計算する図を描く：入力の電流は inputs.svelte、
  Traub で KAM を試す群分けと比較は comparison.svelte、群分けごとの i-f カーブは ifcurve.svelte（both は比べを左、群分けを右に並べる）、
  区画の種類ごとのまとめる組は compartments.svelte、ゲートの性質は gates.svelte、定常値と時定数の曲線は curves.svelte、1 細胞の状態の数は states.svelte。群分けと比較は、スライドに収まるよう左に図と表、右に操作欄を置く。 -->
<script lang="ts">
  import Inputs from './inputs.svelte';
  import Comparison from './comparison.svelte';
  import IfCurve from './ifcurve.svelte';
  import Compartments from './compartments.svelte';
  import Gates from './gates.svelte';
  import Curves from './curves.svelte';
  import States from './states.svelte';

  let { name }: { name: string } = $props();
</script>

{#if name === 'inputs'}
  <Inputs />
{:else if name === 'if'}
  <div class="if"><IfCurve /></div>
{:else if name === 'both'}
  <div class="both">
    <div class="pane"><Comparison name="comparison" /></div>
    <div class="pane"><Comparison name="grouping" /></div>
  </div>
{:else if name === 'compartments'}
  <Compartments />
{:else if name === 'gates'}
  <Gates />
{:else if name === 'steady' || name === 'tau'}
  <div class="curves"><Curves kind={name} /></div>
{:else if name === 'states'}
  <States />
{:else if name === 'grouping' || name === 'comparison'}
  <div class="on-slide">
    <Comparison {name} />
  </div>
{:else}
  <p class="caution">図 {name} は kam-on-traub の図に無い</p>
{/if}

<style>
  .curves {
    font-size: 0.75em;
    --plot-height: 300;
  }
  .if {
    font-size: 0.75em;
    --plot-height: 420;
  }
  /* 比べ（左）と群分け（右）を 1 枚に並べる */
  .both {
    display: grid;
    grid-template-columns: 3fr 2fr;
    column-gap: 1.5em;
    align-items: start;
    font-size: 0.7em;
    --plot-height: 200;
  }
  .pane {
    display: flex;
    flex-direction: column;
    gap: 0.4em;
    min-width: 0;
  }
  .pane :global(details) {
    display: none;
  }
  .pane :global(.note) {
    font-size: 0.85em;
    margin: 0;
  }
  .pane :global(table) {
    display: block;
    max-height: 18cqw;
    overflow-y: auto;
  }
  .pane :global(.controls) {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.3em 1em;
  }
  .on-slide {
    display: grid;
    grid-template-columns: 3fr 2fr;
    column-gap: 1.5em;
    align-items: start;
    font-size: 0.75em;
    --plot-height: 220;
  }
  .on-slide > :global(*) {
    grid-column: 1;
  }
  .on-slide > :global(.controls) {
    grid-column: 2;
    grid-row: 1 / span 6;
  }
  .on-slide > :global(.note) {
    font-size: 0.85em;
  }
  .on-slide > :global(details) {
    display: none;
  }
  .on-slide > :global(table) {
    display: block;
    max-height: 30cqw;
    overflow-y: auto;
  }
</style>
