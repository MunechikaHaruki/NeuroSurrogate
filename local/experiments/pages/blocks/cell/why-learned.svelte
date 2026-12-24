<!-- ずれの理由：学習したモデル（PCA・AE と SINDy、KAM + 補正、KAM + NN など）。1 マスの中身（./cell.svelte）が置く。
  ずれをまとめ方と式に分けて見る：まとめた変数（KAM なら ψ、ほかは z）ごとに時間変化と膜電位との平面、その下に元の状態を学習した式に入れた傾き、
  畳みにまとめた変数から元のゲートに戻せるか（戻したゲートと誤差の表）。傾きとゲートは「何が小さいか」を見るもので、ずれの原因の判定ではない。 -->
<script lang="ts">
  import type { Line, Window } from '../../../../../shared/api/common.ts';
  import type { GateRebuild, LearnedPair } from '../../../../../shared/api/inputs.ts';
  import { lineChart, pathChart, type Trace } from '../../../../lib/draw/charts.ts';
  import { SERIES } from 'svx-kit/palette';
  import { gateColor } from '../../../../lib/draw/learned.ts';
  import { plot, type Size } from '../../../../lib/draw/plot.ts';
  import Card from 'svx-kit/Card.svelte';
  import { summaryValue } from '../../../../lib/draw/text.ts';
  import { gatesText, variableOf } from './names.ts';

  let {
    pair,
    scope,
    domain,
    comp,
    onTrain,
  }: {
    pair: LearnedPair;
    /** 見出しの、モデル・区画・時間の範囲。 */
    scope: string;
    /** 図の時間の範囲（./cell.svelte が持つ）。 */
    domain: Window;
    /** 比べる区画。 */
    comp: string;
    /** 今の入力がモデルの学習した入力か。 */
    onTrain: boolean;
  } = $props();

  /** まとめた変数の記号。 */
  const s = $derived(pair.kam ? 'ψ' : 'z');
  const names = $derived(Object.keys(pair.latents));

  /**
   * 元のゲート（実線）と、まとめた変数から戻したゲート（破線）を同じ時間軸に重ねる。色はゲートごとに、区画の型の状態の並び order でほかのページと揃える。
   * 2 本の縦の隙間がその時刻の再構成誤差。
   */
  function rebuiltChart(size: Size, rebuilt: GateRebuild[], order: string[], zoom: [number, number]): Element {
    const several = new Set(rebuilt.map(r => r.comp)).size > 1;
    const name = (r: GateRebuild) => (several ? `${r.gate.toLowerCase()}（${r.comp}）` : r.gate.toLowerCase());
    return lineChart(size, {
      traces: rebuilt.flatMap(r => {
        const color = gateColor(r.gate, order, SERIES);
        return [
          { label: name(r), points: r.original, color },
          { label: `${name(r)}（${s} から戻したもの）`, points: r.rebuilt, color, dashed: true },
        ];
      }),
      xDomain: zoom,
      xLabel: '時間 (ms)',
      yLabel: 'ゲート',
    });
  }

  /** 元のモデルは実線、置き換えたモデルは破線。 */
  const traces = (lines: Line[]): Trace[] => lines.map(l => ({ ...l, dashed: l.label !== '元のモデル' }));
  /** 誤差を振れ幅で割った %。 */
  const share = (e: { rmse: number | null; range: number } | undefined) => (!e || e.rmse === null || e.range === 0 ? '—' : `${((e.rmse / e.range) * 100).toFixed(1)} %`);
</script>

