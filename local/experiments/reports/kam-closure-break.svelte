<!-- 実験 kam-closure-break のレポート（実験のページが共通の図の上に置く）。段ごとに、区画の種類に当てるゲートの組と 1 細胞の持ち越す状態の数を列で書き、
  KAM と KAM + 補正の soma の Γ を「KAM → KAM + 補正」で並べる。値は API の compare（soma）から読む。 -->
<script lang="ts">
  import type { CompareReply } from '../../../shared/api/compare.ts';
  import { ask } from '../../lib/app/api.ts';

  const EXPERIMENT = 'kam-closure-break';
  /** 段。soma、Na・DR の樹状突起（c05, c07, c09, c11）、Ca だけの 12 区画に当てる組と、
   * 1 細胞（19 区画）の持ち越す状態の数（元は 121。組 1 つにつき、ゲートの数 − 1 を区画の数だけ減らす）。補正の係数はどの段も区画の組ごと。 */
  const STEPS: { step: string; soma: string; dendrite: string; calcium: string; states: number; kam: string; closure: string }[] = [
    { step: '3', soma: 'h+n+a+c', dendrite: 'h+n+c', calcium: '元のまま', states: 110, kam: 'kam-cells', closure: 'kam-closure-cells(anchor=true)' },
    { step: '4', soma: 'h+n+a+c と b+s', dendrite: 'h+n+c', calcium: '元のまま', states: 109, kam: 'kam-cells-bs', closure: 'kam-closure-cells-bs(anchor=true)' },
    { step: '5', soma: 'h+n+a+c', dendrite: 'h+n+c', calcium: 'r+c', states: 98, kam: 'kam-cells-rc', closure: 'kam-closure-cells-rc(anchor=true)' },
  ];
  /** 列にする系列と、その見出し。 */
  const SERIES: Record<string, string> = {
    'traub19NaDRCa-kistler(mean=15,sigma=20)': '19 区画・Kistler（平均 15）',
    'traub19NaDRCa-steady(duration=2000,value=3.01+9.04+15.06)': '19 区画・soma へ定常',
    'traub19NaDRCac14-steady(duration=2000,value=68.56)': '19 区画・c14 へ定常',
    'traub1-kistler(mean=0,sigma=20)': '単一区画・Kistler',
    'traub1-quasi': '単一区画・準周期',
  };

  let reply = $state.raw<CompareReply | string>();
  $effect(() => {
    ask('compare', { experiment: EXPERIMENT, comp: 'soma' }).then(
      r => (reply = r),
      e => (reply = String(e)),
    );
  });

  /** Γ を小数 2 桁で。まだ回していない点は空、発散か発火しない点は「—」。 */
  function gamma(cells: CompareReply['series'][number]['cells'], model: string, i: number): string {
    const cell = cells[model]?.[i];
    if (!cell) return '';
    if (cell.diverged) return '発散';
    return cell.gamma === null ? '—' : cell.gamma.toFixed(2);
  }
</script>

<section class="report">
  <p class="lead">kam-closure-ladder の最後の段（段 3）に、KAM の速さの条件が大きく外れる組（soma の b+s、Ca だけの区画の r+c）を足し、soma の Γ を「KAM → KAM + 補正」で並べる。効きの向きはどの組もそろう。補正は (ψ − V) を掛ける形で、係数は区画の組ごと。</p>
  {#if typeof reply === 'string'}
    <p class="caution">{reply}</p>
  {:else if reply}
    {@const series = reply.series.filter(s => s.input in SERIES)}
    <table>
      <thead>
        <tr>
          <th>段</th>
          <th>soma の組</th>
          <th>樹状突起の組</th>
          <th>Ca だけの区画</th>
          <th>状態の数</th>
          {#each series as s (s.input)}
            <th
              >{SERIES[s.input]}{#if s.values.length > 1}<br /><span class="unit">{s.values.join('・')} {s.unit}</span>{/if}</th
            >
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each STEPS as row (row.step)}
          <tr>
            <td>{row.step}</td>
            <td>{row.soma}</td>
            <td>{row.dendrite}</td>
            <td>{row.calcium}</td>
            <td>{row.states}</td>
            {#each series as s (s.input)}
              <td>
                {#each Array.from(s.points.keys()) as i (i)}
                  <div>{gamma(s.cells, row.kam, i)} → <strong>{gamma(s.cells, row.closure, i)}</strong></div>
                {/each}
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="note">状態の数は 1 細胞（19 区画）が刻みをまたいで持ち越す状態の数で、元のモデルは 121。</p>
  {:else}
    <p class="note">読み込み中</p>
  {/if}
</section>

<style>
  .report {
    font-size: 0.85em;
  }
  .lead,
  .note {
    margin: 0.4em 0;
  }
  .note {
    font-size: 0.9em;
  }
  .unit {
    font-weight: normal;
    font-size: 0.85em;
  }
  td,
  th {
    padding: 0.2em 0.6em;
    text-align: left;
    vertical-align: top;
  }
</style>
