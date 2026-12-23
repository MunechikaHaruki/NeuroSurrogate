<!-- スライド kam-nn（../kam-nn.svx）の NN のグラフ。2 → 8 → 8 → 5 のノードと結合を全部描く。バイアスは線にせず、各層の下の式で示す。 -->
<script lang="ts">
  import { PALETTE } from '../../../lib/draw/palette.ts';
  import { texText } from '../../../lib/draw/tex.ts';

  const RED = '#cc3333';
  const TOP = 34;
  const HEIGHT = 290;
  /** 層。x は横の位置、names はノードの横に置く名前（中の層は無し）、formula は層の下の式。 */
  const LAYERS = [
    { x: 170, size: 2, title: '入力 2', names: [String.raw`$\psi$`, String.raw`$V$`], formula: String.raw`$\mathbf{u} = \begin{bmatrix} (\psi + 40)/30 \\ (V + 40)/30 \end{bmatrix}$` },
    { x: 390, size: 8, title: '8', names: [], formula: String.raw`$\mathbf{y}_1 = \tanh(\mathbf{W}_1 \mathbf{u} + \mathbf{b}_1)$` },
    { x: 610, size: 8, title: '8', names: [], formula: String.raw`$\mathbf{y}_2 = \tanh(\mathbf{W}_2 \mathbf{y}_1 + \mathbf{b}_2)$` },
    { x: 830, size: 5, title: '出力 5', names: ['r_0', 'r_h', 'r_n', 'r_a', 'r_c'].map(r => String.raw`$\textcolor{#cc3333}{${r}}$`), formula: String.raw`$\textcolor{#cc3333}{\mathbf{r}} = \exp(\mathbf{W}_3 \mathbf{y}_2 + \mathbf{b}_3)$` },
  ];
  const USES = ['ψ の速さへ', 'h へ', 'n へ', 'a へ', 'c へ'];

  /** size 個のノードの高さ。 */
  function heights(size: number): number[] {
    return Array.from({ length: size }, (_, i) => TOP + ((i + 0.5) * HEIGHT) / size);
  }
</script>

<svg viewBox="0 0 1000 392" role="img" aria-label="ψ と V を受け、8 個の層を 2 段通って倍率を 5 つ出す全結合のニューラルネットワーク" style="width: 100%; display: block; font-size: 20px;">
  {#each LAYERS.slice(1) as to, l (to.x)}
    {@const from = LAYERS[l]!}
    {#each heights(from.size) as i (i)}
      {#each heights(to.size) as j (j)}
        <line x1={from.x} y1={i} x2={to.x} y2={j} stroke={PALETTE.neutral} stroke-width="0.9" />
      {/each}
    {/each}
  {/each}
  {#each LAYERS as layer, l (layer.x)}
    {@const out = l === LAYERS.length - 1}
    <text x={layer.x} y="18" text-anchor="middle" fill={PALETTE.subtle}>{layer.title}</text>
    {#each heights(layer.size) as y, i (y)}
      <circle cx={layer.x} cy={y} r="13" fill="white" stroke={out ? RED : PALETTE.ink} stroke-width="2.2" />
      {#if layer.names[i]}
        <foreignObject x={out ? layer.x + 22 : layer.x - 60} y={y - 16} width="38" height="32"><div class="name">{@html texText(layer.names[i]!)}</div></foreignObject>
      {/if}
      {#if out}<text x={layer.x + 62} y={y + 7} font-size="17">{USES[i]}</text>{/if}
    {/each}
    <foreignObject x={layer.x - 110} y={TOP + HEIGHT + 8} width="220" height="58"><div class="name formula">{@html texText(layer.formula)}</div></foreignObject>
  {/each}
</svg>

<style>
  .name {
    display: flex;
    height: 100%;
    align-items: center;
    justify-content: center;
    line-height: 1.2;
    white-space: nowrap;
  }
  /* 隣の層の式と離す */
  .formula {
    font-size: 0.85em;
  }
</style>
