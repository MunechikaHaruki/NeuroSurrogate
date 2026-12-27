<!-- スライドの膜電位の図。条件ごとの波形（lib/draw/traces.svelte）を左右 2 列に、上から下へ並べる。 -->
<script lang="ts">
  import Traces from '../../../lib/draw/traces.svelte';
  import { experiment } from './context.ts';

  type Condition = { input: string; point: number; label: string };
  type Line = { model: string | null; label: string; color: string };
  let { conditions, rows, window, height = 46, name = '7em' }: { conditions: Condition[]; rows: Line[]; window: [number, number]; /** 1 本の高さ。 */ height?: number; /** 線の名前の幅。 */ name?: string } = $props();
  const opened = experiment();
  const half = $derived(Math.ceil(conditions.length / 2));
</script>

<div class="halves">
  {#each [conditions.slice(0, half), conditions.slice(half)] as column, i (i)}
    <div>
      {#each column as condition (condition.label)}
        <p>{condition.label}</p>
        <Traces experiment={opened.view.id} conditions={[condition]} {rows} {window} fit={520} {height} {name} />
      {/each}
    </div>
  {/each}
</div>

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
</style>
