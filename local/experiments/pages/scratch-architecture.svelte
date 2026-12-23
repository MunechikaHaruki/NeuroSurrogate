<!-- 実験 scratch-architecture のページ。圧縮（z ↔ ゲート）と右辺（z の動かし方）の形ごとの Γ、細胞の形ごとの波形と張り付き、部品の説明、i-f カーブ。まとめるのはどの形も h・n・c。 -->
<script lang="ts">
  import type { InputsReply } from '../../../shared/api/inputs.ts';
  import { ask } from '../../lib/app/api.ts';
  import { lineChart, responseChart } from '../../lib/draw/charts.ts';
  import { rateCurves } from '../../lib/draw/rate.ts';
  import { plot } from '../../lib/draw/plot.ts';
  import { SERIES } from '../../lib/draw/palette.ts';
  import { tex } from '../../lib/draw/tex.ts';
  import Compare, { type Group, type Row } from './blocks/compare.svelte';
  import Page from './blocks/page.svelte';

  const EXPERIMENT = 'scratch-architecture';
  const KISTLER = 'kistler(mean=0,sigma=20)';
  /** 多区画は同じ揺らぎの平均を 15 μA/cm² にずらす（元のモデルが soma だけの形と同じくらい発火する強さ）。 */
  const KISTLER_15 = 'kistler(mean=15,sigma=20)';
  /** 圧縮（z ↔ ゲート）と右辺（z の動かし方）の式。表の欄と、下の部品の説明が使う。 */
  const LINE = tex`x_i = \mu_i + w_i z`;
  const CURVE = tex`x_i = \bar x_i(\psi)`;
  const GALERKIN = tex`\sum_i w_i\, \dot x_i`;
  const CURRENT = tex`\tfrac{\sum_i D_i\, \dot x_i}{\sum_i D_i\, w_i}`;
  const KAM = tex`\tfrac{\sum_i D_i\, \dot x_i}{\sum_i D_i\, \bar x_i'(\psi)}`;
  const TERMS = tex`\sum_k \xi_k\, \theta_k`;
  const ANCHORED = tex`(\psi - V)\sum_k \xi_k\, \theta_k`;
  /** 形 1 つを、学習に使った細胞（19 区画と 7 区画）の 2 行にする。 */
  const pair = (label: string, form: string, right: string, model: (net: 19 | 7) => string): Row[] => [
    { model: model(19), label, cells: [form, right, '19 区画'] },
    { model: model(7), label: `${label}（7 区画）`, cells: [form, right, '7 区画'] },
  ];
  const ROWS: Row[] = [
    { model: 'kam(grouping=h+n+c)', label: 'KAM', cells: [CURVE, KAM, '学習しない'] },
    ...pair('KAM + (ψ − V)・補正', CURVE, `${KAM} + ${ANCHORED}`, n => `kam-closure(anchor=true,net=traub${n}NaDR,teacher=train9k,grouping=h+n+c)`),
    ...pair('KAM + 補正', CURVE, `${KAM} + ${TERMS}`, n => `kam-closure(anchor=false,net=traub${n}NaDR,teacher=train9k,grouping=h+n+c)`),
    ...pair('PCA + KAM 流の平均', LINE, CURRENT, n => `galerkin(projection=current,net=traub${n}soma)`),
    ...pair('PCA + Galerkin', LINE, GALERKIN, n => `galerkin(projection=pca,net=traub${n}soma)`),
    ...pair('PCA + Galerkin + 補正', LINE, `${GALERKIN} + ${TERMS}`, n => `closure(compressor=pca,anchor=false,learn=false,net=traub${n}NaDR)`),
    ...pair('PCA（学ぶ）+ Galerkin + 補正', LINE, `${GALERKIN} + ${TERMS}`, n => `closure(compressor=pca,anchor=false,learn=true,net=traub${n}NaDR)`),
    ...pair('PCA + SINDy', LINE, TERMS, n => `pca-sindy(net=traub${n}soma,teacher=train9k,grouping=h+n+c)`),
  ];
  const GROUPS: Group[] = [
    {
      label: '電流の平均 0',
      note: '多区画は電流が逃げ、ほとんど発火しない',
      columns: [
        { input: `traub1-${KISTLER}`, label: 'soma' },
        { input: `traub3-${KISTLER}`, label: '3 区画' },
        { input: `traub7NaDR-${KISTLER}`, label: '7 区画' },
        { input: `traub19NaDR-${KISTLER}`, label: '19 区画' },
      ],
    },
    {
      label: '電流の平均 15 μA/cm²',
      note: 'soma と同じ程度に発火',
      columns: [
        { input: `traub7NaDR-${KISTLER_15}`, label: '7 区画' },
        { input: `traub19NaDR-${KISTLER_15}`, label: '19 区画' },
      ],
    },
  ];
  const LABELS: Record<string, string> = Object.fromEntries(ROWS.map(r => [r.model, r.label]));
  const MODELS = ROWS.map(r => r.model);
  /** 出すモデル（チェックで切り替える）。 */
  let shown = $state<string[]>(['kam(grouping=h+n+c)', 'kam-closure(anchor=true,net=traub19NaDR,teacher=train9k,grouping=h+n+c)', 'galerkin(projection=pca,net=traub19soma)']);
  /** 線の色。出している順に割り当てる（同時に見る線どうしが必ず違う色になる）。 */
  const colorOf = (model: string | null) => (model === null ? SERIES[0] : SERIES[(shown.indexOf(model) % (SERIES.length - 1)) + 1]);
  const SHAPES = [
    { input: `traub1-${KISTLER}`, title: 'soma だけ' },
    { input: `traub7NaDR-${KISTLER_15}`, title: 'soma を挟む 7 区画（平均 15）' },
    { input: `traub19NaDR-${KISTLER_15}`, title: '19 区画全部（平均 15）' },
  ];
  /** 張り付き（発火のあと 0〜−30 mV に留まる所）が起きる最初の 160 ms と、その先まで含む 520 ms。 */
  const WINDOWS: { label: string; range: [number, number] }[] = [
    { label: '張り付きの所（0〜160 ms）', range: [0, 160] },
    { label: '0〜520 ms', range: [0, 520] },
  ];
  let windowIndex = $state(0);
  const WINDOW: [number, number] = [0, 520];

  /** i-f カーブ：soma の単一区画に定常電流を入れた掃引。並べるのは 3 本だけ。 */
  const STEADY = 'traub1-steady(duration=300,value=0+2.5+5+7.5+10)';
  const IF_MODELS = ['kam(grouping=h+n+c)', 'pca-sindy(net=traub19soma,teacher=train9k,grouping=h+n+c)', 'closure(compressor=pca,anchor=false,learn=false,net=traub7NaDR)'];
  let rate = $state.raw<InputsReply | string>();
  $effect(() => {
    ask('inputs', { experiment: EXPERIMENT, input: STEADY, models: IF_MODELS }).then(
      r => (rate = r),
      e => (rate = String(e)),
    );
  });

  function rateChart(width: number, r: InputsReply): Element {
    const curves = rateCurves(r);
    let top = 1;
    for (const c of curves) for (const p of c.points) top = Math.max(top, p.y);
    const traces = curves.flatMap(c => {
      const model = c.label === '元のモデル' ? null : c.label;
      const color = SERIES[model === null ? 0 : IF_MODELS.indexOf(model) + 1];
      const label = model === null ? c.label : LABELS[model]!;
      return [
        { ...c, label, color, dashed: model !== null },
        { ...c, label, color, dots: true },
      ];
    });
    const values = r.input.values;
    return lineChart({ width, height: 260 }, { traces, xDomain: [values[0], values[values.length - 1]], yDomain: [0, top * 1.1], xLabel: `注入電流 (${r.input.unit})`, yLabel: '発火率 (Hz)' });
  }

  let replies = $state.raw<InputsReply[] | string>();
  $effect(() => {
    Promise.all(SHAPES.map(s => ask('inputs', { experiment: EXPERIMENT, input: s.input, models: MODELS, window: WINDOW }))).then(
      r => (replies = r),
      e => (replies = String(e)),
    );
  });

  function chart(width: number, r: InputsReply, on: string[], range: [number, number]): Element {
    const traces = r.points[0].voltages
      .filter(v => v.model === null || on.includes(v.model))
      .map(v => ({
        label: v.model === null ? '元のモデル' : (LABELS[v.model] ?? v.model),
        points: v.points.filter(p => p.x >= range[0] && p.x <= range[1]),
        dashed: v.model !== null,
        color: colorOf(v.model),
      }));
    return responseChart({ width, height: 220 }, { traces, labels: traces.map(t => t.label), xDomain: range, xLabel: '時間 (ms)', yLabel: 'V (mV)' });
  }

  /** 選んだモデルの、張り付いた時間と発火の数。 */
  function rows(r: InputsReply, on: string[]) {
    return on.map(m => {
      const c = r.crossings[m]?.[0];
      return { model: m, stuck: c?.stuck ?? null, count: c?.count ?? null };
    });
  }
