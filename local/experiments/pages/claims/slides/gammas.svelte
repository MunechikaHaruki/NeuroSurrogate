<!-- スライドの Γ の表。値は API（口 compare）から読み、マスを押すと、その 1 マスの中身（../../blocks/cell/cell.svelte）を窓に重ねて開く。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { CompareReply } from '../../../../../shared/api/compare.ts';
  import { ask } from '../../../../lib/app/api.ts';
  import Cell from '../../blocks/cell/cell.svelte';
  import { experiment } from '../../blocks/context.ts';
  import { MODELS, type Column } from './columns.ts';

  let { columns }: { columns: Column[] } = $props();
  const opened = experiment();
  const id = $derived(opened.view.id);

  let reply = $state.raw<CompareReply | string>();
  $effect(() => {
    void opened.version;
    ask('compare', { experiment: id, comp: 'soma' }).then(
      found => (reply = found),
      e => (reply = String(e)),
    );
  });
  const LABELS = Object.fromEntries(MODELS.map(m => [m.model, m.label]));
  /** 窓に開くマスと、一緒に重ねるモデル。 */
  let picked = $state.raw<{ column: Column; model: string }>();
  let overlay = $state.raw<string[]>([]);
  function open(column: Column, model: string): void {
    picked = { column, model };
    overlay = [];
    opened.show({ title: `${LABELS[model]} × ${column.label}`, body: detail });
  }
  const shade = Plot.scale({ color: { type: 'diverging', scheme: 'RdBu', domain: [-1, 1], pivot: 0, clamp: true } });
</script>

{#snippet detail()}
  {#if picked}<Cell input={picked.column.input} point={picked.column.point} model={picked.model} {overlay} labels={LABELS} onOverlay={models => (overlay = models)} />{/if}
{/snippet}

<div class="grid" style:grid-template-columns="13cqw repeat({columns.length}, minmax(0, 1fr))">
  {#if typeof reply === 'string'}
    <p>表を読めない：{reply}</p>
  {:else if reply}
    <span></span>
    {#each columns as c (c.label)}<span class="head">{c.label}</span>{/each}
    {#each MODELS as { model, label } (model)}
      <span class="name">{label}</span>
      {#each columns as c (c.label)}
        {@const cell = reply.series.find(s => s.input === c.input)?.cells[model]?.[c.point]}
        {@const g = cell?.gamma ?? null}
        <button type="button" class="cell" onclick={() => open(c, model)} style:background={g === null ? undefined : shade.apply(g)} style:color={g !== null && Math.abs(g) > 0.5 ? 'white' : undefined}>{cell?.diverged ? '発散' : g === null ? '—' : g.toFixed(2).replace('-0.00', '0.00')}</button>
      {/each}
    {/each}
  {:else}
    <p>（図を読んでいる）</p>
  {/if}
</div>

<style>
  .grid {
    display: grid;
    gap: 0.3cqw;
    align-items: center;
    font-size: 2.2cqw;
    text-align: center;
    white-space: nowrap;
  }
  .grid > p {
    grid-column: 1 / -1;
  }
  .head {
    font-size: 1.8cqw;
  }
  .name {
    text-align: left;
  }
  .cell {
    box-shadow: none;
    border: 0;
    border-radius: 0;
    background: var(--svx-line);
    padding: 1.4cqw 0;
    color: inherit;
    font-size: inherit;
    line-height: inherit;
    font-variant-numeric: tabular-nums;
  }
  .cell:hover {
    outline: 0.2cqw solid var(--svx-ink);
  }
</style>
