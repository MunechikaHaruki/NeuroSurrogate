<!-- 実験 kam-network のレポート（実験のページが共通の図の上に置く）。形ごとの soma の Γ の表（値は API の compare）と、Traub 1991 の図 8・9 の条件の膜電位（描くのは lib/draw/traces.svelte）。
  定常電流の Γ は、周期がわずかにずれるだけで 0 に落ちるので表に入れず、発火の様式を膜電位で見る。 -->
<script lang="ts">
  import type { CompareReply } from '../../../shared/api/compare.ts';
  import { ask } from '../../lib/app/api.ts';
  import Traces from '../../lib/draw/traces.svelte';
  import { SERIES } from '../../lib/draw/palette.ts';

  const EXPERIMENT = 'kam-network';
  const BEST = 'kam-network(regate=true,teacher=mixed25k,seed=0)';
  /** 行：形の説明、1 細胞の状態の数、モデルの名前。 */
  const ROWS: { label: string; states: number; model: string }[] = [
    { label: 'KAM', states: 110, model: 'kam-cells' },
    { label: 'KAM + 補正（スライドの形）', states: 110, model: 'kam-closure-cells(anchor=true)' },
    { label: 'KAM の ψ を h+n と a+c の 2 本に（学習なし）', states: 115, model: 'kam(grouping=h+n_a+c)' },
    { label: '速さの倍率だけを学ぶ', states: 110, model: 'kam-network(regate=false,teacher=mixed25k,seed=0)' },
    { label: '速さと戻し方を学ぶ、学習電流はスライドと同じ', states: 110, model: 'kam-network(regate=true,teacher=train9k,seed=0)' },
    { label: '速さと戻し方を学ぶ、学習電流は種類を混ぜる', states: 110, model: BEST },
    { label: '同上、重みの種 1', states: 110, model: 'kam-network(regate=true,teacher=mixed25k,seed=1)' },
    { label: '同上、重みの種 2', states: 110, model: 'kam-network(regate=true,teacher=mixed25k,seed=2)' },
  ];
  /** 列：系列と見出し。掃引の点は平均する。 */
  const COLUMNS: { input: string; label: string }[] = [
    { input: 'traub19NaDR-kistler(mean=15,sigma=20)', label: 'Kistler' },
    { input: 'traub19NaDR-quasi-at(mean=15,amplitude=15)', label: 'Kepler' },
    { input: 'traub19NaDR-kistler-seed(mean=15,sigma=20,seed=1+2+3)', label: 'Kistler の別の種 3 本' },
    { input: 'traub19NaDR-synapse', label: 'シナプス' },
    { input: 'traub19NaDR-chirp', label: 'チャープ' },
    { input: 'traub19NaDR-pulse', label: '矩形' },
    { input: 'traub19NaDRc14-kistler(mean=60,sigma=60)', label: '樹状突起へ Kistler' },
  ];
  const STEADY = 'traub19NaDR-steady(duration=2000,value=3.01+9.04+15.06)';
  const CONDITIONS = [
    { input: STEADY, point: 0, label: '細胞体へ 0.1 nA' },
    { input: STEADY, point: 1, label: '細胞体へ 0.3 nA' },
    { input: STEADY, point: 2, label: '細胞体へ 0.5 nA' },
    { input: 'traub19NaDRc14-steady(duration=2000,value=68.56)', point: 0, label: '樹状突起へ 1.5 nA' },
  ];
  const LINES = [
    { model: null, label: '元のモデル', color: SERIES[0] },
    { model: 'kam-cells', label: 'KAM', color: SERIES[1] },
    { model: 'kam-closure-cells(anchor=true)', label: 'KAM + 補正', color: SERIES[2] },
    { model: BEST, label: 'KAM + NN', color: SERIES[4] },
  ];

  let reply = $state.raw<CompareReply | string>();
  $effect(() => {
    ask('compare', { experiment: EXPERIMENT, comp: 'soma' }).then(
      r => (reply = r),
      e => (reply = String(e)),
    );
  });

  /** 系列 input の、モデル model の Γ（掃引の点の平均）。発散か、まだ回していないなら「—」。 */
  function gamma(found: CompareReply, input: string, model: string): string {
    const cells = found.series.find(s => s.input === input)?.cells[model];
    if (!cells || cells.some(c => c.gamma === null)) return '—';
    return (cells.reduce((sum, c) => sum + c.gamma!, 0) / cells.length).toFixed(2);
  }
</script>

<section class="report">
  <p class="lead">KAM の速さと戻し方に、(ψ, V) の小さなネットワークで決めた正の倍率を掛けた形を比べる。soma の一致率 Γ。左の 2 列がスライドのテスト電流、右は飽和したあとに足した電流。</p>
  {#if typeof reply === 'string'}
    <p class="caution">{reply}</p>
  {:else if reply}
    {@const found = reply}
    <table>
      <thead><tr><th>形</th><th>1 細胞の状態</th>{#each COLUMNS as c (c.input)}<th>{c.label}</th>{/each}</tr></thead>
      <tbody>
        {#each ROWS as row (row.model)}
          <tr>
            <td>{row.label}</td>
            <td>{row.states}</td>
            {#each COLUMNS as c (c.input)}<td>{gamma(found, c.input, row.model)}</td>{/each}
          </tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <p class="note">読み込み中</p>
  {/if}
  <Traces experiment={EXPERIMENT} conditions={CONDITIONS} rows={LINES} />
  <p class="note">図　一定の電流を 2 s 入れ続けたときの soma の膜電位（Traub 1991 の図 8・9 の条件）。「KAM + NN」は、速さと戻し方を学び、学習電流に種類を混ぜた形（重みの種 0）。</p>
</section>

<style>
  .report {
    font-size: 0.85em;
  }
  .lead,
  .note {
    margin: 0.4em 0;
  }
  td,
  th {
    padding: 0.2em 0.6em;
    text-align: left;
    vertical-align: top;
  }
</style>
