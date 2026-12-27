<!-- 1 細胞あたりの VRAM の内訳（口 bench）。並列数ごとに、持ち越す状態とカーネルを積む。一番少ない並列数は資料だけに置く。rows は上から並べるモデル（元のモデルは null）、margin はその名前の幅。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { BenchReply } from '../../../../shared/api/bench.ts';
  import { ask } from '../../../lib/app/api.ts';
  import { axis, fitted, PLOT_STYLE, type Size } from '../../../lib/draw/plot.ts';
  import { PALETTE, SERIES } from 'svx-kit/palette';
  import { experiment } from './context.ts';

  let { rows, margin = 100 }: { rows: { model: string | null; label: string }[]; margin?: number } = $props();

  const STATE = '持ち越す状態';
  const KERNEL = 'カーネル（並列数で割った分）';
  const opened = experiment();

  let reply = $state.raw<BenchReply | string>();
  $effect(() => {
    void opened.version;
    ask('bench', { experiment: opened.view.id, detail: false }).then(
      found => (reply = found),
      e => (reply = String(e)),
    );
  });

  /** 並列数ごとの横棒。右の数は状態とカーネルの和。 */
  function chart({ width, height }: Size, { benches }: BenchReply): Element {
    const fewest = Math.min(...benches.flatMap(b => b.summary.map(s => s.cells)));
    const totals = benches.flatMap(b => {
      const model = rows.find(l => l.model === b.model)?.label ?? b.name;
      return b.summary.flatMap(s => (s.perCell && s.cells > fewest ? [{ model, cells: s.cells, ...s.perCell }] : []));
    });
    const parts = totals.flatMap(t => [
      { ...t, part: STATE, bytes: t.state },
      { ...t, part: KERNEL, bytes: t.kernel },
    ]);
    return Plot.plot({
      width,
      height,
      marginLeft: margin,
      marginRight: 70,
      marginBottom: 42,
      style: { ...PLOT_STYLE, fontSize: '15px' },
      fy: { label: null, axis: null },
      y: { domain: rows.map(l => l.label), label: null, tickSize: 0 },
      x: axis('1 細胞あたりの VRAM (B)'),
      color: { domain: [STATE, KERNEL], range: [PALETTE.neutral, SERIES[1]!] },
      marks: [
        Plot.barX(parts, { fy: 'cells', y: 'model', x: 'bytes', fill: 'part', order: [STATE, KERNEL] }),
        Plot.text(totals, { fy: 'cells', y: 'model', x: t => t.state + t.kernel, text: t => Math.round(t.state + t.kernel).toLocaleString(), dx: 5, textAnchor: 'start' }),
        Plot.text([...new Set(totals.map(t => t.cells))], { fy: n => n, text: n => `${n.toLocaleString()} 細胞`, frameAnchor: 'top-right', dx: 65, dy: 2 }),
      ],
    });
  }
</script>

<div>
  {#if typeof reply === 'string'}
    <p>実測を読めない：{reply}</p>
  {:else if reply}
    {@const found = reply}
    <p class="legend"><span style:color={PALETTE.neutral}>■</span> {STATE}　<span style:color={SERIES[1]}>■</span> {KERNEL}</p>
    <div {@attach fitted(size => chart(size, found), 900, 285)}></div>
  {:else}
    <p>（図を読んでいる）</p>
  {/if}
</div>

<style>
  .legend {
    margin: 0;
    font-size: 1.8cqw;
  }
</style>
