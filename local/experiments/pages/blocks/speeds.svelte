<!-- まとめるゲートの組ごとの速さの差：KAM の条件の式(10)の左辺と、ゲートの時定数 τ(V) の図（gateTauChart。マスの中身 ./cell/fitted-part.svelte も使う）。
  組が KAM の前提をどれだけ外すかが問いになるページが置く。groups は学習したモデルの名前と、まとめるゲートの組と、見出し。fit を渡すと、その幅で描いて引き伸ばす（スライド用）。 -->
<script lang="ts" module>
  import type { GateField, Learner } from '../../../../shared/api/model.ts';
  import { lineChart } from '../../../lib/draw/charts.ts';
  import { PALETTE, SERIES } from 'svx-kit/palette';
  import { gateColor } from '../../../lib/draw/learned.ts';
  import { fitted, plot, type Size } from '../../../lib/draw/plot.ts';

  /** 群のゲートの時定数の比べ（対数軸）。ゲートごとの色の実線が元のゲートの τ(V)、黒の破線がまとめた 1 本が戻る時定数（1 本なので、戻したどのゲートもこの速さ）。 */
  export function gateTauChart(size: Size, gates: GateField[], order: string[], vDomain: [number, number]): Element {
    return lineChart(size, {
      traces: [...gates.map(g => ({ label: `${g.gate.toLowerCase()}（元のゲート）`, points: g.tau[0].points, color: gateColor(g.gate, order, SERIES) })), { label: 'まとめた 1 本', points: gates[0]?.tau[1].points ?? [], color: PALETTE.ink, dashed: true }],
      xDomain: vDomain,
      xLabel: '膜電位 V (mV)',
      yLabel: 'τ (ms)',
      yScale: 'log',
    });
  }
</script>

<script lang="ts">
  import { later } from '../../../lib/app/selection.svelte.ts';
  import { experiment } from './context.ts';
  import { learner } from './learner.ts';

  let { groups, fit }: { groups: { model: string; group: string; label: string }[]; fit?: number } = $props();
  const opened = experiment();
  let found = $state.raw<(Learner | null)[] | string>();
  $effect(() => {
    const view = opened.view;
    void opened.version;
    return later(
      () => Promise.all(groups.map(g => learner(view, g.model, g.group))),
      value => (found = value),
    );
  });
</script>

{#if typeof found === 'string'}
  <p class="note">読めなかった：{found}</p>
{:else if found}
  {@const all = found}
  <div class={fit ? 'slide' : 'grid gap-6 md:grid-cols-2'} style:--columns={groups.length}>
    {#each groups as g, i (g.label)}
      {@const l = all[i]}
      <figure class="m-0 min-w-0">
        <figcaption class={fit ? undefined : 'text-sm'}>
          {#if fit}{g.label}{:else}<strong>{g.label}</strong>{/if}
          {#if l?.compressor.kind === 'kam'}<span class="text-subtle">式(10) の左辺 {l.compressor.criterion.toFixed(2)}</span>{/if}
        </figcaption>
        {#if l?.field?.gates}
          {@const gates = l.field.gates}
          {@const order = l.gateOrder}
          {@const V = l.field.V}
          {@const draw = (size: Size) => gateTauChart(size, gates, order, [V[0]!, V[V.length - 1]!])}
          {#if fit}
            <div {@attach fitted(draw, fit, 250)}></div>
          {:else}
            <div style:--plot-height="240" {@attach plot(draw)}></div>
          {/if}
        {:else}
          <p class="note">まだ学習していない。</p>
        {/if}
      </figure>
    {/each}
  </div>
{:else}
  <p class="note">読み込み中</p>
{/if}

<style>
  .slide {
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    gap: 3cqw;
    font-size: 1.8cqw;
  }
  .slide :global([class*='swatches']) {
    font-size: 1.4cqw;
  }
</style>
