<!-- 実験 kam-closure-ladder のページ。まとめるゲートを段ごとに増やし、KAM と KAM + 補正の Γ を並べる。段が KAM の速さの条件をどれだけ外すかは ./blocks/speeds.svelte。 -->
<script lang="ts">
  import { eq, tex } from '../../lib/draw/tex.ts';
  import Compare, { type Group, type Row } from './blocks/compare.svelte';
  import Page from './blocks/page.svelte';
  import Speeds from './blocks/speeds.svelte';

  const HN = tex`h, n`;
  const HNC = tex`h, n, c`;
  const HNAC = tex`h, n, a, c`;
  const shared = (grouping: string) => `kam-closure(anchor=true,net=traub19NaDR,teacher=train9k,grouping=${grouping})`;
  /** 段ごとに KAM と KAM + 補正。欄は soma の組、樹状突起の組、状態の数、補正の係数。 */
  const ROWS: Row[] = [
    { model: 'kam(grouping=h+n)', label: '1　KAM', cells: [HN, HN, '116', ''] },
    { model: shared('h+n'), label: '1　KAM + 補正', cells: [HN, HN, '116', '5 区画で共有'] },
    { model: 'kam(grouping=h+n+c)', label: '2　KAM', cells: [HNC, HNC, '111', ''] },
    { model: shared('h+n+c'), label: '2　KAM + 補正', cells: [HNC, HNC, '111', '5 区画で共有'] },
    { model: 'kam-cells', label: '3　KAM', cells: [HNAC, HNC, '110', ''] },
    { model: 'kam-closure-cells(anchor=true)', label: '3　KAM + 補正', cells: [HNAC, HNC, '110', '組ごと'] },
  ];
  const STEADY = 'traub19NaDR-steady(duration=2000,value=3.01+9.04+15.06)';
  const GROUPS: Group[] = [
    { label: '19 区画', columns: [{ input: 'traub19NaDR-kistler(mean=15,sigma=20)', label: '揺らぐ' }] },
    {
      label: '19 区画、一定の電流',
      note: '時刻のずれが積もり、低く出る',
      columns: [
        { input: STEADY, point: 0, label: '0.1 nA' },
        { input: STEADY, point: 1, label: '0.3 nA' },
        { input: STEADY, point: 2, label: '0.5 nA' },
        { input: 'traub19NaDRc14-steady(duration=2000,value=68.56)', label: '樹状突起' },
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
  const SPEEDS = [
    { model: shared('h+n'), group: 'h+n', label: '段 1：h, n' },
    { model: shared('h+n+c'), group: 'h+n+c', label: '段 2：c を足す' },
    { model: 'kam-closure-cells(anchor=true)', group: 'h+n+a+c', label: '段 3 の soma：a も足す' },
  ];
</script>

<Page question="1 本にまとめるゲートを増やしても、KAM + 補正は元の発火を保つか">
  <Compare fields={['soma の組', '樹状突起の組', '1 細胞の状態', '補正の係数']} rows={ROWS} groups={GROUPS} />
  <p>元の細胞の状態は 121 個。まとめるのは Na と DR を持つ 5 区画（soma と樹状突起の 4 つ）だけで、Ca だけの区画と受動の区画は元のまま。</p>

  <h3>段ごとの速さの差</h3>
  <p>ゲートを 1 本の等価電位 {@html tex`\psi`} にまとめてよいのは、膜電位への効きの向きがそろい、速さ {@html tex`k_i = \alpha_i + \beta_i`} が近いとき。<a href="https://doi.org/10.1007/BF00197717">Kepler 1992</a> の条件は</p>
  {@html eq`\frac{\left|\sum_j \alpha_j k_j - k_i\right|}{\sum_j k_j} \ll 1 \tag{10}`}
  <p>（{@html tex`\alpha_j`} は膜電位への効きの重み）。向きはどの段もそろう。速さは {@html tex`c`} を足すと離れる：{@html tex`c`} は静止電位の近くで一番速く、発火の間は一番遅い。</p>
  <Speeds groups={SPEEDS} />
  <p class="caption">ゲートの時定数 1/k（対数軸）。黒の破線は、KAM + 補正がまとめた 1 本の戻る速さ。色の線が離れるほど、1 本の速さでは足りない。式(10) の左辺は静止電位で読んだ値。</p>

  <h3>足した補正</h3>
  {@html eq`\dot\psi = (\text{KAM}) + (\psi - V)\sum_k \xi_k\,\theta_k(\psi, V)`}
  <p>{@html tex`\theta_k`} は、まとめたゲートのレート {@html tex`\alpha_x(V),\ \beta_x(V)`} と、それに {@html tex`\psi`} を掛けた項。係数 {@html tex`\xi`} は 0（KAM）から始め、膜電位の軌道に合わせて決める。段 1・2 は 5 区画が同じ係数を使い、段 3 は soma と樹状突起で別に学ぶ。</p>
</Page>
