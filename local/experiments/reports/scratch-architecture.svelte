<!-- 実験 scratch-architecture のレポート（実験のページが共通の図の上に置く）。部品の表と読み方に、スライドの「細胞の形を変えた場合」（reports/slide/results.svelte の net）と同じ 4 つの形と電流の線を、閉包を足して並べる。値は実験 scratch-architecture（limits-by-net と同じ形と電流）。h+n+c。 -->
<script lang="ts">
  import type { InputsReply } from '../../../shared/api/inputs.ts';
  import { ask } from '../../lib/app/api.ts';
  import { lineChart, responseChart } from '../../lib/draw/charts.ts';
  import { rateCurves } from '../../lib/draw/rate.ts';
  import { plot } from '../../lib/draw/plot.ts';
  import { SERIES } from '../../lib/draw/palette.ts';
  import { tex } from '../../lib/draw/tex.ts';

  const EXPERIMENT = 'scratch-architecture';
  const KISTLER = 'kistler.mean=0.sigma=20';
  /** 多区画は同じ揺らぎの平均を 15 μA/cm² にずらす（元のモデルが soma だけの形と同じくらい発火する強さ）。 */
  const KISTLER_15 = 'kistler.mean=15.sigma=20';
  const NA_DR = 'c05+c07+soma+c09+c11';
  /** 並べるモデルを部品の名前で書く。a は圧縮（z ↔ ゲート）、b は右辺（z の動かし方）、data は学習に使った細胞。 */
  const ROWS: { model: string; a: string; b: string; data: string }[] = [
    { model: 'kam.h+n+c', a: 'KAM', b: 'KAM', data: '' },
    { model: 'sindy.compressor=pca-fit-traub19-train.duration=9000-soma.h+n+c', a: 'PCA', b: 'SINDy', data: '' },
    { model: 'sindy.compressor=pca-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c', a: 'PCA', b: 'SINDy', data: '7 区画' },
    { model: 'galerkin.projection=pca-fit-traub19-train.duration=9000-soma.h+n+c', a: 'PCA', b: 'Galerkin', data: '' },
    { model: 'galerkin.projection=pca-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c', a: 'PCA', b: 'Galerkin', data: '7 区画' },
    { model: 'galerkin.projection=current-fit-traub19-train.duration=9000-soma.h+n+c', a: 'PCA', b: 'KAM 流の平均', data: '' },
    { model: 'galerkin.projection=current-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c', a: 'PCA', b: 'KAM 流の平均', data: '7 区画' },
    { model: 'closure.compressor=pca.anchor=false.learn=false-fit-traub19-train.duration=9000-soma.h+n+c', a: 'PCA', b: 'Galerkin + SINDy 補正', data: '' },
    { model: 'closure.compressor=pca.anchor=false.learn=false-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c', a: 'PCA', b: 'Galerkin + SINDy 補正', data: '7 区画' },
    { model: 'closure.compressor=pca.anchor=false.learn=true-fit-traub19-train.duration=9000-soma.h+n+c', a: 'PCA（向きも学ぶ）', b: 'Galerkin + SINDy 補正', data: '' },
    { model: 'closure.compressor=pca.anchor=false.learn=true-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c', a: 'PCA（向きも学ぶ）', b: 'Galerkin + SINDy 補正', data: '7 区画' },
    { model: 'closure.compressor=kam.anchor=false.learn=false-fit-traub19-train.duration=9000-soma.h+n+c', a: 'KAM', b: 'KAM + SINDy 補正', data: '' },
    { model: 'closure.compressor=kam.anchor=false.learn=false-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c', a: 'KAM', b: 'KAM + SINDy 補正', data: '7 区画' },
    { model: 'closure.compressor=kam.anchor=true.learn=false-fit-traub19-train.duration=9000-soma.h+n+c', a: 'KAM', b: 'KAM + (ψ − V)・SINDy 補正', data: '' },
    { model: 'closure.compressor=kam.anchor=true.learn=false-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c', a: 'KAM', b: 'KAM + (ψ − V)・SINDy 補正', data: '7 区画' },
  ];
  const label = (r: (typeof ROWS)[number]) => (r.b.startsWith(r.a) ? r.b : `${r.a} + ${r.b}`) + (r.data ? `（${r.data}で学習）` : '');
  const LABELS: Record<string, string> = Object.fromEntries(ROWS.map(r => [r.model, label(r)]));
  const MODELS = Object.keys(LABELS);
  const COLOR: Record<string, string> = {
    ...Object.fromEntries([['', SERIES[0]], ...MODELS.map((m, i) => [m, SERIES[(i + 1) % SERIES.length]])]),
    // 今比べる線は見分けやすい色に固定する
    'kam.h+n+c': '#e07b00',
    'galerkin.projection=pca-fit-traub19-train.duration=9000-soma.h+n+c': '#2a9d8f',
    'galerkin.projection=current-fit-traub19-train.duration=9000-soma.h+n+c': '#7b2cbf',
    'closure.compressor=pca.anchor=false.learn=false-fit-traub19-train.duration=9000-soma.h+n+c': '#e9a3c9',
    'closure.compressor=pca.anchor=false.learn=false-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c': '#d62828',
    'closure.compressor=pca.anchor=false.learn=true-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c': '#1d4ed8',
    'closure.compressor=kam.anchor=false.learn=false-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c': '#2a9d8f',
    'closure.compressor=kam.anchor=true.learn=false-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c': '#7b2cbf',
  };
  /** 出すモデル（チェックで切り替える）。 */
  let shown = $state<string[]>([
    'kam.h+n+c',
    'closure.compressor=kam.anchor=false.learn=false-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c',
    'closure.compressor=pca.anchor=false.learn=false-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c',
    'closure.compressor=kam.anchor=true.learn=false-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c',
  ]);
  const SHAPES = [
    { input: `traub19.soma-${KISTLER}-in.soma-sub.soma`, title: 'soma だけ' },
    { input: `traub19.c07-${KISTLER}-in.c07-sub.c07`, title: '樹状突起 c07 だけ' },
    { input: `traub19.c05+c06+c07+soma+c09+c10+c11-${KISTLER_15}-in.soma-sub.${NA_DR}`, title: 'soma を挟む 7 区画（平均 15）' },
    { input: `traub19-${KISTLER_15}-in.soma-sub.${NA_DR}`, title: '19 区画全部（平均 15）' },
  ];
  /** 張り付き（発火のあと 0〜−30 mV に留まる所）が起きる最初の 160 ms と、スライドと同じ 520 ms。 */
  const WINDOWS: { label: string; range: [number, number] }[] = [
    { label: '張り付きの所（0〜160 ms）', range: [0, 160] },
    { label: 'スライドと同じ（0〜520 ms）', range: [0, 520] },
  ];
  let windowIndex = $state(0);
  const WINDOW: [number, number] = [0, 520];

  /** i-f カーブ：soma の単一区画に定常電流を入れた掃引。並べるのは 3 本だけ。 */
  const STEADY = 'traub19.soma-steady.duration=300.value=0+2.5+5+7.5+10-in.soma-sub.soma';
  const IF_MODELS = ['kam.h+n+c', 'sindy.compressor=pca-fit-traub19-train.duration=9000-soma.h+n+c', 'closure.compressor=pca.anchor=false.learn=false-fit-traub19.c05+c06+c07+soma+c09+c10+c11-train.duration=9000-soma.h+n+c'];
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
      const model = c.label === '元のモデル' ? '' : c.label;
      const color = COLOR[model];
      const label = model ? LABELS[model] : c.label;
      return [
        { ...c, label, color, dashed: model !== '' },
        { ...c, label, color, dots: true },
      ];
    });
    const values = r.input.values;
    return lineChart(
      { width, height: 260 },
      { traces, xDomain: [values[0], values[values.length - 1]], yDomain: [0, top * 1.1], xLabel: `注入電流 (${r.input.unit})`, yLabel: '発火率 (Hz)' },
    );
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
        color: COLOR[v.model ?? ''],
      }));
    return responseChart({ width, height: 220 }, { traces, labels: traces.map(t => t.label), xDomain: range, xLabel: '時間 (ms)', yLabel: 'V (mV)' });
  }

  /** 選んだモデルの、区画の指標の行（Γ、張り付いた時間、発火の数）。 */
  function rows(r: InputsReply, on: string[]) {
    return on.map(m => {
      const c = r.crossings[m]?.[0];
      return { model: m, gamma: c?.gamma?.value ?? null, stuck: c?.stuck ?? null, count: c?.count ?? null };
    });
  }
