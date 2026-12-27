<!-- つまみごとの、試した値と窓の損失の図。薄い点が電流 3 本、濃い点がその平均、輪が平均の一番小さい値。値の下に Γ の平均を添える（1 本ずつは資料の表）。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { CompareReply } from '../../../../../shared/api/compare.ts';
  import { ask } from '../../../../lib/app/api.ts';
  import { PALETTE, SERIES } from 'svx-kit/palette';
  import { axis, fitted, PLOT_STYLE, type Size } from '../../../../lib/draw/plot.ts';
  import { experiment } from '../../blocks/context.ts';
  import { INPUT, type Knob } from '../methods.ts';

  let { knobs }: { knobs: Knob[] } = $props();

  const opened = experiment();
  let reply = $state.raw<CompareReply | string>();
  $effect(() => {
    void opened.version;
    ask('compare', { experiment: opened.view.id, comp: 'soma' }).then(
      found => (reply = found),
      e => (reply = String(e)),
    );
  });

  /** 3 本の電流の平均。測れない電流があれば null。 */
  function average(values: (number | null)[]): number | null {
    if (values.length === 0) return null;
    let sum = 0;
    for (const value of values) {
      if (value === null) return null;
      sum += value;
    }
    return sum / values.length;
  }

  /** 試した値ごとの、窓の損失（電流ごとと平均）と Γ の平均。 */
  function triedOf(r: CompareReply, knob: Knob) {
    const cells = r.series.find(s => s.input === INPUT)?.cells ?? {};
    return knob.tried.map(({ model, value }) => {
      const found = cells[model] ?? [];
      return { value, losses: found.flatMap(c => (c.loss === null ? [] : [c.loss])), loss: average(found.map(c => c.loss)), gamma: average(found.map(c => c.gamma)) };
    });
  }

  function chart({ width, height }: Size, tried: ReturnType<typeof triedOf>, knob: string): Element {
    const each = tried.flatMap(t => t.losses.map(loss => ({ value: t.value, loss })));
    const means = tried.flatMap(t => (t.loss === null ? [] : [{ value: t.value, loss: t.loss }]));
    const best = means.filter(m => m.loss === Math.min(...means.map(x => x.loss)));
    const gammaOf = Object.fromEntries(tried.map(t => [t.value, t.gamma === null ? '発散' : `Γ ${t.gamma.toFixed(2).replace('-0.00', '0.00')}`]));
    return Plot.plot({
      width,
      height,
      marginLeft: 66,
      marginRight: 12,
      marginTop: 16,
      marginBottom: 70,
      style: { ...PLOT_STYLE, fontSize: '15px' },
      x: { type: 'point', padding: 0.5, domain: tried.map(t => t.value), tickFormat: (value: string) => `${value}\n${gammaOf[value]}`, tickSize: 0, label: knob, labelAnchor: 'center', labelArrow: 'none', labelOffset: 62 },
      y: { ...axis('窓の損失'), labelOffset: 60, domain: [0, 1.1 * Math.max(1e-9, ...each.map(p => p.loss))], grid: true, ticks: 4 },
      marks: [Plot.dot(each, { x: 'value', y: 'loss', r: 4, fill: SERIES[1], fillOpacity: 0.35 }), Plot.line(means, { x: 'value', y: 'loss', stroke: SERIES[1] }), Plot.dot(means, { x: 'value', y: 'loss', r: 5, fill: SERIES[1] }), Plot.dot(best, { x: 'value', y: 'loss', r: 11, stroke: PALETTE.ink, strokeWidth: 1.5 })],
    });
  }
</script>

<div class="knobs" style:grid-template-columns="repeat({knobs.length}, minmax(0, 1fr))">
  {#if typeof reply === 'string'}
    <p>読めなかった：{reply}</p>
  {:else if reply}
    {@const r = reply}
    {#each knobs as k (k.label)}<div {@attach fitted(size => chart(size, triedOf(r, k), k.knob), 1000 / knobs.length, 330)}></div>{/each}
  {:else}
    <p>（図を読んでいる）</p>
  {/if}
</div>

<style>
  .knobs {
    display: grid;
    gap: 1cqw;
  }
</style>
