<!-- GPU の実測の表。 -->
<script lang="ts">
  import type { BenchReply } from '../../../../shared/api/bench.ts';
  import { ask } from '../../../lib/app/api.ts';
  import { later } from '../../../lib/app/selection.svelte.ts';
  import { experiment } from '../blocks/context.ts';


  const LABELS: Record<string, string> = { kam: 'KAM', 'pca-sindy': 'PCA + SINDy' };
  const opened = experiment();
  let bench = $state.raw<BenchReply | string>();
  $effect(() => {
    const request = { experiment: opened.view.id };
    void opened.version;
    return later(
      () => ask('bench', request),
      value => (bench = value),
    );
  });
  const nameOf = (model: string | null) => (model === null ? '元のモデル' : (LABELS[model] ?? model));
</script>

{#if typeof bench === 'string'}
  <p class="note">読めなかった：{bench}</p>
{:else if bench}
  <table>
    <thead><tr><th>モデル</th><th>run</th><th>1 細胞の状態</th><th>1 細胞のカーネル</th></tr></thead>
    <tbody>
      {#each bench.benches as b (b.name)}
        {@const cell = b.summary[0]?.perCell}
        <tr><td>{nameOf(b.model)}</td><td>{b.run.state}</td><td>{cell ? `${cell.state.toFixed(0)} B` : '—'}</td><td>{cell ? `${cell.kernel.toFixed(0)} B` : '—'}</td></tr>
      {/each}
    </tbody>
  </table>
{:else}
  <p class="note">読み込み中</p>
{/if}
