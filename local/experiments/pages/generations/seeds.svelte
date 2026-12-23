<!-- 学習の種を変えたときの Γ の幅。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { CompareReply } from '../../../../shared/api/compare.ts';
  import { ask } from '../../../lib/app/api.ts';
  import { later } from '../../../lib/app/selection.svelte.ts';
  import { SERIES } from '../../../lib/draw/palette.ts';
  import { axis, plot, PLOT_BASE, type Size } from '../../../lib/draw/plot.ts';
  import { experiment } from '../blocks/context.ts';
  import { ROWS } from './rows.ts';

  /** 種ごとの Γ の図に並べる電流。 */
  const INPUTS = [
    { input: 'kistler', label: '揺らぐ' },
    { input: 'quasi', label: '準周期' },
  ];
  const SEEDS = ['', '-s1', '-s2'];

  const opened = experiment();
  let reply = $state.raw<CompareReply | string>();
  $effect(() => {
    const request = { experiment: opened.view.id, comp: 'soma' };
    void opened.version;
    return later(
      () => ask('compare', request),
      value => (reply = value),
    );
  });

  /** 種ごとの Γ。発散した点は Γ を持たないので、0 の所に × で描く。 */
  function seedChart({ width }: Size, r: CompareReply): Element {
    const points = [];
    for (const row of ROWS)
      for (const { input, label } of INPUTS)
        for (const seed of SEEDS) {
          const cell = r.series.find(s => s.input === input)?.cells[row.model + seed]?.[0];
          if (cell) points.push({ model: row.label, input: label, gamma: cell.gamma ?? 0, diverged: cell.diverged });
        }
    return Plot.plot({
      ...PLOT_BASE,
      width,
      height: 220,
      marginLeft: 170,
      marginTop: 30,
      fx: { domain: INPUTS.map(c => c.label), label: null, padding: 0.08 },
      x: { ...axis('Γ'), domain: [Math.min(0, ...points.map(p => p.gamma)), 1], grid: true },
      y: { domain: ROWS.map(row => row.label), label: null },
      marks: [
        Plot.dot(points, { filter: p => !p.diverged, fx: 'input', x: 'gamma', y: 'model', r: 5, fill: SERIES[1], fillOpacity: 0.6 }),
        Plot.dot(points, { filter: p => p.diverged, fx: 'input', x: 'gamma', y: 'model', r: 5, symbol: 'times', stroke: SERIES[1] }),
      ],
    });
  }
</script>

{#if typeof reply === 'string'}
  <p class="note">読めなかった：{reply}</p>
{:else if reply}
  {@const r = reply}
  <div {@attach plot(size => seedChart(size, r))}></div>
{:else}
  <p class="note">読み込み中</p>
{/if}
