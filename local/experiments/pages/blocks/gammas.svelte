<!-- スライドの Γ の表。値は API（口 compare）から読み、マスを押すと、その 1 マスの中身（./cell/cell.svelte）を窓に重ねて開く。並べるモデルと電流は、置くスライドの図が渡す。 -->
<script lang="ts" module>
  /** 行のモデルと呼び名。 */
  export type Model = { model: string; label: string };
  /** 列：系列と、掃引の点の番号と、見出し（改行できる）。seed は、学習の種だけを変えたモデルの名前の末尾。 */
  export type Column = { input: string; point: number; label: string; seed?: string };
</script>

<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { CompareReply } from '../../../../shared/api/compare.ts';
  import { ask } from '../../../lib/app/api.ts';
  import Cell from './cell/cell.svelte';
  import { experiment } from './context.ts';

  let { rows, columns, name = '13cqw', pad = '1.4cqw', mean = false }: { rows: Model[]; columns: Column[]; /** 行の見出しの幅。 */ name?: string; /** マスの上下の余白。 */ pad?: string; /** 行の平均の列を添えるか。 */ mean?: boolean } = $props();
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
  /** モデルの名前 → 呼び名。種を変えたモデルは、列の見出しを添える。 */
  const labels = $derived(Object.fromEntries(rows.flatMap(r => [[r.model, r.label], ...columns.flatMap(c => (c.seed ? [[r.model + c.seed, `${r.label}（${seedOf(c)}）`]] : []))])));
  /** 列の見出しの最後の行（種）。 */
  const seedOf = (c: Column) => c.label.split('\n').at(-1)!;
  /** 窓に開くマスと、一緒に重ねるモデル。 */
  let picked = $state.raw<{ column: Column; model: string }>();
  let overlay = $state.raw<string[]>([]);
  function open(column: Column, model: string): void {
    picked = { column, model };
    overlay = [];
    opened.show({ title: `${labels[model]} × ${column.label.split('\n')[0]}`, body: detail });
  }
  /** 行の全部の列の Γ の平均。1 つでも無ければ出さない。 */
  function average(r: CompareReply, row: Model): string {
    const values = columns.map(c => r.series.find(s => s.input === c.input)?.cells[row.model + (c.seed ?? '')]?.[c.point]?.gamma ?? NaN);
    const sum = values.reduce((a, b) => a + b, 0) / values.length;
    return Number.isNaN(sum) ? '—' : sum.toFixed(2);
  }
  const shade = Plot.scale({ color: { type: 'diverging', scheme: 'RdBu', domain: [-1, 1], pivot: 0, clamp: true } });
</script>

{#snippet detail()}
  {#if picked}<Cell input={picked.column.input} point={picked.column.point} model={picked.model} {overlay} {labels} onOverlay={models => (overlay = models)} />{/if}
{/snippet}

<div class="grid" style:grid-template-columns="{name} repeat({columns.length}, minmax(0, 1fr)){mean ? ' 7cqw' : ''}" style:--pad={pad}>
  {#if typeof reply === 'string'}
    <p>表を読めない：{reply}</p>
  {:else if reply}
    <span></span>
    {#each columns as c, i (i)}<span class="head">{c.label}</span>{/each}
    {#if mean}<span class="head">平均</span>{/if}
    {#each rows as row (row.model)}
      <span class="name">{row.label}</span>
      {#each columns as c, i (i)}
        {@const model = row.model + (c.seed ?? '')}
        {@const cell = reply.series.find(s => s.input === c.input)?.cells[model]?.[c.point]}
        {@const g = cell?.gamma ?? null}
        {#if cell}<button type="button" class="cell" onclick={() => open(c, model)} style:background={g === null ? undefined : shade.apply(g)} style:color={g !== null && Math.abs(g) > 0.5 ? 'white' : undefined}>{cell.diverged ? '発散' : g === null ? '—' : g.toFixed(2).replace('-0.00', '0.00')}</button>{:else}<span></span>{/if}
      {/each}
      {#if mean}<span>{average(reply, row)}</span>{/if}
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
    line-height: 1.3;
    font-size: 1.6cqw;
    white-space: pre;
  }
  .name {
    text-align: left;
  }
  .cell {
    box-shadow: none;
    border: 0;
    border-radius: 0;
    background: var(--svx-line);
    padding: var(--pad) 0;
    color: inherit;
    font-size: inherit;
    line-height: inherit;
    font-variant-numeric: tabular-nums;
  }
  .cell:hover {
    outline: 0.2cqw solid var(--svx-ink);
  }
</style>
