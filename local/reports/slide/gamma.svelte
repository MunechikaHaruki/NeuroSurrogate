<!-- 研究報告のスライド（../slide.svx）の、変わる電流 9 本での一致率 Γ の表。見出しに、実際に入れた電流の波形を小さく添える。最後の列は 9 本の平均と標準偏差。値は API（実験 claims）から読む。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import { PALETTE } from 'svx-kit/palette';
  import type { CompareReply } from '../../../shared/api/compare.ts';
  import { ask } from '../../lib/app/api.ts';
  import { OTHERS, RANDOM, VARYING, deviation, gammasOf, mean } from './gamma.ts';

  const ROWS = [
    { model: 'kam', label: 'KAM' },
    { model: 'network', label: 'KAM + NN' },
  ];
  const shade = Plot.scale({ color: { type: 'diverging', scheme: 'RdBu', domain: [-1, 1], pivot: 0, clamp: true } });

  let reply = $state.raw<CompareReply | string>();
  $effect(() => {
    ask('compare', { experiment: 'claims', comp: 'soma' }).then(
      r => (reply = r),
      e => (reply = String(e)),
    );
  });

  /** 列の順の、見出しの波形（SVG の線の点の並び。横は 0〜100、縦は電流ごとの最小〜最大を 100〜0 にする）。 */
  let shapes = $state.raw<string[]>([]);
  $effect(() => {
    Promise.all(
      VARYING.map(async c => {
        const found = await ask('inputs', { experiment: 'claims', input: c.input, comp: 'soma', models: [], window: [0, c.span] });
        const points = found.points[c.point]!.current;
        const ys = points.map(p => p.y);
        const [low, high] = [Math.min(...ys), Math.max(...ys)];
        return points.map(p => `${(100 * p.x) / c.span},${(100 * (high - p.y)) / (high - low)}`).join(' ');
      }),
    ).then(
      all => (shapes = all),
      e => (reply = String(e)),
    );
  });
</script>

{#if typeof reply === 'string'}
  <p>（表を読めない：{reply}）</p>
{:else if reply}
  <div class="grid">
    <span></span><span class="head" style:grid-column="span {RANDOM.length}">ランダム（{RANDOM.length} 本）</span>
    {#each OTHERS as c (c.label)}<span class="head">{c.label}</span>{/each}
    <span class="head mean">平均 ± SD</span>
    <span class="name head">電流（一部）</span>
    {#each VARYING as c, i (`${c.input}/${c.point}`)}
      <svg viewBox="0 -4 100 108" preserveAspectRatio="none" aria-hidden="true"><polyline points={shapes[i] ?? ''} fill="none" stroke={PALETTE.ink} stroke-width="1.2" vector-effect="non-scaling-stroke" /></svg>
    {/each}
    <span></span>
    {#each ROWS as row (row.model)}
      {@const values = gammasOf(reply, row.model)}
      <span class="name">{row.label}</span>
      {#each values as value, i (i)}
        <span class="cell" style:background={shade.apply(value)} style:color={value > 0.6 ? 'white' : undefined}>{value.toFixed(2)}</span>
      {/each}
      <span class="mean">{mean(values).toFixed(2)} ± {deviation(values).toFixed(2)}</span>
    {/each}
  </div>
{:else}
  <p>（表を読んでいる）</p>
{/if}

<style>
  .grid {
    display: grid;
    grid-template-columns: 12cqw repeat(4, 5.6cqw) repeat(5, minmax(0, 1fr)) 13cqw;
    gap: 0.3cqw;
    align-items: center;
    font-size: 2.1cqw;
    text-align: center;
    white-space: nowrap;
  }
  svg {
    display: block;
    width: 100%;
    height: 4.5cqw;
    margin-bottom: 0.6cqw;
  }
  .head {
    font-size: 1.9cqw;
  }
  .name {
    text-align: left;
  }
  .cell {
    padding: 1cqw 0;
    font-variant-numeric: tabular-nums;
  }
  .mean {
    margin-left: 1cqw;
    font-weight: 700;
  }
</style>
