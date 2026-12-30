<!--
  研究報告のスライド（./index.svx）の「ニューロン数理モデル」の図。左は実験で測った膜電位と、ゲート変数が何かを示すイオンチャネルの模式図、
  右は Traub の単一区画に定常電流を入れて計算した、膜電位と残り 10 個の変数（ゲート 9 つと Ca 濃度 χ）。変数は 1 つずつ別の枠に描き、名前を添える。
  実験の図は公開しない（./figures.svelte の冒頭と同じ）。
-->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import { fitted, type Size } from '../../lib/draw/plot.ts';
  import { math } from '../../lib/draw/tex.ts';
  import { PALETTE } from 'svx-kit/palette';
  import Figures from './figures.svelte';
  import { current, LENGTH, response, type Gate, type ResponseSample } from './response.ts';

  type Panel = { tex: string; value: (s: ResponseSample) => number; domain: [number, number]; ticks: number[] };
  const ORDER: Gate[] = ['m', 'h', 'n', 'a', 'b', 'c', 's', 'r', 'q'];
  const PANELS: Panel[] = [...ORDER.map(gate => ({ tex: gate, value: (s: ResponseSample) => s.gates[gate], domain: [-0.06, 1.06] as [number, number], ticks: [0, 1] })), { tex: String.raw`\chi`, value: s => s.chi, domain: [-8, 125], ticks: [0, 100] }];
  const samples = response();

  /** 時系列 1 本。目盛りの字は、置いた幅に引き伸ばしたあとで本文より少し小さくなる大きさにする。 */
  function trace({ width, height }: Size, value: (s: ResponseSample) => number, domain: [number, number], ticks: number[], left: number, font: number, stroke: string): Element {
    return Plot.plot({
      width,
      height,
      marginLeft: left,
      marginRight: 4,
      marginTop: 5,
      marginBottom: 5,
      style: { background: 'transparent', fontFamily: 'inherit', fontSize: `${font}px` },
      x: { domain: [0, LENGTH], axis: null },
      y: { domain, ticks, tickSize: 0, tickPadding: 5, tickFormat: 'd', label: null },
      marks: [Plot.line(samples, { x: 'time', y: value, stroke, strokeWidth: 2 })],
    });
  }

  /** チャネル 1 つの絵。gap は 2 枚の門の間の幅（閉じていれば 0）。 */
  const CHANNELS = [
    { x: 95, gap: 0, label: '閉：0' },
    { x: 285, gap: 26, label: '開：1' },
  ];
  const [TOP, BOTTOM] = [34, 74];
</script>

<div class="page">
  <div class="side">
    <Figures name="response" />
    <figure>
      <svg viewBox="0 0 380 132" role="img" aria-label="細胞膜のイオンチャネルが閉じた状態と開いた状態">
        <defs><marker id="ion" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill={PALETTE.rust} /></marker></defs>
        <rect x="0" y={TOP} width="380" height={BOTTOM - TOP} fill={PALETTE.line} />
        {#each CHANNELS as c (c.label)}
          <rect x={c.x - 40} y={TOP - 1} width="80" height={BOTTOM - TOP + 2} fill="white" />
          <rect x={c.x - 40} y={TOP - 7} width={40 - c.gap / 2} height={BOTTOM - TOP + 14} rx="7" fill={PALETTE.green} />
          <rect x={c.x + c.gap / 2} y={TOP - 7} width={40 - c.gap / 2} height={BOTTOM - TOP + 14} rx="7" fill={PALETTE.green} />
          {#if c.gap === 0}
            <line x1={c.x} x2={c.x} y1={TOP - 7} y2={BOTTOM + 7} stroke="white" stroke-width="2" />
            <circle cx={c.x} cy="13" r="7" fill={PALETTE.rust} />
          {:else}
            <circle cx={c.x} cy="13" r="7" fill={PALETTE.rust} />
            <line x1={c.x} x2={c.x} y1="22" y2="94" stroke={PALETTE.rust} stroke-width="3" marker-end="url(#ion)" />
          {/if}
          <text x={c.x} y="124" text-anchor="middle">{c.label}</text>
        {/each}
        <text x="190" y="61" text-anchor="middle">膜</text>
        <text x="122" y="20">イオン</text>
      </svg>
      <figcaption>ゲート変数：開き具合（0〜1）</figcaption>
    </figure>
  </div>
  <figure>
    <div class="row">
      <span>電流</span>
      <div {@attach fitted(size => trace(size, s => current(s.time), [-0.5, 5.5], [], 50, 16, PALETTE.neutral), 470, 34)}></div>
    </div>
    <div class="row">
      <span>膜電位 {@html math('V')}<br />(mV)</span>
      <div {@attach fitted(size => trace(size, s => s.v, [-85, 35], [-60, 0], 50, 19, PALETTE.ink), 470, 92)}></div>
    </div>
    <p class="heading">ゲート変数 9 個（0〜1）と、Ca 濃度 {@html math(String.raw`\chi`)}</p>
    <div class="gates">
      {#each PANELS as panel (panel.tex)}
        <div>
          <span>{@html math(panel.tex)}</span>
          <div {@attach fitted(size => trace(size, panel.value, panel.domain, panel.ticks, 50, 28, PALETTE.green), 176, 92)}></div>
        </div>
      {/each}
    </div>
    <figcaption>計算：Traub モデルに 80 ms の電流を入れた応答</figcaption>
  </figure>
</div>

<style>
  .page {
    display: grid;
    grid-template-columns: 31cqw minmax(0, 1fr);
    gap: 4cqw;
    align-items: end;
    margin-top: -1.5cqw;
    font-size: 2.1cqw;
    line-height: 1.3;
  }
  .side {
    display: flex;
    flex-direction: column;
    gap: 1.8cqw;
  }
  figure {
    margin: 0;
  }
  figcaption {
    margin-top: 0.6cqw;
    text-align: center;
  }
  svg {
    display: block;
    fill: currentColor;
    width: 100%;
    font-size: 25px;
  }
  .row {
    display: grid;
    grid-template-columns: 10cqw minmax(0, 1fr);
    align-items: center;
  }
  .heading {
    margin: 1cqw 0 0;
  }
  .gates {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.4cqw 0.8cqw;
    margin-top: 0.3cqw;
    text-align: center;
    white-space: nowrap;
  }
</style>
