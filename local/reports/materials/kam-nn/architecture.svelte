<!-- スライド kam-nn（../kam-nn.svx）のアーキテクチャ図。1 刻みの計算を、上に元のモデル、下に KAM + NN で並べ、列（状態、倍率、ゲート、状態の速さ）をそろえる。赤が KAM に足した部分で、赤を除けば KAM。 -->
<script lang="ts">
  import { PALETTE } from '../../../lib/draw/palette.ts';
  import { texText } from '../../../lib/draw/tex.ts';

  const RED = '#cc3333';
  type Box = { x: number; y: number; w: number; h: number; tex: string; red?: boolean };
  type Arrow = { d: string; red?: boolean; tex?: string; at?: [number, number] };

  const VOLTAGE = String.raw`$C\dot V = -I(V, x_g) + I_{\rm ext}$`;
  const BOXES: Box[] = [
    { x: 70, y: 32, w: 110, h: 44, tex: String.raw`$V$` },
    { x: 70, y: 98, w: 110, h: 44, tex: String.raw`$h,\ n,\ a,\ c$` },
    { x: 745, y: 32, w: 250, h: 44, tex: VOLTAGE },
    { x: 745, y: 98, w: 250, h: 44, tex: String.raw`$\dot x_g = k_g(V)\,[\bar x_g(V) - x_g]$` },
    { x: 70, y: 190, w: 110, h: 44, tex: String.raw`$V$` },
    { x: 70, y: 310, w: 110, h: 44, tex: String.raw`$\psi$` },
    { x: 235, y: 250, w: 70, h: 44, tex: 'NN', red: true },
    { x: 400, y: 190, w: 280, h: 44, tex: String.raw`$x_g = \bar x_g\bigl(V + \textcolor{#cc3333}{r_g}(\psi - V)\bigr)$` },
    { x: 745, y: 190, w: 250, h: 44, tex: VOLTAGE },
    { x: 745, y: 310, w: 250, h: 44, tex: String.raw`$\dot\psi = \textcolor{#cc3333}{r_0}\, F_{\rm KAM}(\psi, V, x_g)$` },
  ];
  const ARROWS: Arrow[] = [
    { d: 'M180 54 H741' },
    { d: 'M180 120 H741' },
    { d: 'M650 120 L741 66' },
    { d: 'M650 54 L741 108' },
    { d: 'M180 204 H396' },
    { d: 'M180 222 L231 260', red: true },
    { d: 'M180 320 L231 284', red: true },
    { d: 'M305 264 L396 224', red: true, tex: String.raw`$\textcolor{#cc3333}{r_h, r_n, r_a, r_c}$`, at: [364, 238] },
    { d: 'M180 332 C420 332 540 320 560 238' },
    { d: 'M305 280 C420 296 600 318 741 322', red: true, tex: String.raw`$\textcolor{#cc3333}{r_0}$`, at: [410, 266] },
    { d: 'M180 346 H741' },
    { d: 'M680 212 H741' },
    { d: 'M660 234 L755 306' },
  ];
  const COLUMNS = [
    { x: 125, label: '覚える状態' },
    { x: 270, label: '倍率' },
    { x: 540, label: 'ゲートの値' },
    { x: 870, label: '状態の速さ' },
  ];
</script>

<svg viewBox="0 0 1000 358" role="img" aria-label="元のモデルと KAM + NN の 1 刻みの計算" style="width: 100%; display: block; font-size: 20px;">
  <defs>
    {#each [{ id: 'ink', color: PALETTE.ink }, { id: 'red', color: RED }] as m (m.id)}
      <marker id="kam-nn-{m.id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill={m.color} /></marker>
    {/each}
  </defs>
  {#each COLUMNS as c (c.label)}<text x={c.x} y="18" text-anchor="middle" fill={PALETTE.subtle}>{c.label}</text>{/each}
  <line x1="0" x2="1000" y1="166" y2="166" stroke={PALETTE.line} stroke-width="2" />
  <text x="0" y="94" font-weight="700">元</text>
  <text x="0" y="268" font-weight="700">KAM</text>
  <text x="0" y="292" font-weight="700" fill={RED}>+ NN</text>
  {#each ARROWS as a (a.d)}
    <path d={a.d} fill="none" stroke={a.red ? RED : PALETTE.ink} stroke-width="1.8" marker-end="url(#kam-nn-{a.red ? 'red' : 'ink'})" />
    {#if a.tex && a.at}<foreignObject x={a.at[0]} y={a.at[1]} width="140" height="30">{@html texText(a.tex)}</foreignObject>{/if}
  {/each}
  {#each BOXES as b (`${b.x},${b.y}`)}
    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="4" fill="white" stroke={b.red ? RED : PALETTE.ink} stroke-width={b.red ? 3 : 1.8} />
    <foreignObject x={b.x} y={b.y} width={b.w} height={b.h}><div class="box" style:color={b.red ? RED : undefined}>{@html texText(b.tex)}</div></foreignObject>
  {/each}
</svg>

<style>
  .box {
    display: flex;
    height: 100%;
    align-items: center;
    justify-content: center;
    line-height: 1.2;
    white-space: nowrap;
  }
</style>
