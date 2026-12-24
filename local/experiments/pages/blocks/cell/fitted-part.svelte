<!-- まとめた組 1 つの、学習で決まったもの。./fitted.svelte が置く。まとめ方によらず、学習したものだけを出す：
  学習の損失の推移、右辺の係数（SINDy と補正）、補正が (V, ψ) の平面で足す量（KAM + 補正）、ゲートの定常値と時定数を保つか、(V, z) 平面の流れとゲート空間の軸（まとめ方も学習したものだけ）。
  形の式や、どのモデルでも同じ KAM の説明は、違いが問いになる実験のページ（../../）が書く。時定数の図は ../speeds.svelte と同じもの。 -->
<script lang="ts" module>
  import * as Plot from '@observablehq/plot';
  import type { CorrectionField, GateField, Learner, RhsField } from '../../../../../shared/api/model.ts';
  import { lineChart } from '../../../../lib/draw/charts.ts';
  import { axis, plot, PLOT_BASE, type Size } from '../../../../lib/draw/plot.ts';
  import { PALETTE, SERIES } from 'svx-kit/palette';
  import { gateColor, gateDomain, gridEdges, levelsOn, spaceOn, arcTicks, flatRows, symmetricLimit } from '../../../../lib/draw/learned.ts';
  import { gateTauChart } from '../speeds.svelte';
  import Card from 'svx-kit/Card.svelte';
  import Coefficients from '../../../../lib/draw/coefficients.svelte';
  import { gatesText, variableOf } from './names.ts';
  import Space3d from '../../../../lib/draw/space3d.svelte';

  /** 補正の学習の損失の推移。横は学習の回数（0 は学習の前）、縦は膜電位の損失。実線は学習の前に決めた同じ窓で何回かごとに測った損失、
   * 測った点に丸を打つ。破線は全部の窓での学習の前と後の損失。 */
  function lossChart(size: Size, history: [number, number][], losses: Partial<Record<'before' | 'after', number | null>> = {}): Element {
    const last = Math.max(1, history.at(-1)?.[0] ?? 1);
    const ends = [
      { label: '全部の窓（学習の前）', value: losses.before },
      { label: '全部の窓（学習の後）', value: losses.after },
    ].flatMap(e => (typeof e.value === 'number' ? [{ label: e.label, value: e.value }] : []));
    return lineChart(size, {
      traces: [
        { label: '決まった窓', points: history.map(([x, y]) => ({ x, y })), color: SERIES[0] },
        { label: '決まった窓', points: history.map(([x, y]) => ({ x, y })), color: SERIES[0], dots: true },
        ...ends.map((e, k) => ({
          label: `${e.label} ${e.value.toFixed(3)}`,
          points: [
            { x: 0, y: e.value },
            { x: last, y: e.value },
          ],
          color: SERIES[k + 1],
          dashed: true,
        })),
      ],
      xDomain: [0, last],
      // 縦軸は 0 から（丸が下端で切れないよう、上も少し空ける）
      yDomain: [0, 1.1 * Math.max(...history.map(([, y]) => y), ...ends.map(e => e.value), 1e-9)],
      xLabel: '学習の回数',
      yLabel: '窓の膜電位の損失',
    });
  }

  /** まとめたゲートの定常値の比べ。ゲートごとの色で、実線が元のゲートの x̄(V)、破線がまとめた変数 symbol の落ち着く先をゲートへ戻したもの。 */
  function gateSteadyChart(size: Size, gates: GateField[], order: string[], vDomain: [number, number], symbol: string): Element {
    return lineChart(size, {
      traces: gates.flatMap(g => {
        const color = gateColor(g.gate, order, SERIES);
        const name = g.gate.toLowerCase();
        return [
          { label: `${name}（元のゲート）`, points: g.steady[0].points, color },
          { label: `${name}（${symbol} から戻したもの）`, points: g.steady[1].points, color, dashed: true },
        ];
      }),
      xDomain: vDomain,
      yDomain: [0, 1],
      xLabel: '膜電位 V (mV)',
      yLabel: '定常値',
    });
  }

  /** 圧縮の軸を目盛りで等分する数。 */
  const TICKS = 8;

  /** 目盛りの z の見出し（有効 2 桁）。 */
  const tickLabel = (z: number) => String(Number(z.toPrecision(2)));

  /**
   * ゲートの空間を 2 本のゲートの平面に写した図（卒論の図 4.2 の形）。縦横は同じ範囲・同じ縮尺。青い細線は学習データの軌道、
   * 赤い太線は圧縮の軸（decoder の曲線）で、矢印は z が増える向き、点の数字はその位置の z。
   * levels があれば（AE）、目盛りと同じ z の encoder の等高線を細線で重ね、どの状態が軸のどの目盛りへ寄せられるかを見せる。
   */
  function gateSpaceChart({ width }: Size, view: ReturnType<typeof spaceOn>, levels: ReturnType<typeof levelsOn>, symbolOf: (latent: string) => string, xLabel: string, yLabel: string): Element {
    const xs = view.data.flatMap(d => d.points.map(p => p.x));
    const ys = view.data.flatMap(d => d.points.map(p => p.y));
    // どちらの軸もゲート（0〜1 の無次元）なので、縦横を同じ範囲・同じ縮尺にする
    const xDomain = gateDomain([...xs, ...ys]);
    const yDomain = xDomain;
    const tickOf = (points: { x: number; y: number; z: number }[]) => arcTicks(points, TICKS, xDomain[1] - xDomain[0], yDomain[1] - yDomain[0]);
    const axisPoints = view.axes.flatMap(a => a.points.map(p => ({ ...p, latent: a.latent })));
    const ticks = view.axes.flatMap(a => tickOf(a.points));
    const heads = view.axes.flatMap(a => {
      const end = a.points[a.points.length - 1];
      const from = a.points[Math.floor(a.points.length * 0.9)];
      return end && from ? [{ latent: a.latent, from, end }] : [];
    });
    const contours = [];
    if (levels) {
      const [x1, x2] = gridEdges(levels.xs);
      const [y1, y2] = gridEdges(levels.ys);
      for (const entry of levels.latents) {
        const thresholds = tickOf(view.axes.find(a => a.latent === entry.latent)?.points ?? []).map(t => t.z);
        contours.push(Plot.contour(entry.values, { x1, x2, y1, y2, width: levels.xs.length, height: levels.ys.length, thresholds, stroke: PALETTE.rust, strokeOpacity: 0.45, strokeWidth: 1, strokeDasharray: '4 3', fill: 'none', clip: true }));
      }
    }
    const side = Math.min(Math.max(280, width), 480);
    const left = 50;
    const top = 20;
    const square = side - left - PLOT_BASE.marginRight;
    return Plot.plot({
      ...PLOT_BASE,
      width: side,
      height: square + top + PLOT_BASE.marginBottom,
      marginLeft: left,
      marginTop: top,
      ariaLabel: `${xLabel}と${yLabel}のゲート空間`,
      x: { domain: xDomain, ...axis(xLabel) },
      y: { domain: yDomain, label: yLabel, labelArrow: 'none' },
      marks: [...contours, ...view.data.map(d => Plot.line(d.points, { x: 'x', y: 'y', stroke: PALETTE.blue, strokeWidth: 1, strokeOpacity: 0.7, clip: true })), Plot.line(axisPoints, { x: 'x', y: 'y', z: 'latent', stroke: PALETTE.rust, strokeWidth: 3, clip: true }), Plot.arrow(heads, { x1: h => h.from.x, y1: h => h.from.y, x2: h => h.end.x, y2: h => h.end.y, stroke: PALETTE.rust, strokeWidth: 3, headLength: 12, clip: true }), Plot.text(heads, { x: h => h.end.x, y: h => h.end.y, text: h => symbolOf(h.latent), fill: PALETTE.rust, stroke: PALETTE.paper, strokeWidth: 3, paintOrder: 'stroke', dx: -10, dy: -12, textAnchor: 'end', fontSize: 12, fontWeight: 600 }), Plot.dot(ticks, { x: 'x', y: 'y', r: 3, fill: PALETTE.rust, clip: true }), Plot.text(ticks, { x: 'x', y: 'y', text: t => tickLabel(t.z), fill: PALETTE.rust, stroke: PALETTE.paper, strokeWidth: 3, paintOrder: 'stroke', dx: 6, dy: 10, textAnchor: 'start', fontSize: 11, clip: true })],
    });
  }

  /**
   * (V, z) 平面の流れ。地の色は学習した式の dz/dt（赤は z が下がる、青は上がる。色の範囲は絶対値の 95% 分位で切る）、
   * 黒い破線はその図の色が 0 になる線（左は学習した式の nullcline dz/dt = 0、右は元のモデルの nullcline）。
   */
  function fieldChart({ width, height }: Size, v: number[], entry: RhsField['latents'][number], symbol: string, source: 'learned' | 'original' = 'learned'): Element {
    const [x1, x2] = gridEdges(v);
    const [y1, y2] = gridEdges(entry.z);
    const learned = flatRows(entry.learned);
    const original = flatRows(entry.original);
    // 色の範囲は学習した式の値で決め、元のモデルの図も同じ範囲で塗る（左右の色を見比べられるように）
    const limit = symmetricLimit(learned, 0.95);
    const grid = { x1, x2, y1, y2, width: v.length, height: entry.z.length };
    const shown = source === 'learned' ? learned : original;
    const label = source === 'learned' ? `学習した式の d${symbol}/dt` : `元のゲートの式から作った d${symbol}/dt`;
    return Plot.plot({
      ...PLOT_BASE,
      width: Math.max(280, width),
      height,
      ariaLabel: `膜電位と ${symbol} の平面の${label}`,
      // 等高線は 0 の領域を閉じた多角形で描くので、格子の外枠に沿った辺も引く。表示を 1 マス内側に絞り、その辺を枠の外へ出す
      x: { domain: [v[1], v[v.length - 2]], ...axis('膜電位 V (mV)') },
      y: { domain: [entry.z[1], entry.z[entry.z.length - 2]], label: symbol, labelArrow: 'none' },
      color: { type: 'linear', scheme: 'rdbu', domain: [-limit, limit], clamp: true, legend: true, label },
      marks: [
        Plot.raster(shown, { ...grid, fill: Plot.identity, imageRendering: 'pixelated', clip: true }),
        // それぞれの図に、自分の色が 0 になる線だけを引く
        Plot.contour(shown, { ...grid, thresholds: [0], stroke: PALETTE.ink, strokeWidth: 2, strokeDasharray: '6 4', fill: 'none', clip: true }),
      ],
    });
  }

  /** 補正の項だけの (V, ψ) 平面。地の色は補正が ψ の速さに足す量（青は ψ を上げる、赤は下げる。色の範囲は絶対値の 95% 分位で切る）、
   * 細い実線は ψ = V（(ψ − V) を掛けた補正はここで 0）。 */
  function correctionChart({ width, height }: Size, c: CorrectionField): Element {
    const [x1, x2] = gridEdges(c.V);
    const [y1, y2] = gridEdges(c.z);
    const values = flatRows(c.values);
    const limit = symmetricLimit(values, 0.95);
    const low = Math.max(c.V[0]!, c.z[0]!);
    const high = Math.min(c.V.at(-1)!, c.z.at(-1)!);
    return Plot.plot({
      ...PLOT_BASE,
      width: Math.max(280, width),
      height,
      ariaLabel: '膜電位と ψ の平面の補正',
      x: { domain: [c.V[0]!, c.V.at(-1)!], ...axis('膜電位 V (mV)') },
      y: { domain: [c.z[0]!, c.z.at(-1)!], label: 'ψ (mV)', labelArrow: 'none' },
      color: { type: 'linear', scheme: 'rdbu', domain: [-limit, limit], clamp: true, legend: true, label: '補正が ψ の速さに足す量 (mV/ms)' },
      marks: [
        Plot.raster(values, { x1, x2, y1, y2, width: c.V.length, height: c.z.length, fill: Plot.identity, imageRendering: 'pixelated', clip: true }),
        Plot.line(
          [
            { x: low, y: low },
            { x: high, y: high },
          ],
          { x: 'x', y: 'y', stroke: PALETTE.ink, strokeWidth: 1, clip: true },
        ),
      ],
    });
  }