</script>

<div class="flex flex-col gap-4">
  <h2>細胞の形を変えた場合：z の動かし方を変えたモデル</h2>
  <p>
    スライドの「細胞の形を変えた場合」と同じ 4 つの形。電流は同じ揺らぎ（σ = 20）だが、7 区画と 19 区画は平均を 0 から 15 μA/cm² にずらした。平均 0 では樹状突起に電流が逃げ、元のモデルが 7 区画で 5 回、19 区画で 1 回しか発火しないため、元のモデルが soma だけの形（31 回）と同じくらい発火する強さにした（7 区画 32 回、19 区画 35 回）。減らすゲートは h・n・c の 3 つを z 1 本にまとめる。
  </p>
  <h3>モデルの作り</h3>
  <p>
    Na と DR を持つ区画を置き換え、その区画のゲート {@html tex`h, n, c`} を 1 本の {@html tex`z`} で持つ。膜電位 {@html tex`V`} とほかのゲートは元の式のまま解く。
    モデルは「圧縮」と「右辺」の 2 つの部品でできている。
  </p>
  <table class="text-sm [&_td]:pr-5 [&_td]:text-left [&_th]:pr-5 [&_th]:text-left">
    <thead><tr><th>部品</th><th>種類</th><th>式</th><th>中身</th></tr></thead>
    <tbody>
      <tr>
        <td rowspan="3">圧縮（{@html tex`z`} からゲートを作る）</td>
        <td>PCA</td><td>{@html tex`x_i = \mu_i + w_i z`}</td><td>学習データのゲートに直線を当てる。{@html tex`w`} は線の向き</td>
      </tr>
      <tr>
        <td>PCA（向きも学ぶ）</td><td>{@html tex`x_i = \mu_i + w_i z`}</td><td>PCA の向き {@html tex`w`} と中心 {@html tex`\mu`} から始め、補正の {@html tex`\xi`} と一緒に膜電位の軌道で学び直す。直線のまま</td>
      </tr>
      <tr>
        <td>KAM</td><td>{@html tex`x_i = \bar x_i(\psi)`}</td><td>3 つのゲートが同じ等価電位 {@html tex`\psi`} の落ち着き先にいるとみなす（曲線）。学習しない</td>
      </tr>
      <tr>
        <td rowspan="7">右辺（{@html tex`z`} をどう動かすか）</td>
        <td>Galerkin</td><td>{@html tex`\dot z = \sum_i w_i\, \dot x_i`}</td><td>各ゲートが元の式で動きたい速さを、PCA の向きで平均する。学習しない</td>
      </tr>
      <tr>
        <td>KAM 流の平均</td><td>{@html tex`\dot z = \dfrac{\sum_i D_i\, \dot x_i}{\sum_i D_i\, w_i}`}</td><td>KAM の平均の取り方（膜電位に強く効くゲートの速さを重く見る）を、PCA の直線の上の普通のゲートでやる。学習しない</td>
      </tr>
      <tr>
        <td>KAM</td><td>{@html tex`\dot \psi = \dfrac{\sum_i D_i\, \dot x_i}{\sum_i D_i\, \bar x_i'(\psi)}`}</td><td>同じ平均の仕方を、KAM の曲線の上でやる。学習しない</td>
      </tr>
      <tr>
        <td>SINDy</td><td>{@html tex`\dot z = \sum_k \xi_k\, \theta_k(z, V)`}</td><td>係数 {@html tex`\xi`} を、学習データの各点の {@html tex`dz/dt`} に最小二乗で合わせる</td>
      </tr>
      <tr>
        <td>Galerkin + SINDy 補正</td><td>{@html tex`\dot z = \sum_i w_i\, \dot x_i + \sum_k \xi_k\, \theta_k(z, V)`}</td><td>Galerkin に SINDy と同じ項の補正を足す。{@html tex`\xi`} は 0 から始め、置き換えた細胞を短い窓ごとに走らせた膜電位が元のモデルに重なるように勾配法で決める</td>
      </tr>
      <tr>
        <td>KAM + SINDy 補正</td><td>{@html tex`\dot \psi = \dfrac{\sum_i D_i\, \dot x_i}{\sum_i D_i\, \bar x_i'(\psi)} + \sum_k \xi_k\, \theta_k(\psi, V)`}</td><td>KAM に同じ補正を足す。{@html tex`\xi`} の決め方は Galerkin + SINDy 補正と同じ。{@html tex`\xi = 0`} なら KAM</td>
      </tr>
      <tr>
        <td>KAM + (ψ − V)・SINDy 補正</td><td>{@html tex`\dot \psi = (\text{KAM}) + (\psi - V) \sum_k \xi_k\, \theta_k(\psi, V)`}</td><td>補正に {@html tex`\psi - V`} を掛ける。落ち着いた状態（{@html tex`\psi = V`}）では補正が 0 で、落ち着き先は KAM と同じ。補正は発火の途中の遅れだけを直す</td>
      </tr>
    </tbody>
  </table>
  <ul class="text-sm">
    <li>{@html tex`\dot x_i`}：ゲート {@html tex`i`} が元の式で動きたい速さ（{@html tex`z`} から作ったゲートの値で計算する）</li>
    <li>{@html tex`D_i = \partial I_{\text{ion}} / \partial x_i`}：ゲート {@html tex`i`} が動くと、膜を流れる電流がどれだけ変わるか（膜電位への効き）</li>
    <li>{@html tex`\theta_k`}：SINDy の項。{@html tex`\alpha_x(V),\ \alpha_x(V) z,\ \beta_x(V),\ \beta_x(V) z`}（{@html tex`x = h, n, c`} のレート）</li>
    <li>学習に使った細胞：19 区画は、19 区画の細胞の soma に学習電流を入れたもの。7 区画は、soma を挟む 7 区画に切った細胞に同じ電流を入れたもの（補正は Na と DR の 5 区画を置き換えて合わせる）</li>
  </ul>
  <h3>結果</h3>
  <ul>
    <li>黒の実線が元のモデル。破線が縮約したモデル</li>
    <li>元のモデルは、最初の発火（20 ms 付近）のあと、すぐ −60 mV あたりへ下がる</li>
    <li>PCA + Galerkin（青緑）は下がらずに高い電位に留まり続ける。これが崩れ</li>
    <li>PCA + KAM 流の平均（紫）は、樹状突起 c07 では留まる時間が短くなる。7 区画では留まる代わりに −30 mV あたりで細かく発火し続ける</li>
    <li>KAM（橙）はすぐ下がり、黒に重なる</li>
    <li>張り付き：膜電位が −40 mV を越えたまま 5 ms より長く続いた時間の合計（2 秒全体）。発火 1 回は 1〜2 ms なので数えない。元のモデルの値も並べる</li>
  </ul>
  <div class="flex gap-4 text-sm">
    {#each WINDOWS as w, i (w.label)}
      <label class="inline-flex items-center gap-1.5"><input type="radio" name="window" value={i} bind:group={windowIndex} />{w.label}</label>
    {/each}
  </div>
  <table class="text-sm [&_td]:pr-5 [&_td]:text-left [&_th]:pr-5 [&_th]:text-left">
    <thead><tr><th>出す</th><th>線</th><th>圧縮</th><th>右辺</th><th>学習に使った細胞</th></tr></thead>
    <tbody>
      <tr>
        <td></td>
        <td><svg width="28" height="10" viewBox="0 0 28 10"><line x1="0" y1="5" x2="28" y2="5" stroke={COLOR['']} stroke-width="3" /></svg></td>
        <td colspan="2">元のモデル（縮約しない正解）</td><td></td>
      </tr>
      {#each ROWS as row (row.model)}
        <tr>
          <td><input type="checkbox" value={row.model} bind:group={shown} /></td>
          <td><svg width="28" height="10" viewBox="0 0 28 10"><line x1="0" y1="5" x2="28" y2="5" stroke={COLOR[row.model]} stroke-width="3" stroke-dasharray="6 4" /></svg></td>
          <td>{row.a}</td><td>{row.b}</td><td>{row.b === 'KAM' ? '学習しない' : row.data || '19 区画'}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  {#if typeof replies === 'string'}
    <p>（読めない：{replies}）</p>
  {:else if replies}
    {@const list = replies}
    <div class="grid gap-6 md:grid-cols-2">
      {#each SHAPES as shape, i (shape.input)}
        {@const on = MODELS.filter(m => shown.includes(m))}
        <div>
          <figure class="m-0">
            <div {@attach plot(({ width }) => chart(width, list[i]!, on, WINDOWS[windowIndex].range))}></div>
          <figcaption class="text-center text-sm">{shape.title}</figcaption>
          </figure>
          <table class="text-sm [&_td]:pr-5 [&_td]:text-left [&_th]:pr-5 [&_th]:text-left">
            <thead><tr><th>モデル</th><th>張り付き（ms）</th><th>Γ</th><th>発火の数</th></tr></thead>
            <tbody>
              {#each rows(list[i]!, on) as row (row.model)}
                <tr>
                  <td><span style:color={COLOR[row.model]}>━</span> {LABELS[row.model]}</td>
                  <td>{row.stuck === null ? '—' : `${row.stuck[1].toFixed(0)}（元 ${row.stuck[0].toFixed(0)}）`}</td>
                  <td>{row.gamma === null ? '—' : row.gamma.toFixed(2)}</td>
                  <td>{row.count === null ? '—' : `${row.count[1]}（元 ${row.count[0]}）`}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/each}
    </div>
  {:else}
    <p>（読んでいる）</p>
  {/if}
  <h3>i-f カーブ</h3>
  <p class="text-sm">soma の単一区画に定常電流を入れ、刺激の間の平均の発火率を読む（limits-by-current と同じ掃引）。黒が元のモデル。KAM、PCA + SINDy、PCA + Galerkin + SINDy 補正（7 区画で学習）の 3 本だけ。</p>
  {#if typeof rate === 'string'}
    <p>（読めない：{rate}）</p>
  {:else if rate}
    {@const r = rate}
    <div class="max-w-xl" {@attach plot(({ width }) => rateChart(width, r))}></div>
  {:else}
    <p>（読んでいる）</p>
  {/if}
</div>

