<!-- 1 細胞が持ち越す状態の VRAM の実測（1 刻みに書き戻す量を、測った細胞の数で割ったもの）。 -->
<script lang="ts">
  import type { BenchReply } from '../../../../shared/api/bench.ts';
  import { ask } from '../../../lib/app/api.ts';
  import { ROWS } from './rows.ts';

  let reply = $state.raw<BenchReply | string>();
  $effect(() => {
    ask('bench', { experiment: 'kam-network-more', detail: false }).then(
      r => (reply = r),
      e => (reply = String(e)),
    );
  });

  const nameOf = (model: string | null) => (model === null ? '元のモデル' : (ROWS.find(r => r.model === model)?.label ?? model));
</script>

{#if typeof reply === 'string'}
  <p class="caution">{reply}</p>
{:else if reply}
  <table>
    <thead><tr><th>モデル</th><th>持ち越す状態（B／細胞）</th><th>カーネルのコードと定数（B／細胞）</th><th>並べた細胞</th></tr></thead>
    <tbody>
      {#each reply.benches as bench (bench.name)}
        {@const row = bench.summary.at(-1)}
        <tr><th>{nameOf(bench.model)}</th><td>{row?.perCell ? row.perCell.state.toFixed(0) : 'まだ回していない'}</td><td>{row?.perCell ? row.perCell.kernel.toFixed(1) : ''}</td><td>{row ? row.cells.toLocaleString() : ''}</td></tr>
      {/each}
    </tbody>
  </table>
{:else}
  <p class="note">読み込み中</p>
{/if}
