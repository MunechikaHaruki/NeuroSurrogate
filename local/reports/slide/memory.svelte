<!--
  研究報告のスライド（../slide.svx）の「脳シミュレーションの問題」の図。左は GPU で詳細なニューロンを計算した先行研究、右は同じ大きさの VRAM に細胞の状態を積んだ模式図で、
  元のモデルでは 5 個目があふれ、1 細胞の状態を減らすと 5 個目まで入る。細胞 1 個の高さの比は、このあとの実測（972 B と 885 B）に合わせてある。
-->
<script lang="ts">
  import { PALETTE } from 'svx-kit/palette';

  const RED = '#cc3333';
  const CELLS = [1, 2, 3, 4, 5];
  /** 細胞 1 個の高さ（元のモデル、状態を減らしたモデル）と、VRAM の高さ（減らした 5 個がちょうど入る）。 */
  const FULL = 42;
  const REDUCED = (FULL * 885) / 972;
  const CAPACITY = REDUCED * CELLS.length;
  const TOP = 64;
  const WIDTH = 190;
  const STACKS = [
    { x: 165, height: FULL, title: '元のモデル', note: '細胞 5 が入りきらない' },
    { x: 435, height: REDUCED, title: '状態を減らす', note: '細胞 5 まで入る' },
  ];
  const FITS = STACKS.map(s => CELLS.map(i => s.height * i <= CAPACITY + 0.5));
</script>

<div class="page">
  <dl>
    <dt>GPU で詳細なニューロンを<br />並列に計算</dt>
    <dd>1 枚で約 1 万個<br />（<a href="https://doi.org/10.1038/s41467-023-41553-7">Zhang et al. 2023</a>）</dd>
    <dt>規模を広げると<br />メモリの容量が課題</dt>
    <dd>（<a href="https://doi.org/10.3389/fninf.2019.00063">Kumbhar et al. 2019</a>）</dd>
  </dl>
  <svg viewBox="0 0 650 312" role="img" aria-label="同じ大きさの VRAM に、元のモデルでは細胞 5 個目が入りきらず、状態を減らすと入る">
    <defs>
      <marker id="memory-ink" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill={PALETTE.ink} /></marker>
      <marker id="memory-green" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill={PALETTE.green} /></marker>
    </defs>
    <rect x="1" y="116" width="92" height="60" rx="4" fill="white" stroke={PALETTE.ink} stroke-width="2" />
    <text x="47" y="154" text-anchor="middle" font-weight="700">GPU</text>
    <line x1="99" x2="159" y1="146" y2="146" stroke={PALETTE.ink} stroke-width="2" marker-start="url(#memory-ink)" marker-end="url(#memory-ink)" />
    <text x="0" y="206">1 刻みごとに</text>
    <text x="0" y="234">全状態を</text>
    <text x="0" y="262">読み書き</text>
    <line x1="370" x2="420" y1="158" y2="158" stroke={PALETTE.green} stroke-width="5" marker-end="url(#memory-green)" />
    {#each STACKS as stack, s (stack.title)}
      <text x={stack.x + WIDTH / 2} y="22" text-anchor="middle" font-weight="700">{stack.title}</text>
      <text x={stack.x + WIDTH / 2} y="54" text-anchor="middle" fill={PALETTE.subtle}>VRAM（GPU のメモリ）</text>
      {#each CELLS as cell, i (cell)}
        {@const fits = FITS[s]![i]}
        <rect x={stack.x + 6} y={TOP + i * stack.height + 2} width={WIDTH - 12} height={stack.height - 4} fill={fits ? PALETTE.green : 'white'} fill-opacity={fits ? 0.16 : 1} stroke={fits ? PALETTE.green : RED} stroke-width="1.8" stroke-dasharray={fits ? undefined : '6 4'} />
        {#if fits}<text x={stack.x + WIDTH / 2} y={TOP + (i + 0.5) * stack.height + 8} text-anchor="middle">細胞 {cell} の状態</text>{/if}
      {/each}
      <rect x={stack.x} y={TOP - 1} width={WIDTH} height={CAPACITY + 2} fill="none" stroke={PALETTE.ink} stroke-width="3" />
      <text x={stack.x + WIDTH / 2} y="302" text-anchor="middle" fill={s === 0 ? RED : PALETTE.green}>{stack.note}</text>
    {/each}
  </svg>
</div>

<style>
  .page {
    display: grid;
    grid-template-columns: 27cqw minmax(0, 1fr);
    gap: 3cqw;
    align-items: center;
    margin-top: -1.5cqw;
    font-size: 2.1cqw;
    line-height: 1.3;
  }
  dl,
  dd {
    margin: 0;
    white-space: nowrap;
  }
  dt {
    font-weight: 700;
  }
  dd + dt {
    margin-top: 1.6cqw;
  }
  svg {
    display: block;
    fill: currentColor;
    width: 100%;
    font-size: 22px;
  }
</style>
