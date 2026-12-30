<!--
  研究報告のスライド（./index.svx）の、一定の電流への発火の様式の図。左の列は細胞体へ、右の列は樹状突起へ入れたときで、元のモデル、KAM、KAM + NN の細胞体の膜電位を縦に並べる。
  右の列は、バースト 1 つの中の発火が見えるように時間を拡大する。各行の下に、最初の 200 ms を除いた 2 s までの数値を添える（発火とバーストの数え方は宣言の measures）。値は API（実験 claims）から読む。
-->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { InputsReply } from '../../../shared/api/inputs.ts';
  import type { Measures } from '../../../shared/api/measures.ts';
  import { ask } from '../../lib/app/api.ts';
  import { fitted, type Size } from '../../lib/draw/plot.ts';
  import { SERIES } from 'svx-kit/palette';

  const ROWS = [
    { model: null, label: '元のモデル', color: SERIES[0]! },
    { model: 'kam', label: 'KAM', color: SERIES[1]! },
    { model: 'network', label: 'KAM + NN', color: SERIES[2]! },
  ];
  const COLUMNS: { input: string; point: number; label: string; window: [number, number] }[] = [
    { input: 'steady', point: 2, label: '細胞体へ 0.5 nA', window: [0, 2000] },
    { input: 'dendrite', point: 0, label: '樹状突起へ 1.5 nA（時間を拡大）', window: [1000, 1400] },
  ];

  let replies = $state.raw<InputsReply[] | string>();
  let measures = $state.raw<Measures>();
  $effect(() => {
    ask('measures', {}).then(
      m => (measures = m),
      e => (replies = String(e)),
    );
    Promise.all(COLUMNS.map(c => ask('inputs', { experiment: 'claims', input: c.input, comp: 'soma', models: ['kam', 'network'], window: [0, 2000] }))).then(
      all => (replies = all),
      e => (replies = String(e)),
    );
  });

  /** 数え始める時刻 [ms]。 */
  const SETTLED = 200;
  const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

  /** 落ち着いた後の発火の間隔の平均とばらつき（SD ÷ 平均）、1 バーストの発火の数、バーストの周期。 */
  function summary(points: { x: number; y: number }[], { spikeLine, burstGap }: Measures) {
    const times = points.filter((p, i) => i > 0 && points[i - 1]!.y < spikeLine && p.y >= spikeLine && p.x >= SETTLED).map(p => p.x);
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    const interval = average(gaps);
    const spread = Math.sqrt(average(gaps.map(g => (g - interval) ** 2))) / interval;
    const starts = times.filter((t, i) => i === 0 || t - times[i - 1]! >= burstGap);
    return { interval, spread, spikes: times.length / starts.length, period: average(starts.slice(1).map((t, i) => t - starts[i]!)) };
  }

  function chart({ width }: Size, points: { x: number; y: number }[], color: string, domain: [number, number], last: boolean): Element {
    return Plot.plot({
      width,
      height: 44 + (last ? 16 : 0),
      marginLeft: 36,
      marginRight: 22,
      marginTop: 5,
      marginBottom: last ? 20 : 4,
      style: { background: 'transparent', fontFamily: 'inherit', fontSize: '14px' },
      x: { domain, axis: last ? 'bottom' : null, ticks: 3, label: null },
      y: { domain: [-85, 55], ticks: [-60, 0], tickSize: 3, label: null },
      marks: [Plot.line(points, { x: 'x', y: 'y', stroke: color, strokeWidth: 1.4, clip: true })],
    });
  }
</script>

{#if typeof replies === 'string'}
  <p>（図を読めない：{replies}）</p>
{:else if replies && measures}
  {@const found = replies}
  {@const counting = measures}
  <div class="grid">
    <span></span>
    {#each COLUMNS as c (c.input)}
      <div class="head">{c.label}</div>
    {/each}
    {#each ROWS as row, i (row.label)}
      <span class="name" style:color={row.color}>{row.label}</span>
      {#each COLUMNS as c, j (c.input)}
        {@const points = found[j]!.points[c.point]!.voltages.find(v => v.model === row.model)?.points ?? []}
        {@const s = summary(points, counting)}
        <div>
          <div {@attach fitted(size => chart(size, points, row.color, c.window, i === ROWS.length - 1), 270, 44)}></div>
          <div class="numbers" style:color={row.color}>{c.input === 'steady' ? `発火の間隔 ${s.interval.toFixed(0)} ms、ばらつき ${s.spread.toFixed(2)}` : `1 バースト ${s.spikes.toFixed(1)} 発、周期 ${s.period.toFixed(0)} ms`}</div>
        </div>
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
  .numbers {
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .name {
    padding-top: 1.6cqw;
    white-space: nowrap;
  }
</style>
