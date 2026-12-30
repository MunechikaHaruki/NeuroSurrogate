<!-- 研究報告のスライド（./index.svx）の「評価の指標」の図。元のモデルの発火ごとに ±2 ms の窓を置き、サロゲートモデルの発火が窓に入れば一致、入らなければ外れと数える。発火の時刻は模式で、実際の値ではない。 -->
<script lang="ts">
  import { PALETTE } from 'svx-kit/palette';

  const RED = '#cc3333';
  const BLUE = '#3333b3';
  /** 発火の時刻（0〜1）。サロゲートモデルは、途中に余計な発火が 1 本あり、最後の 1 本が窓から外れる。 */
  const ORIGINAL = [0.08, 0.27, 0.46, 0.66, 0.88];
  const SURROGATE = [0.09, 0.26, 0.36, 0.47, 0.67, 0.95];
  /** 時刻の始まりの位置と 1 の長さ、窓の幅、行の高さと間。 */
  const LEFT = 490;
  const LENGTH = 1100;
  const WINDOW = 55;
  const ROW = 100;
  const NEXT = 120;

  const x = (t: number) => LEFT + t * LENGTH;
  const matched = (t: number) => ORIGINAL.some(o => Math.abs(o - t) * LENGTH < WINDOW / 2);
  const ROWS = [
    { name: '元のモデル', spikes: ORIGINAL.map(t => ({ t, color: PALETTE.ink })) },
    { name: 'サロゲートモデル', spikes: SURROGATE.map(t => ({ t, color: matched(t) ? BLUE : RED })) },
  ];
</script>

{#snippet band(left: number, top: number, height: number)}
  <rect x={left} y={top} width={WINDOW} {height} fill={PALETTE.green} fill-opacity="0.35" />
  <path d="M{left} {top}v{height}M{left + WINDOW} {top}v{height}" stroke={PALETTE.green} stroke-width="4" />
{/snippet}

<svg viewBox="0 0 1600 290" role="img" aria-label="元のモデルの発火の前後 2 ms の窓に入ったサロゲートモデルの発火を一致、入らなかった発火を外れと数える">
  {#each ROWS as row, r (row.name)}
    <text x={LEFT - 40} y={r * NEXT + ROW / 2 + 20} text-anchor="end" font-size="56">{row.name}</text>
    {#each ORIGINAL as t (t)}{@render band(x(t) - WINDOW / 2, r * NEXT, ROW)}{/each}
    {#each row.spikes as { t, color } (t)}<rect x={x(t) - 4.5} y={r * NEXT + 15} width="9" height="70" fill={color} />{/each}
  {/each}
  {@render band(LEFT, 245, 30)}
  <text x={LEFT + 70} y="276" font-size="46">元の発火の前後 2 ms の窓</text>
  <rect x="1150" y="243" width="9" height="36" fill={BLUE} />
  <text x="1172" y="276" font-size="46" fill={BLUE}>一致</text>
  <rect x="1320" y="243" width="9" height="36" fill={RED} />
  <text x="1342" y="276" font-size="46" fill={RED}>外れ</text>
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    fill: currentColor;
  }
</style>
