<!-- 学習の途中の損失の図。学習率ごとに 1 本、まとめるゲートの組ごとに 1 枚。 -->
<script lang="ts">
  import type { Learner } from '../../../../shared/api/model.ts';
  import { later } from '../../../lib/app/selection.svelte.ts';
  import { lineChart } from '../../../lib/draw/charts.ts';
  import { SERIES } from '../../../lib/draw/palette.ts';
  import { plot, type Size } from '../../../lib/draw/plot.ts';
  import { experiment } from '../blocks/context.ts';
  import { learner } from '../blocks/learner.ts';
  import { RATES } from './methods.ts';

  const PARTS = [
    { method: 'galerkin-corrected', group: 'h+n+a+c', label: 'PCA + Galerkin + 補正、soma' },
    { method: 'galerkin-corrected', group: 'h+n+c', label: 'PCA + Galerkin + 補正、樹状突起' },
    { method: 'corrected', group: 'h+n+a+c', label: 'KAM + 補正、soma' },
    { method: 'corrected', group: 'h+n+c', label: 'KAM + 補正、樹状突起' },
  ];

  const opened = experiment();
  let found = $state.raw<(Learner | null)[][] | string>();
  $effect(() => {
    const view = opened.view;
    void opened.version;
    return later(
      () => Promise.all(PARTS.map(p => Promise.all(RATES.map(rate => learner(view, `${p.method}-${rate.suffix}`, p.group))))),
      value => (found = value),
    );
  });

  function historyChart(size: Size, learners: (Learner | null)[]): Element {
    const histories = learners.map(l => (l && 'history' in l.rhs ? l.rhs.history : []));
    const points = histories.flat();
    return lineChart(size, {
      traces: histories.map((history, i) => ({ label: RATES[i]!.value, points: history.map(([x, y]) => ({ x, y })), color: SERIES[i + 1] })),
      xDomain: [0, Math.max(1, ...points.map(([x]) => x))],
      yDomain: [0, 1.1 * Math.max(1e-9, ...points.map(([, y]) => y))],
      xLabel: '学習の回数',
      yLabel: '学習の損失',
    });
  }
</script>

{#if typeof found === 'string'}
  <p class="note">読めなかった：{found}</p>
{:else if found}
  {@const all = found}
  <div class="grid gap-6 md:grid-cols-2">
    {#each PARTS as part, i (part.label)}
      <figure class="m-0 min-w-0">
        <figcaption class="text-sm"><strong>{part.label}</strong></figcaption>
        <div style:--plot-height="200" {@attach plot(size => historyChart(size, all[i]!))}></div>
      </figure>
    {/each}
  </div>
{:else}
  <p class="note">読み込み中</p>
{/if}
