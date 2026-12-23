<!-- 実験 results のページ。スライドと修論に載せる値。Traub 1991 の図 8・9 と同じ並びの発火の様式（描くのは lib/draw/traces.svelte）、Γ の表、比べた 2 つの形の式、条件。
  ▼は尖端側 0.6λ の区画 c14 の Ca スパイク（Na を持たない区画なので、0 mV を上向きに越えた時刻。論文のまとめ traub-model の図と同じ判定）。 -->
<script lang="ts">
  import Traces from '../../lib/draw/traces.svelte';
  import { SERIES } from '../../lib/draw/palette.ts';
  import { eq, tex } from '../../lib/draw/tex.ts';
  import Compare, { type Group, type Row } from './blocks/compare.svelte';
  import Page from './blocks/page.svelte';

  const KAM = 'kam-cells';
  const CORRECTED = 'kam-closure-cells(anchor=true)';
  const SOMA_STEADY = 'traub19NaDR-steady(duration=2000,value=3.01+9.04+15.06)';
  const DENDRITE_STEADY = 'traub19NaDRc14-steady(duration=2000,value=68.56)';
  const CONDITIONS = [
    { input: SOMA_STEADY, point: 0, label: '細胞体へ 0.1 nA' },
    { input: SOMA_STEADY, point: 1, label: '細胞体へ 0.3 nA' },
    { input: SOMA_STEADY, point: 2, label: '細胞体へ 0.5 nA' },
    { input: DENDRITE_STEADY, point: 0, label: '樹状突起へ 1.5 nA' },
  ];
  const LINES = [
    { model: null, label: '元のモデル', color: SERIES[0] },
    { model: KAM, label: 'KAM', color: SERIES[1] },
    { model: CORRECTED, label: 'KAM + 補正', color: SERIES[2] },
  ];
  const ROWS: Row[] = [
    { model: KAM, label: 'KAM', cells: ['110'] },
    { model: CORRECTED, label: 'KAM + 補正', cells: ['110'] },
  ];
  const GROUPS: Group[] = [
    {
      label: '19 区画、変わる電流',
      columns: [
        { input: 'traub19NaDR-kistler(mean=15,sigma=20)', label: '揺らぐ' },
        { input: 'traub19NaDR-quasi-at(mean=15,amplitude=15)', label: '準周期' },
      ],
    },
    {
      label: '19 区画、一定の電流',
      columns: [
        { input: SOMA_STEADY, point: 0, label: '0.1 nA' },
        { input: SOMA_STEADY, point: 1, label: '0.3 nA' },
        { input: SOMA_STEADY, point: 2, label: '0.5 nA' },
        { input: DENDRITE_STEADY, label: '樹状突起' },
      ],
    },
    {
      label: 'soma だけ',
      columns: [
        { input: 'traub1-kistler(mean=0,sigma=20)', label: '揺らぐ' },
        { input: 'traub1-quasi', label: '準周期' },
      ],
    },
  ];
</script>

<Page question="状態を 121 個から 110 個へ減らした KAM と KAM + 補正は、元の細胞の発火を保つか">
  <Traces experiment="results" conditions={CONDITIONS} rows={LINES} dendrite="c14" />
  <p class="caption">一定の電流を 2 s 入れ続けたときの soma の膜電位（縦軸は −85〜55 mV）。<a href="https://doi.org/10.1152/jn.1991.66.2.635">Traub 1991</a> の図 8・9 の条件で、元の細胞は、細胞体への電流を強めるとバーストから単発の発火へ移り、樹状突起へ入れると短いバーストになる。</p>

  <h3>発火の時刻の一致</h3>
  <Compare fields={['1 細胞の状態']} rows={ROWS} groups={GROUPS} ops />
  <p>一定の電流では、発火の様式が同じでも、周期が少し違うだけで時刻のずれが積もり、Γ は 0 へ落ちる。この 4 条件は上の波形で見る。</p>

  <h3>比べた 2 つの形</h3>
  <p>Na と DR を持つ 5 区画で、動きの近いゲート {@html tex`x_i`} を 1 本の等価電位 {@html tex`\psi`} にまとめ、{@html tex`x_i = \bar x_i(\psi)`} で戻す。soma は {@html tex`h, n, a, c`}、樹状突起の 4 区画は {@html tex`h, n, c`}。膜電位 {@html tex`V`} とほかのゲートは元の式のまま。</p>
  {@html eq`\dot\psi = \underbrace{\frac{\sum_i D_i\,\dot x_i}{\sum_j D_j\,\bar x_j'(\psi)}}_{\text{KAM}} + \underbrace{(\psi - V)\sum_k \xi_k\,\theta_k(\psi, V)}_{\text{補正}}, \qquad D_i = \frac{\partial \dot V}{\partial x_i}`}
  <ul>
    <li>KAM は、膜電位に強く効くゲートの速さを重く見た平均（<a href="https://doi.org/10.1007/BF00197717">Kepler 1992</a> の式(6)の重み）。学習しない。</li>
    <li>補正は、速さのそろわない組で平均がずれる分を足す。{@html tex`\psi = V`} で 0 になるので、落ち着く先は KAM のまま。係数 {@html tex`\xi`} は、置き換えた細胞を 20 ms の窓ごとに走らせた膜電位が、元に重なるように決める。soma と樹状突起で別に学ぶ。</li>
  </ul>

  <h3>条件</h3>
  <table>
    <thead><tr><th>電流</th><th>中身</th></tr></thead>
    <tbody>
      <tr><td>揺らぐ</td><td>2 ms ごとに正規乱数を引いて結ぶ（<a href="https://doi.org/10.1162/neco.1997.9.5.1015">Kistler 1997</a>）。標準偏差 20 μA/cm²。19 区画では隣へ電流が逃げるので、平均を 0 から 15 に上げる</td></tr>
      <tr><td>準周期</td><td>周期の比が {@html tex`\sqrt 2`} の正弦波 2 つの和（Kepler 1992 の図 8）。19 区画では soma だけの 3 倍の強さ</td></tr>
      <tr><td>一定</td><td>soma へ 0.1・0.3・0.5 nA、尖端側 0.6λ の樹状突起へ 1.5 nA</td></tr>
      <tr><td>学習</td><td>4 つの値を 20 ms ごとに選び直す 9 s の電流を、19 区画の soma へ。上のどれとも別</td></tr>
    </tbody>
  </table>
</Page>
