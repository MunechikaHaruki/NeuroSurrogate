<!-- スライド rackauckas-ude（../rackauckas-ude.svx）が置く図。図の名前 name とキャプション caption を受け、線の見本、グラフ、下のキャプションを描く。グラフは決めた大きさで描いて置いた幅に引き伸ばす。計算は model.ts。 -->
<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { lineChart } from '../../../lib/draw/charts.ts';
  import { PALETTE } from '../../../lib/draw/palette.ts';
  import type { Size } from '../../../lib/draw/plot.ts';
  import { missingTermFigure, type Trace } from './model.ts';

  /** 描く図の名前と、図の下に添えるキャプション（文字だけ）。 */
  let { name, caption }: { name: string; caption: string } = $props();

  /** 線の色。並べた順に使う。青は投影で見にくいので使わない。 */
  const COLORS = [PALETTE.ink, '#c26935'];
  /** グラフを描く幅 [px] と字の大きさ [px]。スライドの半分ほどの幅に引き伸ばすと、字が本文より少し小さく見える。 */
  const WIDTH = 280;
  const FONT = 13.5;

  function colored(traces: Trace[]): (Trace & { color: string })[] {
    return traces.map((t, i) => ({ ...t, color: COLORS[i % COLORS.length] }));
  }

  /** グラフを幅 WIDTH・高さ height で描き、SVG を置いた幅いっぱいに引き伸ばす。字は FONT にそろえる。 */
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

  const lv = $derived(name === 'missing' ? missingTermFigure() : null);
</script>

{#snippet key(traces: Trace[])}
  {#each colored(traces) as t (t.label)}
    <span class="sample"><svg viewBox="0 0 30 6" aria-hidden="true"><line x1="0" y1="3" x2="30" y2="3" stroke={t.color} stroke-width="2" stroke-dasharray={t.dash} /></svg>{t.label}</span>
  {/each}
{/snippet}

<figure>
  {#if lv}
    <div class="key">{@render key(lv.missing)}</div>
    <div {@attach fitted(size => lineChart(size, { traces: colored(lv.missing), xDomain: [0, 12], xLabel: 't', yLabel: 'U', legend: false }), 130)}></div>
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