<Card kicker="理由" title="まとめた変数の動きと、学習した式" moreLabel="まとめた変数から戻したゲート" subtitle={`${scope}。${onTrain ? '学習データの上' : '学習に無い入力の上'}`}>
  {#if names.length === 0}
    <p class="note">{comp} では、このモデルはゲートをまとめていない。上の「区画」で {pair.replaced.join('・')} のどれかを選ぶ。</p>
  {:else}
    {@const slopes = pair.slopes}
    {#each names as name (name)}
      {@const { gates, symbol } = variableOf(name, names, pair.kam)}
      {@const unit = pair.kam ? 'mV' : ''}
      {@const lines = slopes?.lines[name]}
      {@const error = slopes?.error.find(e => e.latent === name)}
      <h4>{gates} をまとめた {symbol}</h4>
      <div class="not-prose grid items-start gap-4 lg:grid-cols-[2fr_1fr]">
        <figure>
          <figcaption>{symbol} の時間変化 <small>実線：元のモデルのゲートから読んだ {symbol}、破線：置き換えたモデルの {symbol}</small></figcaption>
          <div {@attach plot(size => lineChart(size, { traces: traces(pair.latents[name]), xDomain: domain, xLabel: '時間 (ms)', yLabel: unit ? `${symbol} (${unit})` : symbol }))}></div>
        </figure>
        <figure>
          <figcaption>(V, {symbol}) 平面 <small>全区間</small></figcaption>
          <div {@attach plot(size => pathChart(size, traces(pair.phases[name] ?? []), '膜電位 V (mV)', unit ? `${symbol} (${unit})` : symbol))}></div>
        </figure>
        {#if lines}
          {@const miss = error && error.scale > 0 ? `${((error.rmse / error.scale) * 100).toFixed(0)} %` : '—'}
          <figure>
            <figcaption>{symbol} の傾き <small>実線：元のモデル、破線：同じ時刻の元の状態を学習した式に入れた値。式の誤差 {miss}（全区間のずれ ÷ 実線の標準偏差）</small></figcaption>
            <div {@attach plot(size => lineChart(size, { traces: lines.map(l => ({ ...l, label: l.label === '正解' ? '元のモデルの傾き' : '学習した式の傾き', dashed: l.label !== '正解' })), xDomain: domain, xLabel: '時間 (ms)', yLabel: `d${symbol}/dt (${unit || '1'}/ms)` }))}></div>
          </figure>
        {/if}
      </div>
    {/each}
    {#if !slopes}
      <p class="note">膜電位の式まで学習した形なので、傾きは比べない。</p>
    {/if}
  {/if}
  {#snippet more()}
    <figure>
      <figcaption>
        まとめたゲート（{names
          .map(n => gatesText(n.slice(0, n.lastIndexOf('.'))))
          .filter((g, i, all) => all.indexOf(g) === i)
          .join(' と ')}）の時間変化 <small>実線：元のゲート、破線：{s} にまとめてから戻したゲート</small>
      </figcaption>
      <div style:--plot-height="260" {@attach plot(size => rebuiltChart(size, pair.rebuilt, pair.order, domain))}></div>
    </figure>
    <table>
      <thead><tr><th>ゲート</th><th>元のゲートが動く幅（最大 − 最小）</th><th>戻したゲートとのずれ（RMSE）</th><th>ずれ ÷ 動く幅</th></tr></thead>
      <tbody>
        {#each pair.errors as e (e.gate)}
          <tr><td class="font-mono">{e.gate.toLowerCase()}</td><td class="font-mono">{summaryValue(e.range)}</td><td class="font-mono">{summaryValue(e.rmse)}</td><td class="font-mono">{share(e)}</td></tr>
        {/each}
      </tbody>
    </table>
  {/snippet}
  {#snippet info()}
    <p>元のモデルの {s} は、元のモデルのゲートをこのモデルのまとめ方で 1 つの値に直したもの。</p>
    <p>時間変化の破線は、置き換えたモデルを最初から回したときの {s}。まとめて消えた分、式の誤差、膜電位が違うことの跳ね返り、発火の時刻のずれの積み重ねが全部混ざり、発火する細胞では最後のものが大きい。(V, {s}) 平面は時刻を消すので、時刻のずれを除いた軌道の形を比べられる。</p>
    <p>その下の傾きの図は、置き換えたモデルを回さず、各時刻の元のモデルの状態をそのまま学習した式に入れ、返ってきた d{s}/dt を元のモデルの {s} の傾きと比べる。ずれが積み重ならないので、式そのものの誤差だけが見える。上の {s} がずれ始めた時刻に、ここも外れているかを縦に見比べる。式に渡すゲートは {s} から戻すので、下のまとめた誤差も入る。</p>
    <p>戻したゲートの表は、選んだ電流の全区間での元のゲートとの差（RMSE）を、そのゲートが動いた幅（最大 − 最小）で割ってゲートどうしを比べる。式をどれだけうまく決めても、置き換えたモデルのゲートはこれより元に近づけない。</p>
  {/snippet}
</Card>
