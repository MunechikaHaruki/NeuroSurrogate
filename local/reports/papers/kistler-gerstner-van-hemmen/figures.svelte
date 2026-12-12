<!-- スライド kistler-gerstner-van-hemmen（../kistler-gerstner-van-hemmen.svx）が置く図。図の名前 name とキャプション caption を受け、線の見本、グラフ、下のキャプションを描く。グラフは決めた大きさで描いて置いた幅に引き伸ばすので、スライドの大きさによらず図の文字がスライドと同じ比で見える。計算は model.ts。 -->
<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { lineChart } from '../../../lib/draw/charts.ts';
  import { PALETTE } from '../../../lib/draw/palette.ts';
  import type { Guide, Size } from '../../../lib/draw/plot.ts';
  import { THETA, gainCurves, kernelCurves, spikeFigure, type Trace } from './model.ts';

  /** 描く図の名前と、図の下に添えるキャプション（文字だけ。数式の記号は Unicode で書く）。 */
  let { name, caption }: { name: string; caption: string } = $props();

  /** 線の色。並べた順に使う。青は投影で見にくいので使わない。 */
  const COLORS = [PALETTE.ink, '#c26935', PALETTE.green];
  /** グラフを描く幅 [px]（lineChart の最小）と字の大きさ [px]。スライドの半分の幅に引き伸ばすと、字が 20 pt（スライドの幅の 2.1 %）ほどに見える。 */
  const WIDTH = 280;
  const FONT = 13.5;

  /** 線に並べた順の色を付ける。 */
  function colored(traces: Trace[]): (Trace & { color: string })[] {
    return traces.map((t, i) => ({ ...t, color: COLORS[i % COLORS.length] }));
  }

  /** グラフを幅 WIDTH・高さ height で描き、SVG を置いた幅いっぱいに引き伸ばす（文字も同じ比で大きくなる）。字は FONT にそろえる。 */
  function fitted(make: (size: Size) => Element, height: number): Attachment<HTMLElement> {
    return node => {
      const svg = make({ width: WIDTH, height });
      svg.querySelectorAll('[font-size]').forEach(text => text.setAttribute('font-size', String(FONT)));
      svg.setAttribute('viewBox', `0 0 ${svg.getAttribute('width')} ${svg.getAttribute('height')}`);
      svg.removeAttribute('width');
      svg.removeAttribute('height');
      const style = (svg as SVGElement).style;
      style.width = '100%';
      style.height = 'auto';
      style.maxWidth = 'none';
      style.display = 'block';
      style.fontSize = `${FONT}px`;
      node.replaceChildren(svg);
    };
  }

  const spike = $derived(name === 'spike' ? spikeFigure() : null);
  const kernels = $derived(name === 'kernels' ? kernelCurves() : null);
  const gain = $derived(name === 'gain' ? gainCurves() : null);
  const thetaGuide: Guide = { label: `ϑ = ${THETA} mV`, tone: 'muted', y: [THETA] };
</script>

{#snippet key(traces: Trace[])}
  {#each colored(traces) as t (t.label)}
    <span class="sample"><svg viewBox="0 0 30 6" aria-hidden="true"><line x1="0" y1="3" x2="30" y2="3" stroke={t.color} stroke-width="2" stroke-dasharray={t.dash} /></svg>{t.label}</span>
  {/each}
{/snippet}

<figure>
  {#if spike}
    <div class="key">{@render key(spike.traces)}</div>
    <div
      {@attach fitted(
        size =>
          lineChart(size, {
            traces: colored(spike.traces),
            xDomain: [-14, 20],
            yDomain: [-20, 20],
            xLabel: '発火からの時間 t − tᶠ (ms)',
            yLabel: 'u (mV)',
            legend: false,
            guides: [thetaGuide, { label: 'tᶠ', tone: 'muted', x: [0] }],
          }),
        190,
      )}
    ></div>
  {:else if kernels}
    <div class="panels">
      <div class="pane">
        <div class="key"><span>(a) 強いパルスで発火させた軌道</span></div>
        <div {@attach fitted(size => lineChart(size, { traces: colored(kernels.eta), xDomain: [0, 20], xLabel: '発火からの時間 σ (ms)', yLabel: 'η₁ (mV)', legend: false }), 110)}></div>
      </div>
      <div class="pane">
        <div class="key"><span>(b) 発火の Δt 後の弱いパルスへの応答</span></div>
        <div class="key">{@render key(kernels.eps)}</div>
        <div {@attach fitted(size => lineChart(size, { traces: colored(kernels.eps), xDomain: [-1, 20], yDomain: [-0.3, 1.05], xLabel: 'パルスからの時間 s (ms)', yLabel: 'ε₁⁽¹⁾ (mV)', legend: false }), 110)}></div>
      </div>
    </div>
  {:else if gain}
    <div class="key">{@render key(gain)}</div>
    <div {@attach fitted(size => lineChart(size, { traces: colored(gain), xDomain: [0, 20], yDomain: [0, 125], xLabel: '一定の電流 I (µA/cm²)', yLabel: '発火率 (Hz)', legend: false }), 190)}></div>
  {/if}
  <figcaption>{caption}</figcaption>
</figure>

<style>
  figure {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6cqw;
  }
  figcaption {
    font-size: 2.1cqw;
    line-height: 1.4;
  }
  .panels {
    display: grid;
    grid-template-columns: 1fr 1fr;
    column-gap: 3cqw;
  }
  /* 線の見本の段の数が違っても、グラフの下端をそろえる */
  .pane {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 0.4cqw;
  }
  .key {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    column-gap: 2cqw;
    font-size: 2.1cqw;
    line-height: 1.3;
  }
  .sample {
    display: inline-flex;
    align-items: center;
    gap: 0.6cqw;
    white-space: nowrap;
  }
  .sample svg {
    width: 4cqw;
    height: 0.8cqw;
  }
</style>
