<!-- KAM（Kepler, Abbott & Marder 1992。https://doi.org/10.1007/BF00197717）の学習器 1 本の中身。共通の層（../model.svelte）が学習器のカードの下に置く。
  KAM は学習しないので、学習データも学習した式も無い。置くのは縮約の式（remote/neurosurrogate/physics/kam.py のとおり）と、群の式(10)の左辺（静止状態で読む）。
  右辺が KAM + 補正（closure）なら、補正の係数と、補正を (V, ψ) の平面で読んだもの、補正の学習の損失の推移も置く。
  KAM + ネットワーク（network）なら、式と学習の損失の推移を置く。
  群のゲートが発火の間に等価電位でそろうか（原典の図 2）は、入力によるので入力のページの 1 組（../inputs/kam.svelte）が描く。 -->
<script lang="ts" module>
  import * as Plot from '@observablehq/plot';
  import type { CorrectionField } from '../../../../shared/api/model.ts';
  import { flatRows, gridEdges, symmetricLimit } from '../../../lib/draw/learned.ts';
  import { axis, PLOT_BASE, type Size } from '../../../lib/draw/plot.ts';
  import { PALETTE } from '../../../lib/draw/palette.ts';

  /** 補正の項だけの (V, ψ) 平面。地の色は補正が ψ の速さに足す量（青は ψ を上げる、赤は下げる。色の範囲は絶対値の 95% 分位で切る）、
   * 細い実線は ψ = V（(ψ − V) を掛けた補正はここで 0）。 */
  export function correctionChart({ width, height }: Size, c: CorrectionField): Element {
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
        Plot.line([{ x: low, y: low }, { x: high, y: high }], { x: 'x', y: 'y', stroke: PALETTE.ink, strokeWidth: 1, clip: true }),
      ],
    });
  }
</script>

<script lang="ts">
  import type { Learner } from '../../../../shared/api/model.ts';
  import Card from '../../../lib/draw/Card.svelte';
  import Coefficients from '../../../lib/draw/coefficients.svelte';
  import { plot } from '../../../lib/draw/plot.ts';
  import { lossChart } from './learned.svelte';
  import { math } from '../../../lib/draw/tex.ts';
  import { summaryValue } from '../../../lib/draw/text.ts';

  let { r }: { r: Learner } = $props();

  /** 等価電位と、ψ からゲートへの戻し方（原典 §2）。 */
  const EQUIVALENT = String.raw`v_i = \bar x_i^{-1}(x_i), \qquad x_i \approx \bar x_i(\psi)`;
  /** ψ の速さ。群のゲートの速さを、膜電位の式への効き D_i で重み付けして ψ の速さへ写す。 */
  const SPEED = String.raw`\dot\psi = \frac{\sum_i D_i\,\dot x_i}{\sum_j D_j\,\bar x_j'(\psi)}, \qquad D_i = \frac{\partial \dot V}{\partial x_i}`;
  /** 式(6)の重み。式(10)の中に出てくる。 */
  const WEIGHT = String.raw`\alpha_i = \frac{D_i\,\bar x_i'(V)}{\sum_j D_j\,\bar x_j'(V)} \tag{6}`;
  /** 式(10)の左辺。k_j = α_j(V) + β_j(V) はゲートの緩和の速さ。 */
  const CRITERION = String.raw`\max_i \frac{\left|\sum_j \alpha_j k_j - k_i\right|}{\sum_j k_j} \tag{10}`;

  const own = $derived(r.compressor.kind === 'kam' ? r.compressor : null);
  /** KAM + 補正の補正（右辺が closure のときだけ）。 */
  const closure = $derived(r.rhs.kind === 'closure' ? r.rhs : null);
  /** KAM + ネットワークのネットワーク（右辺が network のときだけ）。 */
  const network = $derived(r.rhs.kind === 'network' ? r.rhs : null);
  /** ネットワークの式。ψ の速さに倍率を掛け、ゲートを戻す電位と V の差にもゲートごとに倍率を掛ける。 */
  const NETWORK_SPEED = String.raw`\dot\psi = (\text{KAM の右辺})\cdot e^{N_0(\psi, V)}`;
  const NETWORK_GATES = String.raw`x_i = \bar x_i\bigl(V + (\psi - V)\,e^{N_i(\psi, V)}\bigr)`;
  /** 補正の式。KAM の右辺に (ψ − V) を掛けた項の和を足す。 */
  const CORRECTION = String.raw`\dot\psi = (\text{KAM の右辺}) + (\psi - V)\sum_k \xi_k\,\theta_k(\psi, V)`;
</script>

