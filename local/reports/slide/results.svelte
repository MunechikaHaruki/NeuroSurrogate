<!--
  研究報告のスライド（../slide.svx）の、テスト電流 2 つ（Kistler の揺らぐ電流と準周期の電流）への応答の図。API（実験 results の KAM と KAM + 補正）から読む。
  図は小さい幅で描いて SVG ごと引き伸ばすので、文字もスライドの幅に合わせて大きくなる。
-->
<script lang="ts">
  import type { InputsReply } from '../../../shared/api/inputs.ts';
  import { ask } from '../../lib/app/api.ts';
  import { responseChart, stimulusChart } from '../../lib/draw/charts.ts';
  import { SERIES } from '../../lib/draw/palette.ts';
  import { fitted, type Size } from '../../lib/draw/plot.ts';
  import { math } from '../../lib/draw/tex.ts';

  /** モデルの名前 → スライドでの呼び名。 */
  const LABELS: Record<string, string> = { kam: 'KAM', corrected: 'KAM + 補正' };
  const ORIGINAL = '元のモデル';
  /** 描く範囲 [ms]。初見で追える長さに絞る（Γ は全区間の値）。 */
  const WINDOW: [number, number] = [80, 480];
  /** テスト電流と、図の上に添える式（研究コードの currents.py の定義どおり。準周期の式は原典に無く、図 8 に似せて組んだもの）。 */
  const TESTS = [
    { input: 'kistler', title: 'Kistler et al. 1997', formula: String.raw`I(t_k) \overset{\text{iid}}{\sim} \mathcal{N}(15, \sigma^2),\ \sigma = 20,\ t_k = 2k\ \mathrm{ms}` },
    { input: 'quasi', title: 'cf. Kepler et al. 1992 fig 8', formula: String.raw`I(t) = 15 + \tfrac{15}{1.5}\left[\sin\tfrac{2\pi t}{80} + \tfrac{1}{2}\sin\tfrac{2\sqrt{2}\,\pi t}{80}\right]` },
  ];

  let replies = $state.raw<InputsReply[] | string>();
  $effect(() => {
    Promise.all(TESTS.map(t => ask('inputs', { experiment: 'results', input: t.input, models: Object.keys(LABELS), window: WINDOW }))).then(
      r => (replies = r),
      e => (replies = String(e)),
    );
  });

  /** 注入電流（上段。横軸は下段の膜電位と揃える）。 */
  function currentChart(size: Size, r: InputsReply): Element {
    return stimulusChart(size, { traces: [{ label: '注入電流', points: r.points[0]!.current }], xDomain: WINDOW, yLabel: 'I (μA/cm²)', height: size.height });
  }

  /** 元のモデル（実線）と置き換えたモデル（破線）の膜電位。右上に凡例の箱を重ねるので、縦軸の上に線の幅の 55% の余白を足す。 */
  function voltageChart(size: Size, r: InputsReply, labels: string[]): Element {
    const traces = r.points[0]!.voltages.map(v => ({ label: v.model ?? ORIGINAL, points: v.points, dashed: v.model !== null }));
    const ys = traces.flatMap(t => t.points.map(p => p.y));
    const [low, high] = [Math.min(...ys), Math.max(...ys)];
    return responseChart(size, { traces, labels, xDomain: WINDOW, yDomain: [low, high + (high - low) * 0.55], xLabel: '時間 (ms)', yLabel: 'V (mV)' });
  }
</script>

{#if typeof replies === 'string'}
  <p>（図を読めない：{replies}）</p>
{:else if replies}
  <div style="display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 2cqw; font-size: 2.1cqw; text-align: center; align-items: start;">
    {#each TESTS as test, t (test.input)}
      {@const r = replies[t]!}
      {@const labels = [ORIGINAL, ...r.columns.map(c => c.model)]}
      <div>
        <div {@attach fitted(size => currentChart(size, r), 360, 60)}></div>
        <!-- 膜電位の図の右上に、線の凡例とモデルごとの Γ を箱で重ねる -->
        <div style="position: relative;">
          <div {@attach fitted(size => voltageChart(size, r, labels), 360, 200)}></div>
          <div style="position: absolute; top: 0.3cqw; right: 0.3cqw; padding: 0.2cqw 0.6cqw; border: 1px solid #bbb; background: white; font-size: 0.7em; text-align: left; line-height: 1.3;">
            {#each labels as label, i (label)}
              <div style="display: flex; align-items: center; gap: 0.5cqw; white-space: nowrap;">
                <svg width="28" height="10" viewBox="0 0 28 10"><line x1="0" y1="5" x2="28" y2="5" stroke={SERIES[i % SERIES.length]} stroke-width="3" stroke-dasharray={i > 0 ? '6 4' : undefined} /></svg
                >{LABELS[label] ?? label}{#if i > 0}（Γ = {r.crossings[label]?.[0]?.gamma?.value.toFixed(2) ?? '—'}）{/if}
              </div>
            {/each}
          </div>
        </div>
        <span style="font-size: 0.85em; white-space: nowrap;">{@html math(test.formula)}</span><br /><span style="font-size: 0.85em;">（{test.title}）</span>
      </div>
    {/each}
  </div>
{:else}
  <p>（図を読んでいる）</p>
{/if}
