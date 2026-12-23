<!-- 方式ごとの、試した値と窓の損失の図。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { CompareReply } from '../../../../shared/api/compare.ts';
  import { ask } from '../../../lib/app/api.ts';
  import { later } from '../../../lib/app/selection.svelte.ts';
  import { PALETTE, SERIES } from '../../../lib/draw/palette.ts';
  import { axis, plot, PLOT_BASE, type Size } from '../../../lib/draw/plot.ts';
  import { experiment } from '../blocks/context.ts';
  import { INPUT, METHODS } from './methods.ts';

  const opened = experiment();
  let reply = $state.raw<CompareReply | string>();
  $effect(() => {
    const view = opened.view;
    void opened.version;
    return later(
      () => ask('compare', { experiment: view.id, comp: 'soma' }),
      value => (reply = value),
    );
  });

  /** 試した値ごとの窓の損失：電流の種ごとの値と、その平均。発散して測れない種があれば平均は無し。 */
  function lossesOf(r: CompareReply, method: (typeof METHODS)[number]) {
    const cells = r.series.find(s => s.input === INPUT)?.cells ?? {};
    return method.tried.map(t => {
      const each = (cells[`${method.model}-${t.suffix}`] ?? []).map(c => c.loss);
      const known = each.filter(loss => loss !== null);
      const mean = known.length === 3 ? known.reduce((a, b) => a + b, 0) / 3 : null;
      return { value: t.value, known, mean };
    });
  }

  /** 1 つの方式の、試した値ごとの窓の損失。濃い点が 3 本の平均、輪が一番小さい（選ぶ）値。 */
  function lossChart({ width, height }: Size, losses: ReturnType<typeof lossesOf>, knob: string): Element {
    const each = losses.flatMap(l => l.known.map(loss => ({ value: l.value, loss })));
    const means = losses.flatMap(l => (l.mean === null ? [] : [{ value: l.value, loss: l.mean }]));
    const best = means.filter(m => m.loss === Math.min(...means.map(x => x.loss)));
    return Plot.plot({
      ...PLOT_BASE,
      width,
      height,
      x: { type: 'point', domain: losses.map(l => l.value), label: knob, labelArrow: 'none' },
      y: { ...axis('窓の損失'), domain: [0, 1.1 * Math.max(1e-9, ...each.map(p => p.loss))], grid: true },
      marks: [
        Plot.dot(each, { x: 'value', y: 'loss', r: 3, fill: SERIES[1], fillOpacity: 0.35 }),
        Plot.line(means, { x: 'value', y: 'loss', stroke: SERIES[1] }),
        Plot.dot(means, { x: 'value', y: 'loss', r: 4, fill: SERIES[1] }),
        Plot.dot(best, { x: 'value', y: 'loss', r: 9, stroke: PALETTE.ink, strokeWidth: 1.5 }),
      ],
    });
  }
</script>

{#if typeof reply === 'string'}
  <p class="note">読めなかった：{reply}</p>
{:else if reply}
  {@const r = reply}
  <div class="grid gap-6 md:grid-cols-3">
    {#each METHODS as method (method.model)}
      <figure class="m-0 min-w-0">
        <figcaption class="text-sm"><strong>{method.label}</strong></figcaption>
        <div style:--plot-height="200" {@attach plot(size => lossChart(size, lossesOf(r, method), method.knob))}></div>
      </figure>
    {/each}
  </div>
{:else}
  <p class="note">読み込み中</p>
{/if}
