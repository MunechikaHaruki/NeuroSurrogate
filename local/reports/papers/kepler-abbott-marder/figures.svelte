<!--
  スライド kepler-abbott-marder（../kepler-abbott-marder.svx）が置く図。図の名前 name とキャプション caption を受け、図とその下のキャプションを描く。計算は model.ts。
  図は幅 WIDTH の SVG に描いて置いた幅いっぱいに縮めるので、図の中の文字はスライドの大きさに合わせて縮む。
  inverseCurve は定常値曲線を逆に読む図（左にグラフとキャプション、右に操作欄と読み値と、svx が中に書いた要点）、ramp は原著の図1・図2、rebound は図3・図4 にあたる図（どちらも 2 枚を横に並べ、キャプションは下に 1 つ）。
-->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { Snippet } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { PALETTE, SERIES } from '../../../lib/draw/palette.ts';
  import { texText } from '../../../lib/draw/tex.ts';
  import * as model from './model.ts';

  /** 描く図の名前、スライドに置くか、図の下のキャプション、操作欄の下に置く中身。 */
  let { name, slide = false, caption = '', children }: { name: string; slide?: boolean; caption?: string; children?: Snippet } = $props();

  /** 描く幅 [px] と図の中の文字の大きさ [px]。縮めた後に本文より少し小さく見える比にする。 */
  const WIDTH = 600;
  const FONT = 28;
  const BASE = { width: WIDTH, style: { fontSize: `${FONT}px`, fontFamily: 'inherit', background: 'transparent' } };
  const axis = (label: string | null) => ({ label, labelAnchor: 'center', labelArrow: 'none', tickSize: 0, tickPadding: 10 }) as const;

  /** 線の色。元のモデル・膜電位は黒、m と縮約は橙、h は緑、n は紫（青は見にくいので使わない）。 */
  const INK = SERIES[0];
  const RUST = SERIES[1];
  const GREEN = PALETTE.green;
  const VIOLET = PALETTE.violet;

  /** Plot の図を置いた要素の幅いっぱいに縮めて置く。draw が読んだ状態が変わると描き直す。 */
  function fit(draw: () => Element): Attachment<HTMLElement> {
    return node => {
      const svg = draw();
      svg.setAttribute('viewBox', `0 0 ${svg.getAttribute('width')} ${svg.getAttribute('height')}`);
      svg.removeAttribute('width');
      svg.removeAttribute('height');
      (svg as SVGElement).style.width = '100%';
      (svg as SVGElement).style.height = 'auto';
      (svg as SVGElement).style.display = 'block';
      node.replaceChildren(svg);
    };
  }

  /** svx の前処理が属性の中の $…$ を $`…`$ に直すので、texText が読む $…$ に戻す。 */
  const plainMath = (text: string) => text.replace(/\$`([^`]*)`\$/g, (_, tex: string) => `$${tex}$`);

  /** 符号付きで丸めた数。負の符号は −（U+2212）にする。 */
  function signed(x: number, digits = 1): string {
    const rounded = Number(x.toFixed(digits));
    const body = Math.abs(rounded).toFixed(digits);
    return rounded > 0 ? `+${body}` : rounded < 0 ? `−${body}` : body;
  }

  // ---- 定常値曲線を逆に読む ----
  const CURVE_DOMAIN: [number, number] = [-100, 40];
  let inverseGate = $state<model.Gate>('h');
  let gateValue = $state(0.3);
  let membranePotential = $state(-40);
  const readEquivalent = $derived(model.equivalentPotential(inverseGate, gateValue));
  const readVelocity = $derived(model.equivalentVelocity(inverseGate, membranePotential, readEquivalent));

  function inverseChart(): Element {
    const curve = model.steadyPoints(inverseGate, CURVE_DOMAIN);
    const v = readEquivalent;
    const V = membranePotential;
    return Plot.plot({
      ...BASE,
      height: 250,
      marginLeft: 70,
      marginRight: 20,
      marginTop: 44,
      marginBottom: 76,
      x: { domain: CURVE_DOMAIN, ticks: [-100, -50, 0], tickFormat: (d: number) => signed(d, 0).replace('+', ''), ...axis('電位 (mV)') },
      y: { domain: [0, 1], ticks: [0, 0.5, 1], ...axis(null), grid: true },
      marks: [
        Plot.line(curve, { x: 'x', y: 'y', stroke: INK, strokeWidth: 3 }),
        Plot.ruleY([gateValue], { stroke: PALETTE.neutral, strokeWidth: 2, strokeDasharray: '3 5' }),
        Plot.text([gateValue], { y: d => d, frameAnchor: 'right', dy: -18, text: () => 'x', fill: PALETTE.subtle }),
        Plot.ruleX([v], { stroke: RUST, strokeWidth: 2.5, strokeDasharray: '8 5' }),
        Plot.text([v], { x: d => d, frameAnchor: 'top', dy: -22, text: () => 'v', fill: RUST }),
        Plot.ruleX([V], { stroke: GREEN, strokeWidth: 2.5, strokeDasharray: '8 5' }),
        Plot.text([V], { x: d => d, frameAnchor: 'top', dy: -22, text: () => 'V', fill: GREEN }),
        Plot.dot([{ x: v, y: gateValue }], { x: 'x', y: 'y', r: 7, fill: RUST }),
        // v が V へ向かう向き（式(1) の符号）
        Plot.arrow([{ x1: v, x2: v + Math.sign(V - v) * Math.min(Math.abs(V - v), 20), y: 0.08 }], { x1: 'x1', x2: 'x2', y1: 'y', y2: 'y', stroke: RUST, strokeWidth: 3, headLength: 14 }),
        Plot.text(['x̄(V)'], { frameAnchor: 'top-right', dx: -8, dy: 6, fill: INK }),
      ],
    });
  }

  // ---- 原著の図1・図2：ランプ電流でのゲートと等価電位 ----
  const ramp = model.rampRun();
  const rampFrame = { ...BASE, height: 300, marginLeft: 80, marginRight: 20, marginTop: 16, marginBottom: 76 };
  const timeAxis = { domain: [0, model.RAMP.duration], ticks: [0, 10, 20], ...axis('時間 (ms)') };
  const minusTicks = (d: number) => signed(d, 0).replace('+', '');

  function gateChart(): Element {
    const lines: [keyof model.RampSample, string][] = [
      ['m', RUST],
      ['h', GREEN],
      ['n', VIOLET],
    ];
    return Plot.plot({
      ...rampFrame,
      x: timeAxis,
      y: { domain: [0, 1], ticks: [0, 0.5, 1], ...axis(null), grid: true },
      marks: lines.map(([key, stroke]) => Plot.line(ramp, { x: 't', y: key, stroke, strokeWidth: 2.5 })),
    });
  }

  function equivalentChart(): Element {
    const lines: [keyof model.RampSample, string, string | undefined][] = [
      ['V', INK, undefined],
      ['vm', RUST, '7 5'],
      ['vh', GREEN, undefined],
      ['vn', VIOLET, '7 5'],
    ];
    return Plot.plot({
      ...rampFrame,
      x: timeAxis,
      y: { domain: [-80, 45], ticks: [-60, -30, 0, 30], tickFormat: minusTicks, ...axis(null), grid: true },
      marks: lines.map(([key, stroke, dash]) => Plot.line(ramp, { x: 't', y: key, stroke, strokeWidth: 2.5, strokeDasharray: dash, clip: true })),
    });
  }

  // ---- 原著の図3・図4：抑制後リバウンド ----
  const rebound = model.reboundRun();
  const releaseAt = model.REBOUND.start + model.REBOUND.length;
  const release = rebound.find(s => s.t >= releaseAt)!;
  const PLANE_X: [number, number] = [-90, 50];
  const PLANE_Y: [number, number] = [-90, -30];
  const PLANE_LEFT = 80;
  const PLANE_RIGHT = 20;
  /** 縦横の縮尺をそろえた (φ, ψ) 平面の描画域の高さ。 */
  const PLANE_INNER = ((WIDTH - PLANE_LEFT - PLANE_RIGHT) * (PLANE_Y[1] - PLANE_Y[0])) / (PLANE_X[1] - PLANE_X[0]);
  const reboundFrame = { ...BASE, height: PLANE_INNER + 16 + 40, marginLeft: PLANE_LEFT, marginRight: PLANE_RIGHT, marginTop: 16, marginBottom: 40 };

  function voltageChart(): Element {
    const start = model.REBOUND.start;
    return Plot.plot({
      ...reboundFrame,
      x: { domain: [0, model.REBOUND.duration], ticks: [0, 20, 40], ...axis(null) },
      y: { domain: [-90, 50], ticks: [-60, -30, 0, 30], tickFormat: minusTicks, ...axis(null), grid: true },
      marks: [Plot.rectX([{ start, end: releaseAt }], { x1: 'start', x2: 'end', fill: PALETTE.line, fillOpacity: 0.8 }), Plot.text([{ x: (start + releaseAt) / 2 }], { x: 'x', frameAnchor: 'top', dy: 14, text: () => `${signed(model.REBOUND.amplitude, 0)} µA/cm²`, fill: PALETTE.subtle }), Plot.line(rebound, { x: 't', y: 'V', stroke: INK, strokeWidth: 3 }), Plot.line(rebound, { x: 't', y: 'phi', stroke: RUST, strokeWidth: 3, strokeDasharray: '7 5' }), Plot.dot([release], { x: 't', y: 'phi', r: 8, stroke: INK, strokeWidth: 2.5, fill: 'white' })],
    });
  }

  function planeChart(): Element {
    // 等高線は描く範囲より広く計算して切り取る（範囲の縁に等高線の枠が出ないように）
    const nullcline = (input: number, dash: string, opacity: number) =>
      Plot.contour({
        value: (phi: number, psi: number) => model.reducedCurrent(phi, psi) - input,
        x1: PLANE_X[0] - 40,
        x2: PLANE_X[1] + 40,
        y1: PLANE_Y[0] - 40,
        y2: PLANE_Y[1] + 40,
        thresholds: [0],
        fill: 'none',
        stroke: RUST,
        strokeWidth: 2.5,
        strokeDasharray: dash,
        strokeOpacity: opacity,
        pixelSize: 1,
        clip: true,
      });
    const diagonal = [
      { x: PLANE_Y[0], y: PLANE_Y[0] },
      { x: PLANE_Y[1], y: PLANE_Y[1] },
    ];
    return Plot.plot({
      ...reboundFrame,
      x: { domain: PLANE_X, ticks: [-90, -60, -30, 0, 30], tickFormat: minusTicks, ...axis(null) },
      y: { domain: PLANE_Y, ticks: [-90, -60, -30], tickFormat: minusTicks, ...axis(null), grid: true },
      marks: [Plot.line(diagonal, { x: 'x', y: 'y', stroke: PALETTE.neutral, strokeWidth: 2.5, strokeDasharray: '2 5' }), nullcline(0, '9 5', 1), nullcline(model.REBOUND.amplitude, '3 4', 0.6), Plot.line(rebound, { x: 'phi', y: 'psi', stroke: INK, strokeWidth: 3, clip: true }), Plot.dot([{ x: model.REST, y: model.REST }], { x: 'x', y: 'y', r: 7, fill: INK }), Plot.dot([release], { x: 'phi', y: 'psi', r: 8, stroke: INK, strokeWidth: 2.5, fill: 'white' })],
    });
  }
</script>

{#snippet key(items: { label: string; color: string; dashed?: boolean; ring?: boolean }[])}
  <div class="key">
    {#each items as item (item.label)}
      <span>
        {#if item.ring}<b style:border-color={item.color}></b>{:else}<i style:border-top-color={item.color} style:border-top-style={item.dashed ? 'dashed' : 'solid'}></i>{/if}{@html texText(item.label)}
      </span>
    {/each}
  </div>
{/snippet}

{#snippet below(text: string)}
  {#if text}<p class="caption">{@html texText(plainMath(text))}</p>{/if}
{/snippet}

{#snippet inverseCurve()}
  <div>
    <div {@attach fit(inverseChart)}></div>
    {@render below(caption)}
  </div>
  <div class="side">
    <label class="control">
      <span>ゲート</span>
      <select bind:value={inverseGate}>
        {#each [{ value: 'm', label: 'm（右上がり）' }, { value: 'h', label: 'h（右下がり）' }, { value: 'n', label: 'n（右上がり）' }] as option (option.value)}
          <option value={option.value}>{option.label}</option>
        {/each}
      </select>
    </label>
    <label class="control">
      <span>ゲート値 x<output>{gateValue.toFixed(2)}</output></span>
      <input type="range" bind:value={gateValue} min={0.02} max={0.98} step={0.01} aria-valuetext={gateValue.toFixed(2)} />
    </label>
    <label class="control">
      <span>膜電位 V<output>{`${signed(membranePotential, 0).replace('+', '')} mV`}</output></span>
      <input type="range" bind:value={membranePotential} min={-100} max={40} step={1} aria-valuetext={`${membranePotential} mV`} />
    </label>
    <p class="readout" aria-live="polite">
      {@html texText(`$v$ = ${signed(readEquivalent)} mV`)}　{@html texText(`$\\dot v$ = ${signed(readVelocity, 2)} mV/ms`)}
    </p>
    {#if children}<div class="notes">{@render children()}</div>{/if}
  </div>
{/snippet}

{#snippet rampFigure()}
  <figure>
    <figcaption>(a) ゲート変数</figcaption>
    {@render key([
      { label: '$m$', color: RUST },
      { label: '$h$', color: GREEN },
      { label: '$n$', color: VIOLET },
    ])}
    <div {@attach fit(gateChart)}></div>
  </figure>
  <figure>
    <figcaption>(b) 等価電位 (mV)</figcaption>
    {@render key([
      { label: '$V$', color: INK },
      { label: '$v_m$', color: RUST, dashed: true },
      { label: '$v_h$', color: GREEN },
      { label: '$v_n$', color: VIOLET, dashed: true },
    ])}
    <div {@attach fit(equivalentChart)}></div>
  </figure>
  <div class="span">{@render below(caption)}</div>
{/snippet}

{#snippet reboundFigure()}
  <figure>
    <figcaption>(a) 膜電位 (mV)</figcaption>
    {@render key([
      { label: '元の $V$', color: INK },
      { label: '縮約の $\\varphi$', color: RUST, dashed: true },
    ])}
    <div {@attach fit(voltageChart)}></div>
    <p class="axis">時間 (ms)</p>
  </figure>
  <figure>
    <figcaption>{@html texText('(b) 縮約の平面の $\\psi$ (mV)')}</figcaption>
    {@render key([
      { label: '$\\dot\\varphi=0$', color: RUST, dashed: true },
      { label: '$\\dot\\psi=0$', color: PALETTE.neutral, dashed: true },
      { label: '電流を外す', color: INK, ring: true },
    ])}
    <div {@attach fit(planeChart)}></div>
    <p class="axis">{@html texText('$\\varphi$ (mV)')}</p>
  </figure>
  <div class="span">{@render below(caption)}</div>
{/snippet}

<div class={['figure', name, { 'on-slide': slide }]}>
  {#if name === 'inverseCurve'}{@render inverseCurve()}{:else if name === 'ramp'}{@render rampFigure()}{:else if name === 'rebound'}{@render reboundFigure()}{/if}
</div>

<style>
  .figure {
    display: grid;
    column-gap: 2em;
    row-gap: 0.4em;
    align-items: start;
  }
  .figure.inverseCurve {
    grid-template-columns: 3fr 2fr;
  }
  .figure:is(.ramp, .rebound) {
    grid-template-columns: 1fr 1fr;
  }
  .span {
    grid-column: 1 / -1;
  }
  figure {
    margin: 0;
  }
  figcaption,
  .caption,
  .key,
  .readout,
  .axis {
    margin: 0;
    font-size: inherit;
    line-height: inherit;
  }
  .axis {
    text-align: center;
    padding-left: calc(80 / 600 * 100%);
  }
  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2em 1em;
  }
  .key span {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
  }
  .key i {
    display: inline-block;
    width: 1.6em;
    border-top-width: 0.15em;
  }
  .key b {
    display: inline-block;
    box-sizing: border-box;
    width: 0.75em;
    height: 0.75em;
    border: 0.12em solid;
    border-radius: 50%;
    background: white;
  }
  .side {
    display: flex;
    flex-direction: column;
    gap: 0.4em;
  }
  .notes :global(:is(ul, p)) {
    margin: 0;
  }
  /* スライドでは操作欄も読み値もキャプションも補足の大きさにそろえる */
  .on-slide {
    font-size: 2.1cqw;
    line-height: 1.4;
  }
  .on-slide :global(.control),
  .on-slide :global(.control > span),
  .on-slide :global(.control output),
  .on-slide :global(.control select) {
    font-size: inherit;
  }
  .on-slide :global(.control select) {
    padding: 0.1em 0.4em;
  }
</style>