{#if own}
  <Card kicker="KAM" title="等価電位で 1 本にまとめる" subtitle={`群のゲート ${r.gates.map(g => g.toLowerCase()).join('・')} → ψ（mV）`}>
    <div class="overflow-x-auto">{@html math(EQUIVALENT, true)}</div>
    <div class="overflow-x-auto">{@html math(SPEED, true)}</div>
    <p>式(10) の左辺 <span class="font-mono">{summaryValue(own.criterion)}</span>（静止状態で読んだ値。0 なら群のゲートの速さがそろう）</p>
    {#snippet info()}
      <p>x̄_i はゲートの定常値の曲線。v_i は、ゲートの今の値 x_i が定常値になる膜電位（等価電位）。KAM は群のゲートの等価電位を 1 本の ψ にまとめ、ゲートは ψ での定常値 x̄_i(ψ) に戻す。</p>
      <div class="overflow-x-auto">{@html math(WEIGHT, true)}</div>
      <div class="overflow-x-auto">{@html math(CRITERION, true)}</div>
      <p>式(10) は区画の型の静止状態で読み、α_j は式(6) の重み、k_j はゲートの緩和の速さ α_j(V) + β_j(V)。0 に近いほど群のゲートの速さがそろい、1 本にまとめてよい。ψ の速さ（上の式）は時刻ごとにその状態で計算し直すので、重みは静止状態の値に留まらない。等価電位がこの入力でそろうかは、入力のページの 1 組で見る。</p>
    {/snippet}
  </Card>
{/if}

{#if closure}
  <Card kicker="補正" title="KAM に足す補正の係数" subtitle={`項 ${closure.size} 個。窓ごとの膜電位の損失：補正なし ${summaryValue(closure.losses.before)} → 補正後 ${summaryValue(closure.losses.after)}`}>
    <div class="overflow-x-auto">{@html math(CORRECTION, true)}</div>
    <Coefficients equations={closure.equations} gates={r.gates} />
    {#snippet info()}
      <p>θ_k は群のゲートのレート α(V)・β(V) と 1・ψ の積、と V・1・ψ。係数 ξ は 0 から始め、置き換えたネットを短い窓ごとに走らせた膜電位が元のモデルに重なるように、勾配法で決めた。</p>
    {/snippet}
  </Card>
  {#if r.correction}
    {@const c = r.correction}
    <Card kicker="補正" title="補正を (V, ψ) の平面で見る" subtitle="補正の項だけが、その膜電位と ψ のとき ψ の速さにどれだけ足すか。範囲は学習データの膜電位と ψ の幅">
      <div style:--plot-height="320" {@attach plot(size => correctionChart(size, c))}></div>
      {#snippet info()}
        <p>青は ψ を上げる向き、赤は下げる向き。細い実線は ψ = V で、(ψ − V) を掛けた補正はこの線の上で 0 になる（落ち着いた状態では KAM と同じ）。</p>
      {/snippet}
    </Card>
  {/if}
  {#if closure.history.length > 0}
    <Card kicker="補正" title="補正の学習の損失" subtitle="学習の前に決めた同じ窓で、何回かごとに測った膜電位の損失（元の膜電位の分散で割ったもの）">
      <div style:--plot-height="200" {@attach plot(size => lossChart(size, closure.history, closure.losses))}></div>
    </Card>
  {/if}
{/if}

{#if network}
  <Card kicker="ネットワーク" title="KAM の速さと戻し方を直す" subtitle={`重み ${network.weights} 個（A 電流を持つ区画と持たない区画の 2 組）。窓ごとの膜電位の損失：KAM のまま ${summaryValue(network.losses.before)} → 学習後 ${summaryValue(network.losses.after)}`}>
    <div class="overflow-x-auto">{@html math(NETWORK_SPEED, true)}</div>
    {#if network.regate}<div class="overflow-x-auto">{@html math(NETWORK_GATES, true)}</div>{/if}
    {#if network.history.length > 0}
      <div style:--plot-height="200" {@attach plot(size => lossChart(size, network.history, network.losses))}></div>
    {/if}
    {#snippet info()}
      <p>N は (ψ, V) を受ける tanh 2 段の小さなネットワーク（幅 {network.width}）。重みは、置き換えたネットを窓ごとに走らせた膜電位が元のモデルに重なるように、勾配法で決めた。初めは N = 0 で KAM と同じ。どの倍率も正なので、ψ は必ず V へ向かい、落ち着いた状態は KAM と同じ。損失の線は、窓を長くした所で値が飛ぶ。学習の前の損失は短い窓、学習後の損失は最後の長い窓で測ったもの。</p>
    {/snippet}
  </Card>
{/if}
