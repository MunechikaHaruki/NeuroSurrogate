<!--
  研究報告のスライド（../slide.svx）の「KAM + NN で発火が戻る理由」の図。元のモデルの発火（後ろ 20 ms に次の発火が無いもの）を時刻 0 にそろえて平均した、
  左はゲート h、右は膜電位を動かす電流の誤差（戻したゲートで計算した dV/dt − 元のゲートで計算した dV/dt）。どちらも元のモデルの膜電位の上で ψ だけを走らせた計算。
  データは after-spike.json（作り方は after-spike.py）。
-->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import { fitted, type Size } from '../../lib/draw/plot.ts';
  import { math } from '../../lib/draw/tex.ts';
  import { PALETTE, SERIES } from 'svx-kit/palette';
  import data from './after-spike.json';

  /** 図に描く時間 [ms]。発火の頂上の間は値が大きく振れるので、下がりきってから描く。 */
  const FROM = 2;
  const TO = 16;
  /** 誤差の違いを見る時間帯 [ms]。 */
  const BAND: [number, number] = [3, 10];
  type Line = { values: number[]; label: string; color: string; at: number; dx: number; dy: number };
  const H: Line[] = [
    { values: data['original.h'], label: '元のモデル', color: SERIES[0]!, at: 8, dx: 16, dy: 19 },
    { values: data['kam.h'], label: 'KAM', color: SERIES[1]!, at: 6, dx: -24, dy: -8 },
    { values: data['network.h'], label: 'KAM + NN', color: SERIES[2]!, at: 11.4, dx: 48, dy: 16 },
  ];
  const ERROR: Line[] = [
    { values: data['kam.error'], label: 'KAM', color: SERIES[1]!, at: 7.6, dx: 34, dy: -10 },
    { values: data['network.error'], label: 'KAM + NN', color: SERIES[2]!, at: 11.4, dx: 10, dy: 16 },
  ];

  function chart({ width, height }: Size, lines: Line[], domain: [number, number], ticks: number[], zero: boolean): Element {
    const points = (line: Line) => data.time.map((time, i) => ({ time, value: line.values[i]! })).filter(p => p.time >= FROM && p.time <= TO);
    return Plot.plot({
      width,
      height,
      marginLeft: 38,
      marginRight: 12,
      marginTop: 10,
      marginBottom: 44,
      style: { background: 'transparent', fontFamily: 'inherit', fontSize: '17px' },
      x: { domain: [FROM, TO], ticks: [2, 6, 10, 14], label: '発火からの時間 (ms)', labelAnchor: 'center', labelArrow: 'none', labelOffset: 42 },
      y: { domain, ticks, tickFormat: '~g', tickSize: 3, label: null },
      marks: [
        Plot.rectX([BAND], { x1: d => d[0], x2: d => d[1], fill: PALETTE.green, fillOpacity: 0.12 }),
        zero ? Plot.ruleY([0], { stroke: SERIES[0], strokeWidth: 1.6 }) : null,
        ...lines.flatMap(line => {
          const at = points(line).find(p => p.time >= line.at)!;
          return [Plot.line(points(line), { x: 'time', y: 'value', stroke: line.color, strokeWidth: 3, clip: true }), Plot.text([at], { x: 'time', y: 'value', text: () => line.label, fill: line.color, dx: line.dx, dy: line.dy, fontWeight: 700 })];
        }),
      ],
    });
  }
</script>

<div class="pair">
  <figure>
    <figcaption>ゲート {@html math('h')}（大きいほど次の発火が出やすい）</figcaption>
    <div {@attach fitted(size => chart(size, H, [0, 1], [0, 0.5, 1], false), 350, 162)}></div>
  </figure>
  <figure>
    <figcaption>{@html math(String.raw`\dot V`)} の誤差（mV/ms。正は発火を早める向き）</figcaption>
    <div {@attach fitted(size => chart(size, ERROR, [-2, 5], [-2, 0, 2, 4], true), 350, 162)}></div>
  </figure>
</div>

<style>
  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 3cqw;
    font-size: 2.1cqw;
  }
  figure {
    margin: 0;
  }
  figcaption {
    text-align: center;
    white-space: nowrap;
  }
</style>
