<!--
  研究報告のスライド（../slide.svx）の図。name で図を選ぶ。
  他人の図（論文・教科書・NeuroMorpho）は公開しないので ref/ に手元の原本への link だけを置き、Git には入れない（.gitignore）。
  ref/ に無い図は、何の図かの文字だけを出す。
-->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import { rates } from '../materials/kam-on-traub/traub.ts';
  /** ref/ の図のファイル名 → URL（無いファイルは載らない）。 */
  const files = import.meta.glob('./ref/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

  /** 図 1 枚。file は ref/ の中の名前、caption は下に添える出典（\n で改行）、height はスライドの幅に対する高さ [cqw]。 */
  type Picture = { file: string; caption: string; height: number };

  /** スライドごとの図の並び（左から）。 */
  const FIGURES: Record<string, Picture[]> = {
    response: [{ file: 'traub_experiment.png', caption: '実験：ニューロンの膜電位\n（Traub et al. 1991 fig 4B）', height: 12 }],
    neuron: [{ file: 'pyramidal.png', caption: 'モルモットの CA3 錐体細胞（NeuroMorpho.Org）', height: 11 }],
    compartments: [{ file: 'traub_comp.png', caption: '19 コンパートメントのモデル（Traub et al. 1991）', height: 7 }],
    rate: [],
  };

  let { name }: { name: keyof typeof FIGURES } = $props();

  /** 図の文字の大きさ [px]。図は幅 PLOT_WIDTH で描いて縮めるので、スライドの上では本文より少し小さく見える大きさにする。 */
  const PLOT_WIDTH = 560;
  const FONT = 30;
  /** レート関数の図の電位の範囲 [mV] と刻み。 */
  const RATE_DOMAIN: [number, number] = [-80, 40];
  const RATE_STEP = 0.5;

  /** h の開くレート α_h(V) と閉じるレート β_h(V)（Traub et al. 1991。研究コードの traub.json の値）を電位に対して描く小さい図。 */
  function rateFigure(node: HTMLElement): void {
    const samples: { v: number; alpha: number; beta: number }[] = [];
    for (let v = RATE_DOMAIN[0]; v <= RATE_DOMAIN[1]; v += RATE_STEP) {
      const h = rates(v).h;
      samples.push({ v, alpha: h.alpha, beta: h.beta });
    }
    const last = samples[samples.length - 1]!;
    const first = samples[0]!;
    const svg = Plot.plot({
      width: PLOT_WIDTH,
      height: 270,
      marginLeft: 90,
      marginRight: 60,
      marginTop: 20,
      marginBottom: 80,
      style: { fontSize: `${FONT}px`, background: 'transparent' },
      x: { domain: RATE_DOMAIN, label: 'V (mV)', labelAnchor: 'center', labelArrow: 'none', labelOffset: 68, ticks: [-60, 0], tickSize: 0, tickPadding: 12 },
      y: { domain: [0, 4.2], label: 'ms⁻¹', labelAnchor: 'center', labelArrow: 'none', ticks: [0, 2, 4], tickFormat: 'd', tickSize: 0, tickPadding: 12 },
      marks: [
        Plot.line(samples, { x: 'v', y: 'alpha', stroke: 'black', strokeWidth: 2.5 }),
        Plot.line(samples, { x: 'v', y: 'beta', stroke: 'black', strokeWidth: 2.5, strokeDasharray: '8 6' }),
        Plot.text([first], { x: 'v', y: 'alpha', text: () => 'α', dx: 0, dy: -24, textAnchor: 'start' }),
        Plot.text([last], { x: 'v', y: 'beta', text: () => 'β', dx: 14, textAnchor: 'start' }),
      ],
    });
    svg.setAttribute('viewBox', `0 0 ${svg.getAttribute('width')} ${svg.getAttribute('height')}`);
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.style.width = '100%';
    svg.style.height = 'auto';
    svg.style.display = 'block';
    node.append(svg);
  }
</script>

<div style="display: flex; justify-content: center; align-items: center; gap: 4cqw;">
  {#each FIGURES[name] as picture (picture.file)}
    {@const url = files[`./ref/${picture.file}`]}
    <figure style="margin: 0; display: flex; flex-direction: column; align-items: center; gap: 0.6cqw;">
      {#if url}
        <img src={url} alt={picture.caption} style="height: {picture.height}cqw; width: auto;" />
      {:else}
        <span style="height: {picture.height}cqw; display: flex; align-items: center;">（図：{picture.file}）</span>
      {/if}
      {#if picture.caption}
        <figcaption style="font-size: 2.1cqw; text-align: center; white-space: pre-line;">{picture.caption}</figcaption>
      {/if}
    </figure>
  {/each}
  {#if name === 'rate'}
    <div style="width: 19cqw;" {@attach rateFigure}></div>
  {/if}
</div>
