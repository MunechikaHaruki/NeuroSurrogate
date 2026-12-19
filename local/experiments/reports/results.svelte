<!-- 実験 results のレポート（実験のページが共通の図の上に置く）。Traub 1991 の図 8・9 と同じ並びで、注入の強さと場所ごとの発火の様式を、元のモデル・KAM・KAM + 補正で並べる。
  線は soma の膜電位、▼は尖端側 0.6λ の区画 c14 の Ca スパイク（Na を持たない区画なので、0 mV を上向きに越えた時刻。論文のまとめ traub-model の図と同じ判定）。値は API の inputs（soma と c14）から読む。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { InputsReply } from '../../../shared/api/inputs.ts';
  import { ask } from '../../lib/app/api.ts';
  import { plot, type Size } from '../../lib/draw/plot.ts';
  import { PALETTE, SERIES } from '../../lib/draw/palette.ts';

  const EXPERIMENT = 'results';
  const SOMA_STEADY = 'traub19NaDR-steady(duration=2000,value=3.01+9.04+15.06)';
  const DENDRITE_STEADY = 'traub19NaDRc14-steady(duration=2000,value=68.56)';
  /** 原著の 4 条件：系列、掃引の点、見出し。 */
  const CONDITIONS = [
    { input: SOMA_STEADY, point: 0, label: '細胞体へ 0.1 nA' },
    { input: SOMA_STEADY, point: 1, label: '細胞体へ 0.3 nA' },
    { input: SOMA_STEADY, point: 2, label: '細胞体へ 0.5 nA' },
    { input: DENDRITE_STEADY, point: 0, label: '樹状突起へ 1.5 nA' },
  ];
  /** 並べる線：モデルの名前（元のモデルは null）と見出しと色。 */
  const ROWS = [
    { model: null, label: '元のモデル', color: SERIES[0] },
    { model: 'kam-cells', label: 'KAM', color: SERIES[1] },
    { model: 'kam-closure-cells(anchor=true)', label: 'KAM + 補正', color: SERIES[2] },
  ];
  /** 尖端側 0.6λ の区画。 */
  const DENDRITE = 'c14';
  const CALCIUM = PALETTE.rust;

  type Pair = { soma: InputsReply; dendrite: InputsReply };
  let replies = $state.raw<Record<string, Pair> | string>();
  $effect(() => {
    const inputs = [SOMA_STEADY, DENDRITE_STEADY];
    Promise.all(inputs.map(input => Promise.all([ask('inputs', { experiment: EXPERIMENT, input, comp: 'soma' }), ask('inputs', { experiment: EXPERIMENT, input, comp: DENDRITE })]).then(([soma, dendrite]) => [input, { soma, dendrite }] as const))).then(
      all => (replies = Object.fromEntries(all)),
      e => (replies = String(e)),
    );
  });

  /** 点 point の、モデル model（元は null）の膜電位の線。 */
  function voltage(reply: InputsReply, point: number, model: string | null) {
    return reply.points[point]?.voltages.find(l => l.model === model)?.points ?? [];
  }

  /** 0 mV を上向きに越えた時刻。 */
  function crossings(points: { x: number; y: number }[]): number[] {
    const out: number[] = [];
    for (let i = 1; i < points.length; i++) if (points[i - 1]!.y < 0 && points[i]!.y >= 0) out.push(points[i]!.x);
    return out;
  }

  /** 1 本ぶんの soma の膜電位と、c14 の Ca スパイク（▼）。 */
  function trace({ width, height }: Size, pair: Pair, point: number, row: (typeof ROWS)[number], last: boolean): Element {
    const soma = voltage(pair.soma, point, row.model);
    const calcium = crossings(voltage(pair.dendrite, point, row.model)).map(x => ({ x, y: 45 }));
    const end = pair.soma.input.duration;
    return Plot.plot({
      width,
      height: height + (last ? 30 : 0),
      marginLeft: 8,
      marginRight: 8,
      marginTop: 6,
      marginBottom: last ? 34 : 4,
      style: { background: 'transparent', fontFamily: 'inherit', fontSize: '12px' },
      x: { domain: [0, end], axis: last ? 'bottom' : null, label: '時刻 (ms)', labelAnchor: 'center', labelArrow: 'none' },
      y: { domain: [-85, 55], axis: null },
      marks: [Plot.line(soma, { x: 'x', y: 'y', stroke: row.color, strokeWidth: 1.2 }), Plot.dot(calcium, { x: 'x', y: 'y', symbol: 'triangle', rotate: 180, r: 4, fill: CALCIUM })],
    });
  }
</script>

<section class="report">
  <p class="lead">
    Traub 1991 の図 8・9 と同じ条件で、注入の強さと場所によって発火の様式が変わるか（細胞体へ弱い・中くらい・強い注入で、バースト → 混在 → 単発、樹状突起への注入で短いバースト）を、元のモデル・KAM・KAM + 補正で並べる。線は soma の膜電位、<span style:color={CALCIUM}>▼</span>は尖端側 0.6λ の区画（c14）の Ca スパイク。
  </p>
  {#if typeof replies === 'string'}
    <p class="caution">{replies}</p>
  {:else if replies}
    {@const all = replies}
    <div class="grid">
      {#each CONDITIONS as condition, c (condition.label)}
        <div class="condition">{condition.label}</div>
        <div class="traces">
          {#each ROWS as row (row.label)}
            <div class="row">
              <span class="name" style:color={row.color}>{row.label}</span>
              <div style:--plot-height="54" {@attach plot(size => trace(size, all[condition.input]!, condition.point, row, c === CONDITIONS.length - 1 && row === ROWS.at(-1)))}></div>
            </div>
          {/each}
        </div>
      {/each}
    </div>
    <p class="caption">図　一定の電流を 2 s 入れ続けたときの soma の膜電位（縦軸は −85〜55 mV）と、尖端側 0.6λ の Ca スパイク（▼）</p>
  {:else}
    <p class="note">読み込み中</p>
  {/if}
</section>

<style>
  .report {
    font-size: 0.85em;
  }
  .lead,
  .note,
  .caption {
    margin: 0.4em 0;
  }
  .grid {
    display: grid;
    grid-template-columns: 9em 1fr;
    column-gap: 1em;
    row-gap: 0.8em;
    align-items: center;
  }
  .condition {
    font-weight: bold;
  }
  .row {
    display: grid;
    grid-template-columns: 6em 1fr;
    align-items: center;
  }
  .name {
    font-size: 0.9em;
  }
</style>