</script>

<script lang="ts">
  let { r }: { r: Learner } = $props();

  const compressor = $derived(r.compressor);
  const rhs = $derived(r.rhs);
  const gates = $derived(r.gates);
  /** まとめ方も学習したか（KAM のまとめ方は学習しない）。 */
  const compressed = $derived(compressor.kind !== 'kam');
  /** 描いた学習データの軌道の区画と範囲。 */
  const scope = $derived(r.trail ? `${r.trail.shown.join('、')}、${Math.round(r.trail.window[0])}–${Math.round(r.trail.window[1])} ms の学習データ` : '');
  /** まとめた変数の記号（KAM なら ψ、ほかは z）。 */
  const s = $derived(compressed ? 'z' : 'ψ');
  const symbolOf = $derived((latent: string) => variableOf(latent, r.latents, !compressed).symbol);
  /** 係数の式の変数（API は z_{1}, …）を、画面の記号にする。 */
  const symbolTex = $derived((tex: string) => (r.latents.length > 1 ? tex : tex.replace('z_{1}', compressed ? 'z' : String.raw`\psi`)));
  const equations = $derived('equations' in rhs ? rhs.equations.map(e => ({ target: symbolTex(e.target), groups: e.groups.map(g => ({ ...g, terms: g.terms.map(t => ({ ...t, monomial: symbolTex(t.monomial) })) })) })) : []);
  const history = $derived('history' in rhs ? rhs.history : []);

  /** ゲートの空間の図の横軸と縦軸にするゲートの位置（群のゲートの順）。ゲートが 4 本以上なら選ぶ。 */
  let axisX = $state(0);
  let axisY = $state(1);
