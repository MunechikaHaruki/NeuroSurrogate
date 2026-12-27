<!-- 一定の電流での soma の膜電位。条件を 2 つずつ左右に並べる。2 秒の全体（../firing.svelte）は窓に重ねて開く。 -->
<script lang="ts">
  import Traces from '../../../../lib/draw/traces.svelte';
  import { experiment } from '../../blocks/context.ts';
  import Whole from '../firing.svelte';
  import { LINES } from './columns.ts';

  const opened = experiment();

  const HALVES = [
    [
      { input: 'steady', point: 0, label: '細胞体 0.1 nA' },
      { input: 'steady', point: 1, label: '細胞体 0.3 nA' },
    ],
    [
      { input: 'steady', point: 2, label: '細胞体 0.5 nA' },
      { input: 'dendrite', point: 0, label: '樹状突起 1.5 nA' },
    ],
  ];
</script>

{#snippet whole()}<Whole />{/snippet}

<div class="halves">
  {#each HALVES as conditions, i (i)}
    <div>
      {#each conditions as condition (condition.label)}
        <p>{condition.label}</p>
        <Traces experiment="claims" conditions={[condition]} rows={LINES} window={[0, 990]} fit={520} height={46} name="7em" />
      {/each}
    </div>
  {/each}
</div>
<p class="note">様式が同じでも、周期の小さなずれが積もって Γ が下がるので、一定の電流は波形で比べる。<button type="button" onclick={() => opened.show({ title: '一定の電流での膜電位（2 秒の全体）', body: whole })}>2 秒の全体</button></p>

<style>
  .halves {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3cqw;
    font-size: 1.6cqw;
    line-height: 1.3;
  }
  p {
    margin: 0;
    font-size: 2cqw;
  }
  .note {
    color: inherit;
    font-size: 1.9cqw;
  }
  button {
    margin-left: 1cqw;
    box-shadow: none;
    border: 0;
    background: none;
    padding: 0;
    color: var(--deck-accent);
    font-size: inherit;
    text-decoration: underline;
  }
</style>
