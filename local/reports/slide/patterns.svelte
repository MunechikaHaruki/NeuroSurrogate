<!--
  研究報告のスライド（../slide.svx）の、一定の電流への発火の様式の図。左の列は細胞体へ、右の列は樹状突起へ入れたときで、元のモデル、KAM、KAM + NN の細胞体の膜電位を縦に並べる。
  右の列は、バースト 1 つの中の発火が見えるように時間を拡大する。値は API（実験 claims）から読む。
-->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { InputsReply } from '../../../shared/api/inputs.ts';
  import { ask } from '../../lib/app/api.ts';
  import { fitted, type Size } from '../../lib/draw/plot.ts';
  import { SERIES } from 'svx-kit/palette';
  import Cell from './cell.svelte';

  const ROWS = [
    { model: null, label: '元のモデル', color: SERIES[0]! },
    { model: 'kam', label: 'KAM', color: SERIES[1]! },
    { model: 'network', label: 'KAM + NN', color: SERIES[2]! },
  ];
  const COLUMNS: { input: string; point: number; label: string; injected: string; window: [number, number] }[] = [
    { input: 'steady', point: 2, label: '細胞体へ 0.5 nA', injected: 'soma', window: [0, 2000] },
    { input: 'dendrite', point: 0, label: '樹状突起へ 1.5 nA（拡大）', injected: 'c14', window: [1000, 1400] },
  ];
  const REPLACED = ['c05', 'c07', 'soma', 'c09', 'c11'];

  let replies = $state.raw<InputsReply[] | string>();
  $effect(() => {
    Promise.all(COLUMNS.map(c => ask('inputs', { experiment: 'claims', input: c.input, comp: 'soma', models: ['kam', 'network'], window: c.window }))).then(
      all => (replies = all),
      e => (replies = String(e)),
    );
  });

  function chart({ width }: Size, points: { x: number; y: number }[], color: string, domain: [number, number], last: boolean): Element {
    return Plot.plot({
      width,
      height: 74 + (last ? 36 : 0),
      marginLeft: 36,
      marginRight: 22,
      marginTop: 5,
      marginBottom: last ? 41 : 5,
      style: { background: 'transparent', fontFamily: 'inherit', fontSize: '14px' },
      x: { domain, axis: last ? 'bottom' : null, ticks: 4, label: '時刻 (ms)', labelAnchor: 'center', labelArrow: 'none' },
      y: { domain: [-85, 55], ticks: [-60, 0], tickSize: 3, label: null },
      marks: [Plot.line(points, { x: 'x', y: 'y', stroke: color, strokeWidth: 1.4, clip: true })],
    });
  }
</script>

{#if typeof replies === 'string'}
  <p>（図を読めない：{replies}）</p>
{:else if replies}
  {@const found = replies}
  <div class="grid">
    <span></span>
    {#each COLUMNS as c (c.input)}
      <div class="head">{c.label}<div class="cell"><Cell replaced={REPLACED} injected={c.injected} /></div></div>
    {/each}
    {#each ROWS as row, i (row.label)}
      <span class="name" style:color={row.color}>{row.label}</span>
      {#each COLUMNS as c, j (c.input)}
        <div {@attach fitted(size => chart(size, found[j]!.points[c.point]!.voltages.find(v => v.model === row.model)?.points ?? [], row.color, c.window, i === ROWS.length - 1), 400, 74)}></div>
      {/each}
    {/each}
  </div>
{:else}
  <p>（図を読んでいる）</p>
{/if}

<style>
  .grid {
    display: grid;
    grid-template-columns: 12cqw minmax(0, 1fr) minmax(0, 1fr);
    column-gap: 1.5cqw;
    align-items: start;
    font-size: 2.1cqw;
  }
  .head {
    text-align: center;
  }
  .cell {
    width: 22cqw;
    margin: 0 auto;
  }
  .name {
    padding-top: 2.4cqw;
    white-space: nowrap;
  }
</style>
