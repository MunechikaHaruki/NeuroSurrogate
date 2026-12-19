<!-- 実験 kam-closure-ladder のレポート（実験のページが共通の図の上に置く）。段ごとに、区画の種類にどのゲートの組を当て、補正の係数をどう持つかを列で書き、
  KAM と KAM + 補正の soma の Γ を「KAM → KAM + 補正」で並べる。値は API の compare（soma）から読む。 -->
<script lang="ts">
  import type { CompareReply } from '../../../shared/api/compare.ts';
  import { ask } from '../../lib/app/api.ts';

  const EXPERIMENT = 'kam-closure-ladder';
  /** 段。soma と Na・DR の樹状突起（c05, c07, c09, c11）に当てる組、補正の係数の持ち方、比べる 2 つのモデル。 */
  const STEPS: { step: string; soma: string; dendrite: string; coefficients: string; kam: string; closure: string }[] = [
    { step: '1', soma: 'h+n', dendrite: 'h+n', coefficients: '共有', kam: 'kam(grouping=h+n)', closure: 'kam-closure(anchor=true,net=traub19NaDR,teacher=train9k,grouping=h+n)' },
    { step: '2', soma: 'h+n+c', dendrite: 'h+n+c', coefficients: '共有', kam: 'kam(grouping=h+n+c)', closure: 'kam-closure(anchor=true,net=traub19NaDR,teacher=train9k,grouping=h+n+c)' },
    { step: '3', soma: 'h+n+a+c', dendrite: 'h+n+c', coefficients: '区画の組ごと', kam: 'kam-cells', closure: 'kam-closure-cells(anchor=true)' },
  ];
  /** 列にする系列と、その見出し。 */
  const SERIES: Record<string, string> = {
    'traub19NaDR-kistler(mean=15,sigma=20)': '19 区画・Kistler（平均 15）',
    'traub19NaDR-steady(duration=2000,value=3.01+9.04+15.06)': '19 区画・soma へ定常',
    'traub19NaDRc14-steady(duration=2000,value=68.56)': '19 区画・c14 へ定常',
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

  /** Γ を小数 2 桁で。発散か発火しない点は「—」。 */
  function gamma(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : value.toFixed(2);
  }
</script>

<section class="report">
  <p class="lead">段ごとに、区画の種類に当てるゲートの組と補正の係数の持ち方を変え、soma の Γ を「KAM → KAM + 補正」で並べる。補正は (ψ − V) を掛ける形。Ca だけの区画と受動の区画は元のまま。</p>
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
          <th>補正の係数</th>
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
            <td>{row.coefficients}</td>
            {#each series as s (s.input)}
              <td>
                {#each Array.from(s.points.keys()) as i (i)}
                  <div>{gamma(s.cells[row.kam]?.[i]?.gamma)} → <strong>{gamma(s.cells[row.closure]?.[i]?.gamma)}</strong></div>
                {/each}
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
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
