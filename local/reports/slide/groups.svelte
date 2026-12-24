<!-- 研究報告のスライド（../slide.svx）の、まとめる組ごとの、KAM だけでの一致率 Γ（学習に使っていない 9 つの電流の平均）と減る状態の数の表。値は API（実験 kam-network-why）から読む。 -->
<script lang="ts">
  import { ask } from '../../lib/app/api.ts';
  import { math } from '../../lib/draw/tex.ts';
  import { SERIES } from 'svx-kit/palette';
  import { VARYING, gammasOf, mean } from './gamma.ts';

  /** 組の名前と、19 区画の全体で減る状態の数（h・n・c は 5 区画、a は細胞体だけが持つ）。 */
  const ROWS = [
    { model: 'kam-hn', tex: 'h,\\ n', removed: 5 },
    { model: 'kam-hna', tex: 'h,\\ n,\\ a', removed: 6 },
    { model: 'kam-hnc', tex: 'h,\\ n,\\ c', removed: 10 },
    { model: 'kam', tex: 'h,\\ n,\\ a,\\ c', removed: 11 },
  ];
  const reply = ask('compare', { experiment: 'kam-network-why', comp: 'soma' });
</script>

{#await reply}
  <p>（表を読んでいる）</p>
{:then found}
  <div class="grid">
    <span class="head">まとめる組</span><span class="head">減る数</span><span class="head left">一致率 Γ（{VARYING.length} 電流の平均、1 で完全に一致）</span>
    {#each ROWS as row (row.model)}
      {@const gamma = mean(gammasOf(found, row.model))}
      <span>{@html math(row.tex)}</span>
      <span>{row.removed}</span>
      <span class="bar"><i style:width="{Math.max(0, gamma) * 80}%" style:background={SERIES[1]}></i>{gamma.toFixed(2)}</span>
    {/each}
  </div>
{:catch e}
  <p>（表を読めない：{String(e)}）</p>
{/await}

<style>
  .grid {
    display: grid;
    grid-template-columns: 16cqw 11cqw minmax(0, 1fr);
    row-gap: 0.5cqw;
    align-items: center;
    font-size: 2.1cqw;
    text-align: center;
  }
  .head {
    font-weight: 700;
  }
  .left {
    text-align: left;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 1cqw;
    font-variant-numeric: tabular-nums;
  }
  .bar i {
    height: 1.9cqw;
  }
</style>
