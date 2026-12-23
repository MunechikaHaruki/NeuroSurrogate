<!-- 実験 kam-closure-break のページ。速さが桁で違う組をわざと足し、KAM が崩れた所を補正が戻せるかを見る。段 3 は kam-closure-ladder の最後の段と同じもの。 -->
<script lang="ts">
  import { tex } from '../../lib/draw/tex.ts';
  import Compare, { type Group, type Row } from './blocks/compare.svelte';
  import Page from './blocks/page.svelte';
  import Speeds from './blocks/speeds.svelte';

  const BS = `soma の ${tex`b, s`}`;
  const RC = `Ca だけの 12 区画の ${tex`r, c`}`;
  const CORRECTED_BS = 'kam-closure-cells-bs(anchor=true)';
  const CORRECTED_RC = 'kam-closure-cells-rc(anchor=true)';
  const ROWS: Row[] = [
    { model: 'kam-cells', label: '土台　KAM', cells: ['なし', '110'] },
    { model: 'kam-closure-cells(anchor=true)', label: '土台　KAM + 補正', cells: ['なし', '110'] },
    { model: 'kam-cells-bs', label: 'b, s　KAM', cells: [BS, '109'] },
    { model: CORRECTED_BS, label: 'b, s　KAM + 補正', cells: [BS, '109'] },
    { model: 'kam-cells-rc', label: 'r, c　KAM', cells: [RC, '98'] },
    { model: CORRECTED_RC, label: 'r, c　KAM + 補正', cells: [RC, '98'] },
  ];
  const STEADY = 'traub19NaDRCa-steady(duration=2000,value=3.01+9.04+15.06)';
  const GROUPS: Group[] = [
    { label: '19 区画', columns: [{ input: 'traub19NaDRCa-kistler(mean=15,sigma=20)', label: '揺らぐ' }] },
    {
      label: '19 区画、一定の電流',
      note: '時刻のずれが積もり、低く出る',
      columns: [
        { input: STEADY, point: 0, label: '0.1 nA' },
        { input: STEADY, point: 1, label: '0.3 nA' },
        { input: STEADY, point: 2, label: '0.5 nA' },
        { input: 'traub19NaDRCac14-steady(duration=2000,value=68.56)', label: '樹状突起' },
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
    { model: CORRECTED_BS, group: 'b+s', label: 'soma の b, s' },
    { model: CORRECTED_RC, group: 'r+c', label: 'Ca だけの区画の r, c' },
  ];
</script>

<Page question="ゲートの速さが桁で違って KAM が崩れる組でも、補正は元の発火へ戻せるか">
  <Compare fields={['土台に足した組', '1 細胞の状態']} rows={ROWS} groups={GROUPS} />
  <p>土台は、soma の {@html tex`h, n, a, c`} と、樹状突起の 4 区画の {@html tex`h, n, c`} をまとめた形（元の細胞の状態は 121 個）。ここへ、下の 2 組を 1 つずつ足す。soma だけの細胞には Ca だけの区画が無いので、{@html tex`r, c`} の行は土台と同じ値になる。</p>

  <h3>足した組が外す条件</h3>
  <p><a href="https://doi.org/10.1007/BF00197717">Kepler 1992</a> の 2 つの条件のうち、効きの向きはどちらの組もそろい、速さの条件（式(10)）だけを外す。</p>
  <table>
    <thead><tr><th>組</th><th>膜電位への効き</th><th>速さ</th></tr></thead>
    <tbody>
      <tr><td>{@html tex`b, s`}</td><td>どちらも上げる（A 電流の不活性化、Ca の活性化）</td><td>{@html tex`b`} が 1 桁以上遅い</td></tr>
      <tr><td>{@html tex`r, c`}</td><td>どちらも下げる（Ca の不活性化、K(Ca) の活性化）</td><td>{@html tex`r`} が 1 桁以上遅い。静止電位の近くでは {@html tex`\bar r = 1`} に張り付き、{@html tex`r`} から {@html tex`\psi`} が決まらない</td></tr>
    </tbody>
  </table>
  <Speeds groups={SPEEDS} />
  <p class="caption">ゲートの時定数（対数軸）。黒の破線は、KAM + 補正がまとめた 1 本の戻る速さ。1 本にすると、遅いゲートと速いゲートのどちらかは必ず違う速さで動く。</p>

  <h3>補正で直せる範囲</h3>
  <p>補正 {@html tex`(\psi - V)\sum_k \xi_k\,\theta_k(\psi, V)`} が見るのは、今の {@html tex`\psi`} と {@html tex`V`} だけ。遅いゲートは過去の発火の跡を長く持つので、同じ {@html tex`(\psi, V)`} でも値が違う。その分は、係数をどう選んでも直せない。</p>
</Page>
