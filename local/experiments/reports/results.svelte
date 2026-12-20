<!-- 実験 results のレポート（実験のページが共通の図の上に置く）。Traub 1991 の図 8・9 と同じ並びで、注入の強さと場所ごとの発火の様式を、元のモデル・KAM・KAM + 補正で並べる。
  線は soma の膜電位、▼は尖端側 0.6λ の区画 c14 の Ca スパイク（Na を持たない区画なので、0 mV を上向きに越えた時刻。論文のまとめ traub-model の図と同じ判定）。描くのは lib/draw/traces.svelte。 -->
<script lang="ts">
  import Traces from '../../lib/draw/traces.svelte';
  import { PALETTE, SERIES } from '../../lib/draw/palette.ts';

  const SOMA_STEADY = 'traub19NaDR-steady(duration=2000,value=3.01+9.04+15.06)';
  const DENDRITE_STEADY = 'traub19NaDRc14-steady(duration=2000,value=68.56)';
  /** 原著の 4 条件：系列、掃引の点、見出し。 */
  const CONDITIONS = [
    { input: SOMA_STEADY, point: 0, label: '細胞体へ 0.1 nA' },
    { input: SOMA_STEADY, point: 1, label: '細胞体へ 0.3 nA' },
    { input: SOMA_STEADY, point: 2, label: '細胞体へ 0.5 nA' },
    { input: DENDRITE_STEADY, point: 0, label: '樹状突起へ 1.5 nA' },
  ];
  /** 並べる線：モデルの名前（元のモデルは null）と見出しと色。 */
  const ROWS = [
    { model: null, label: '元のモデル', color: SERIES[0] },
    { model: 'kam-cells', label: 'KAM', color: SERIES[1] },
    { model: 'kam-closure-cells(anchor=true)', label: 'KAM + 補正', color: SERIES[2] },
  ];
</script>

<section class="report">
  <p class="lead">
    Traub 1991 の図 8・9 と同じ条件で、注入の強さと場所によって発火の様式が変わるか（細胞体へ弱い・中くらい・強い注入で、バースト → 混在 → 単発、樹状突起への注入で短いバースト）を、元のモデル・KAM・KAM + 補正で並べる。線は soma の膜電位、<span style:color={PALETTE.rust}>▼</span>は尖端側 0.6λ の区画（c14）の Ca スパイク。
  </p>
  <Traces experiment="results" conditions={CONDITIONS} rows={ROWS} dendrite="c14" />
  <p class="caption">図　一定の電流を 2 s 入れ続けたときの soma の膜電位（縦軸は −85〜55 mV）と、尖端側 0.6λ の Ca スパイク（▼）</p>
</section>

<style>
  .report {
    font-size: 0.85em;
  }
  .lead,
  .caption {
    margin: 0.4em 0;
  }
</style>
