<!-- 1 組で選んだモデルの群のゲートを、元のモデルの run から群ごとに描く図。縮約の系統（KAM・学習した縮約）によらず、入力の部品（../inputs.svelte）が「元のモデルの波形」のカードの下に置く。
  群は実験の答えのモデルの groups、線は入力の答えの whole（元のモデルの波形）のゲートのうち、群のゲートで、群を当てる区画のもの。時間の範囲はタブの範囲（domain）。 -->
<script lang="ts">
  import type { Line, Window } from '../../../../shared/api/common.ts';
  import type { ExperimentView } from '../../../../shared/api/experiments.ts';
  import { lineChart } from '../../../lib/draw/charts.ts';
  import { plot } from '../../../lib/draw/plot.ts';

  let {
    model,
    groups,
    comps,
    gates,
    domain,
  }: {
    /** 1 組で選んだモデルの名前。 */
    model: string;
    /** 群ごとのゲート（状態の名前の並び）と、当てる区画（限らなければ null）。 */
    groups: ExperimentView['models'][number]['groups'];
    /** 線を描いている区画。 */
    comps: string[];
    /** 元のモデルの波形のゲートの線。 */
    gates: Line[];
    /** 図の時間の範囲（タブの範囲）。 */
    domain: Window;
  } = $props();

  /** 線の名前（「H（soma）」、描く区画が 1 つなら「H」）の、ゲートと区画。 */
  function sourceOf(label: string): { gate: string; comp: string } {
    const [gate = label, comp] = label.split('（');
    return { gate, comp: comp?.slice(0, -1) ?? comps[0] ?? '' };
  }

  /** 群のゲートの、群を当てる区画の線。 */
  function linesOf(group: (typeof groups)[number]): Line[] {
    return gates.filter(line => {
      const { gate, comp } = sourceOf(line.label);
      return group.gates.includes(gate) && (group.comps?.includes(comp) ?? true);
    });
  }
</script>

{#each groups as group, i (i)}
  {@const traces = linesOf(group)}
  <figure>
    <figcaption>群 {group.gates.map(g => g.toLowerCase()).join('+')} のゲート <small>{model} が{group.comps ? ` ${group.comps.join('・')} で` : ''} 1 つにまとめるゲート</small></figcaption>
    {#if traces.length > 0}
      <div {@attach plot(size => lineChart(size, { traces, xDomain: domain, xLabel: '時間 (ms)', yLabel: 'ゲート' }))}></div>
    {:else}
      <p class="note">選んだ区画には、この群をまとめる区画が無い。</p>
    {/if}
  </figure>
{/each}
