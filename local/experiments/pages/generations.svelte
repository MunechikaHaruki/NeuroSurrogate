<!-- 実験 generations のページ。代理モデルの 5 つの世代を、同じ細胞・同じ学習電流・同じテスト電流で比べる。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { CompareReply } from '../../../shared/api/compare.ts';
  import { ask } from '../../lib/app/api.ts';
  import { later } from '../../lib/app/selection.svelte.ts';
  import { SERIES } from '../../lib/draw/palette.ts';
  import { axis, plot, PLOT_BASE, type Size } from '../../lib/draw/plot.ts';
  import { tex } from '../../lib/draw/tex.ts';
  import Compare, { type Group, type Row } from './blocks/compare.svelte';
  import { experiment } from './blocks/context.ts';
  import Page from './blocks/page.svelte';

  /** 世代。欄は、まとめるゲート、まとめ方、まとめた変数の式。 */
  const SIX = tex`m, n, c, a, h, b`;
  /** soma と、A を持たない樹状突起の組。 */
  const STANDARD = `${tex`h, n, a, c`}（樹状突起は ${tex`h, n, c`}）を 1 本に`;
  const FOUR = tex`h, n, a, c`;
  const ROWS: Row[] = [
    { model: 'ae-sindy', label: '1. AE + SINDy', cells: [`${SIX} を 5 本に`, 'AE', 'SINDy'] },
    { model: 'pca-sindy', label: '2. PCA + SINDy', cells: [STANDARD, 'PCA', 'SINDy'] },
    { model: 'galerkin-corrected', label: '3. PCA + Galerkin + 補正', cells: [STANDARD, 'PCA', '元の式の射影 + 補正'] },
    { model: 'corrected', label: '4. KAM + 補正', cells: [STANDARD, 'KAM', 'KAM + 補正'] },
    { model: 'network', label: '5. KAM + NN', cells: [`5 区画とも ${FOUR} を 1 本に`, 'KAM（戻し方も学ぶ）', 'KAM × NN'] },
  ];
  const GROUPS: Group[] = [
    {
      label: 'スライドの電流',
      columns: [
        { input: 'kistler', label: '揺らぐ' },
        { input: 'quasi', label: '準周期' },
      ],
    },
    {
      label: '一定の電流',
      note: '時刻のずれが積もり、低く出る',
      columns: [
        { input: 'steady', point: 0, label: '0.1 nA' },
        { input: 'steady', point: 1, label: '0.3 nA' },
        { input: 'steady', point: 2, label: '0.5 nA' },
        { input: 'dendrite', label: '樹状突起' },
      ],
    },
  ];

  /** 種ごとの Γ の図に並べる電流。 */
  const INPUTS = GROUPS[0]!.columns;
  const SEEDS = ['', '-s1', '-s2'];

  const opened = experiment();
  let reply = $state.raw<CompareReply | string>();
  $effect(() => {
    const request = { experiment: opened.view.id, comp: 'soma' };
    void opened.version;
    return later(
      () => ask('compare', request),
      value => (reply = value),
    );
  });

  /** 種ごとの Γ。発散した点は Γ を持たないので、0 の所に × で描く。 */
  function seedChart({ width }: Size, r: CompareReply): Element {
    const points = [];
    for (const row of ROWS)
      for (const { input, label } of INPUTS)
        for (const seed of SEEDS) {
          const cell = r.series.find(s => s.input === input)?.cells[row.model + seed]?.[0];
          if (cell) points.push({ model: row.label, input: label, gamma: cell.gamma ?? 0, diverged: cell.diverged });
        }
    return Plot.plot({
      ...PLOT_BASE,
      width,
      height: 220,
      marginLeft: 170,
      marginTop: 30,
      fx: { domain: INPUTS.map(c => c.label), label: null, padding: 0.08 },
      x: { ...axis('Γ'), domain: [Math.min(0, ...points.map(p => p.gamma)), 1], grid: true },
      y: { domain: ROWS.map(row => row.label), label: null },
      marks: [
        Plot.dot(points, { filter: p => !p.diverged, fx: 'input', x: 'gamma', y: 'model', r: 5, fill: SERIES[1], fillOpacity: 0.6 }),
        Plot.dot(points, { filter: p => p.diverged, fx: 'input', x: 'gamma', y: 'model', r: 5, symbol: 'times', stroke: SERIES[1] }),
      ],
    });
  }
</script>

<Page question="代理モデルの形を世代ごとに変えてきて、同じ条件で比べると元の発火に近づいたか">
  <Compare fields={['まとめるゲート', 'まとめ方', 'まとめた変数の式']} rows={ROWS} groups={GROUPS} states />

  <h3>学習の種による幅</h3>
  {#if typeof reply === 'string'}
    <p class="note">読めなかった：{reply}</p>
  {:else if reply}
    {@const r = reply}
    <div {@attach plot(size => seedChart(size, r))}></div>
  {:else}
    <p class="note">読み込み中</p>
  {/if}
  <p class="caption">乱数の種を 3 つ変えて学び直した Γ。× は発散。PCA + SINDy は乱数を使わないので 1 点。</p>

  <h3>世代ごとの変更と理由</h3>
  <table>
    <thead><tr><th>世代</th><th>前の世代の問題</th><th>変えたこと</th></tr></thead>
    <tbody>
      <tr><td>1</td><td></td><td>ゲート 6 本を AE で 5 本にまとめ、その式を SINDy で当てる（NEURO2026 の形）</td></tr>
      <tr><td>2</td><td>soma で 1 本減るだけで、A を持たない樹状突起では逆に 1 本増える。AE は GPU のカーネルに載せにくい</td><td>似た動きのゲートだけを 1 本に束ね、復号が足し算と掛け算だけの PCA にする</td></tr>
      <tr><td>3</td><td>SINDy は各時刻の速さに合わせるので、走らせたときのずれを直せない</td><td>元の式の射影を土台にし、足りない分を、走らせた膜電位に合わせて学ぶ</td></tr>
      <tr><td>4</td><td>PCA の座標では、補正で直せる余地が小さい</td><td>土台を KAM に替え、補正に {@html tex`(\psi - V)`} を掛けて静止状態を保つ</td></tr>
      <tr><td>5</td><td>補正は速さに項を足すだけで、ゲートへの戻し方は直せない</td><td>速さの倍率と戻し方を、小さなネットワークで学ぶ</td></tr>
    </tbody>
  </table>
  <p>細胞、置き換える 5 区画、学習電流はどの世代も同じ。学習の手順は方式ごとの既定値で、決め方は実験 tuning にある。</p>
</Page>
