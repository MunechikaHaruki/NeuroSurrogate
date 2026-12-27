<!-- 元のモデルがバーストする電流での、塊の数と 1 つの塊の発火の数と、その数え方。Γ は塊の時刻がずれるだけで落ちるので、形はこの表で見る。 -->
<script lang="ts">
  import type { InputsReply, SpikeTrain } from '../../../../shared/api/inputs.ts';
  import { ask } from '../../../lib/app/api.ts';
  import { experiment } from '../blocks/context.ts';
  import { countBursts } from './model.ts';
  import { ROWS } from './rows.ts';

  const opened = experiment();
  const SOMA = 'burst-soma';
  const COLUMNS = [
    { input: 'pulse', point: 0, label: '細胞体へ矩形' },
    { input: SOMA, point: 0, label: '細胞体へ 10 µA/cm²' },
    { input: SOMA, point: 1, label: '細胞体へ 11 µA/cm²' },
    { input: SOMA, point: 2, label: '細胞体へ 12 µA/cm²' },
    { input: 'steady', point: 1, label: '細胞体へ 9 µA/cm²（2 s）' },
    { input: 'burst-dendrite', point: 0, label: '樹状突起へ一定' },
    { input: 'burst-pulse', point: 0, label: '樹状突起へ矩形' },
  ];

  let replies = $state.raw<Record<string, InputsReply> | string>();
  $effect(() => {
    const inputs = [...new Set(COLUMNS.map(c => c.input))];
    Promise.all(inputs.map(input => ask('inputs', { experiment: 'kam-network-more', input, waves: false }).then(reply => [input, reply] as const))).then(
      all => (replies = Object.fromEntries(all)),
      e => (replies = String(e)),
    );
  });

  function text(train: SpikeTrain | undefined): string {
    if (!train) return '';
    const { spikes, bursts, perBurst } = countBursts(train.times, opened.measures.burstGap);
    return bursts > 0 ? `${bursts} × ${perBurst.toFixed(1)}` : `なし（${spikes} 発）`;
  }
</script>

{#if typeof replies === 'string'}
  <p class="caution">{replies}</p>
{:else if replies}
  {@const all = replies}
  <table>
    <thead><tr><th>モデル</th>{#each COLUMNS as c (c.label)}<th>{c.label}</th>{/each}</tr></thead>
    <tbody>
      <tr><th>元のモデル</th>{#each COLUMNS as c (c.label)}<td>{text(all[c.input]!.spikes.original[c.point])}</td>{/each}</tr>
      {#each ROWS as row (row.model)}
        <tr><th>{row.label}</th>{#each COLUMNS as c (c.label)}<td>{text(all[c.input]!.spikes.columns[row.model]?.[c.point])}</td>{/each}</tr>
      {/each}
    </tbody>
  </table>
  <p class="caption">塊の数 × 1 つの塊の発火の数。塊は、{opened.measures.burstGap} ms 未満の間隔で続く 2 発以上の発火。発火は膜電位が {opened.measures.spikeLine} mV を上向きに越えた時刻で、山が届かないものは数えない。</p>
{:else}
  <p class="note">読み込み中</p>
{/if}