</script>

<Page question="まとめた 1 本 z をどんな式で動かすと、元の発火をいちばん保つか">
  <Compare fields={['ゲートへの戻し方', 'z（ψ）の速さ', '学習した細胞']} rows={ROWS} groups={GROUPS} />

  <h3>崩れ方</h3>
  <p>元の細胞は、発火のあとすぐ −60 mV あたりへ下がる。崩れる形は、下がらずに高い電位へ張り付くか、余分に発火する。</p>
  <div class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
    {#each ROWS as row (row.model)}
      <label class="inline-flex items-center gap-1.5"><input type="checkbox" value={row.model} bind:group={shown} />{#if shown.includes(row.model)}<span style:color={colorOf(row.model)}>━</span>{/if}{row.label}</label>
    {/each}
  </div>
  <div class="flex gap-4 text-sm">
    {#each WINDOWS as w, i (w.label)}
      <label class="inline-flex items-center gap-1.5"><input type="radio" name="window" value={i} bind:group={windowIndex} />{w.label}</label>
    {/each}
  </div>
  {#if typeof replies === 'string'}
    <p class="note">読めなかった：{replies}</p>
  {:else if replies}
    {@const list = replies}
    {@const on = MODELS.filter(m => shown.includes(m))}
    <div class="grid gap-6 md:grid-cols-2">
      {#each SHAPES as shape, i (shape.input)}
        <figure class="m-0 min-w-0">
          <figcaption class="text-sm"><strong>{shape.title}</strong></figcaption>
          <div {@attach plot(({ width }) => chart(width, list[i]!, on, WINDOWS[windowIndex]!.range))}></div>
          <table class="text-sm [&_td]:pr-5 [&_td]:text-left [&_th]:pr-5 [&_th]:text-left">
            <thead><tr><th>モデル</th><th>張り付き (ms)</th><th>発火の数</th></tr></thead>
            <tbody>
              {#each rows(list[i]!, on) as row (row.model)}
                <tr>
                  <td><span style:color={colorOf(row.model)}>━</span> {LABELS[row.model]}</td>
                  <td>{row.stuck === null ? '—' : `${row.stuck[1].toFixed(0)}（元 ${row.stuck[0].toFixed(0)}）`}</td>
                  <td>{row.count === null ? '—' : `${row.count[1]}（元 ${row.count[0]}）`}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </figure>
      {/each}
    </div>
  {:else}
    <p class="note">読み込み中</p>
  {/if}
  <p class="caption">黒の実線が元のモデル、破線が縮約。張り付きは、膜電位が −40 mV を越えたまま 5 ms より長く続いた時間の合計（2 s 全体。発火 1 回は 1〜2 ms なので数えない）。</p>

  <h3>部品</h3>
  <p>Na と DR を持つ区画のゲート {@html tex`h, n, c`} を 1 本の {@html tex`z`}（KAM では等価電位 {@html tex`\psi`}）で持つ。形は、{@html tex`z`} からゲートを戻す式と、{@html tex`z`} の速さの式の組で決まる。</p>
  <table>
    <thead><tr><th>戻し方</th><th>式</th><th>意味</th></tr></thead>
    <tbody>
      <tr><td>PCA</td><td>{@html LINE}</td><td>学習データのゲートに直線を当てる。{@html tex`w`} は線の向き。「学ぶ」と付くものは、{@html tex`w`} と {@html tex`\mu`} も補正の {@html tex`\xi`} と一緒に膜電位の軌道で学び直す</td></tr>
      <tr><td>KAM</td><td>{@html CURVE}</td><td>3 つのゲートが、同じ等価電位での定常値にいるとみなす（曲線）。学習しない</td></tr>
    </tbody>
  </table>
  <table>
    <thead><tr><th>速さ</th><th>式</th><th>意味</th></tr></thead>
    <tbody>
      <tr><td>Galerkin</td><td>{@html GALERKIN}</td><td>各ゲートが元の式で動きたい速さ {@html tex`\dot x_i`} を、PCA の向きで平均する</td></tr>
      <tr><td>KAM 流の平均</td><td>{@html CURRENT}</td><td>膜電位への効き {@html tex`D_i = \partial \dot V / \partial x_i`} が強いゲートを重く見る平均を、PCA の直線の上で取る</td></tr>
      <tr><td>KAM</td><td>{@html KAM}</td><td>同じ平均を、KAM の曲線の上で取る</td></tr>
      <tr><td>SINDy</td><td>{@html TERMS}</td><td>係数 {@html tex`\xi`} を、学習データの各点の {@html tex`\dot z`} に最小二乗で合わせる</td></tr>
      <tr><td>+ 補正</td><td>{@html tex`+\ `}{@html TERMS}</td><td>SINDy と同じ項を足す。{@html tex`\xi`} は 0 から始め、置き換えた細胞を短い窓ごとに走らせた膜電位が、元に重なるように決める</td></tr>
      <tr><td>+ (ψ − V)・補正</td><td>{@html tex`+\ `}{@html ANCHORED}</td><td>落ち着いた状態（{@html tex`\psi = V`}）では 0 になり、発火の途中の遅れだけを直す</td></tr>
    </tbody>
  </table>
  <p>項 {@html tex`\theta_k(z, V)`} は、ゲートのレート {@html tex`\alpha_x(V),\ \beta_x(V)`} と、それに {@html tex`z`} を掛けたもの（{@html tex`x = h, n, c`}）。学習に使った細胞の「7 区画」は、soma を中心に切り出した細胞に同じ学習電流を入れたもの。</p>

  <h3>i-f カーブ</h3>
  {#if typeof rate === 'string'}
    <p class="note">読めなかった：{rate}</p>
  {:else if rate}
    {@const r = rate}
    <div class="max-w-xl" {@attach plot(({ width }) => rateChart(width, r))}></div>
  {:else}
    <p class="note">読み込み中</p>
  {/if}
  <p class="caption">soma だけの細胞へ一定の電流を 300 ms 入れたときの、平均の発火率。</p>
</Page>