</script>

{#if history.length > 0 && 'losses' in rhs}
  <Card kicker="学習" title="膜電位の損失" subtitle="学習の前に決めた同じ窓で、何回かごとに測った二乗誤差（元の膜電位の分散で割ったもの）">
    <div style:--plot-height="200" {@attach plot(size => lossChart(size, history, rhs.losses))}></div>
  </Card>
{/if}
{#if rhs.kind === 'sindy' || rhs.kind === 'closure'}
  <Card kicker="学習" title={rhs.kind === 'closure' ? '補正の係数' : '学習した係数'} subtitle={`0 でない係数 ${rhs.nnz} / ${rhs.size}`}>
    <Coefficients {equations} gates={r.gates} />
    {#snippet info()}
      <p>縦はレートのゲート、横はレートの種類（α(V)・β(V)）と、それに掛けるもの（1・{s}）。レートを含まない項は下の 1 行。色は係数の符号と大きさで、白（数字なし）は 0 の項。</p>
    {/snippet}
  </Card>
{/if}
{#if r.correction}
  {@const c = r.correction}
  <Card kicker="学習" title="補正が足す量" subtitle="膜電位と ψ がその値のとき、補正が ψ の速さに足す量。範囲は学習データの膜電位と ψ の幅">
    <div style:--plot-height="320" {@attach plot(size => correctionChart(size, c))}></div>
    {#snippet info()}
      <p>青は ψ を上げる向き、赤は下げる向き。細い実線は ψ = V で、(ψ − V) を掛けた補正はこの線の上で 0 になる。</p>
    {/snippet}
  </Card>
{/if}
{#if r.field?.gates}
  {@const fg = r.field.gates}
  {@const vDomain = [r.field.V[0], r.field.V[r.field.V.length - 1]] as [number, number]}
  <Card kicker="学習" title="まとめたゲートの定常値と時定数" subtitle={`${gatesText(gates)}。膜電位を V に固定したときに落ち着く先と、戻る速さ`}>
    <div class="not-prose grid gap-4 md:grid-cols-2">
      <figure>
        <figcaption>定常値 <small>実線：元のゲート x̄(V)、破線：{s} の落ち着く先をゲートに戻したもの</small></figcaption>
        <div {@attach plot(size => gateSteadyChart(size, fg, r.gateOrder, vDomain, s))}></div>
      </figure>
      <figure>
        <figcaption>時定数 <small>対数軸。実線：元のゲート τ(V)、黒の破線：まとめた {s} が戻る時定数</small></figcaption>
        <div {@attach plot(size => gateTauChart(size, fg, r.gateOrder, vDomain))}></div>
      </figure>
    </div>
    {#snippet info()}
      <p>膜電位を V に固定すると、元のゲートはそれぞれ定常値 x̄(V) へ時定数 τ(V) で戻る（ẋ = (x̄(V) − x)/τ(V)）。まとめた {s} は、式 d{s}/dt = f({s}, V) が 0 になる所へ時定数 −1/(∂f/∂{s}) で戻り、その所をゲートに戻したものが破線の定常値になる。</p>
      <p>{s} は 1 本なので、戻したゲートはどれも同じ速さで動く。実線の時定数が離れているほど、1 本の速さでは全部を保てない。定常値の破線が実線と重なる V では、落ち着く先を保っている。線が途切れる V では、落ち着く先が計算した範囲の中に無い。</p>
    {/snippet}
  </Card>
{/if}
{#if compressed}
  {@const space = r.space}
  {@const t = r.trail}
  {@const iy = gates.length > 1 ? axisY : 0}
  {#if r.field}
    {@const field = r.field}
    <Card kicker="学習" title="(V, z) 平面の流れ" subtitle="左は学習した式の dz/dt、右は元のゲートの式から作った dz/dt。黒い破線はそれぞれの 0 の線（nullcline）">
      {#each field.latents as entry (entry.latent)}
        <figure>
          <figcaption>膜電位と {symbolOf(entry.latent)} <small>左右の色の範囲は同じ</small></figcaption>
          <div class="grid gap-4 md:grid-cols-2">
            <div style:--plot-height="320" {@attach plot(size => fieldChart(size, field.V, entry, symbolOf(entry.latent), 'learned'))}></div>
            <div style:--plot-height="320" {@attach plot(size => fieldChart(size, field.V, entry, symbolOf(entry.latent), 'original'))}></div>
          </div>
        </figure>
      {/each}
      {#snippet info()}
        <p>青い所では z が上がり、赤い所では下がる。黒い破線（dz/dt = 0）の上下で向きが変わるので、z はいつもこの線へ引かれる。この線の上の z をゲートに戻したものが、上の定常値の破線。</p>
        <p>右の図は、元のモデルが z をどう動かすはずかを同じ平面に塗ったもの。元のモデルには z が無いので、各点の z をゲートに戻し、元のゲートの式で出したゲートの速度をまとめ方に通して、z の速さとみなす。左右の黒い破線が同じ形なら、学習した式は元のモデルと同じ所へ z を引いている。</p>
        <p>軌道から遠い所は学習していないので、そこでの食い違いは置き換えたモデルが軌道の外へ出たときにだけ効く。</p>
      {/snippet}
    </Card>
  {/if}
  {#snippet axes()}
    <label class="control"
      >横軸 <select bind:value={axisX}>
        {#each gates as g, i (g)}<option value={i}>{g.toLowerCase()}</option>{/each}
      </select></label
    >
    <label class="control"
      >縦軸 <select bind:value={axisY}>
        {#each gates as g, i (g)}<option value={i}>{g.toLowerCase()}</option>{/each}
      </select></label
    >
  {/snippet}
  <Card kicker="学習" title="ゲート空間の中の z の軸" subtitle={scope} controls={gates.length > 3 ? axes : undefined}>
    <div class="not-prose">
      <figure>
        {#if gates.length === 3}
          <figcaption>ゲート空間（3 本） <small>{t ? '青：学習データの軌道、' : ''}赤：z の軸と目盛り。ドラッグで回し、ホイールで拡大</small></figcaption>
          <Space3d {space} labels={gates.map(g => g.toLowerCase())} />
        {:else if gates.length > 1}
          <figcaption>ゲート空間 <small>{t ? '青：学習データの軌道、' : ''}赤：z の軸（矢印は z が増える向き）{space.levels.length > 0 ? '、赤の破線：同じ目盛りへ寄せられる状態' : ''}</small></figcaption>
          <div {@attach plot(size => gateSpaceChart(size, spaceOn(space, axisX, iy), levelsOn(space, axisX, iy), symbolOf, gates[axisX].toLowerCase(), gates[iy].toLowerCase()))}></div>
        {:else}
          <p class="note">まとめるゲートが 1 本なので、ゲート空間の図は無い。</p>
        {/if}
      </figure>
    </div>
    {#snippet info()}
      <p>ゲート {gatesText(gates)} を座標にした空間で、赤い軸は z の値ごとに戻すゲートの組をつないだもの。発火のたびに状態が青い軌道を回り、まとめると、その状態が赤い軸の上の目盛り z に置き換わり、軸から離れた分を捨てる。{gates.length === 3 ? 'ゲートが 3 本なので、3 本とも座標にした立体で描く（AE の等高線は面になるので描かない）。' : gates.length > 3 ? 'ゲートが 4 本以上あるので、横軸と縦軸の 2 本を選んで写している。' : ''}どの軸も同じ縮尺。</p>
      {#if compressor.kind === 'pca'}<p>PCA の軸はまっすぐで、軌道が最も広がる向き（主成分）を向く。同じ z へ寄せられる状態は、軸に垂直な直線の上に並ぶ。</p>{/if}
      {#if compressor.kind === 'ae'}<p>AE の軸は曲がれる。赤の破線の上の状態はどれも、破線が軸と交わる目盛りの z へ寄せられる。破線が軸に垂直でない所では、軌道から軸へまっすぐ下ろした点とは違う目盛りに読まれる。</p>{/if}
      <p>z の目盛りや向きはまとめ方ごとに任意なので、手法の間で z の値どうしを比べない。</p>
    {/snippet}
  </Card>
{/if}
