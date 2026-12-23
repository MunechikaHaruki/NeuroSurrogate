<!-- 実験 test のページ。形式やコードを変えたあとに、学習・シミュレーション・GPU の実測・画面が通るかを見る。 -->
<script lang="ts">
  import type { BenchReply } from '../../../shared/api/bench.ts';
  import { ask } from '../../lib/app/api.ts';
  import { later } from '../../lib/app/selection.svelte.ts';
  import Compare, { type Group, type Row } from './blocks/compare.svelte';
  import { experiment } from './blocks/context.ts';
  import Page from './blocks/page.svelte';

  const KAM = 'kam(grouping=h+n_a+c)';
  const PCA = 'pca-sindy(net=traub19soma,teacher=train1k,grouping=h+n_a+c)';
  const AE = 'ae-sindy(net=traub19soma,teacher=train1k,grouping=h+n_a+c)';
  const STEADY = 'traub19NaDR-steady(duration=100,value=0+10)';
  const ROWS: Row[] = [
    { model: KAM, label: 'KAM' },
    { model: PCA, label: 'PCA + SINDy' },
    { model: AE, label: 'AE + SINDy' },
  ];
  const GROUPS: Group[] = [
    {
      label: '19 区画、100 ms の一定の電流',
      columns: [
        { input: STEADY, point: 0, label: '0 μA/cm²' },
        { input: STEADY, point: 1, label: '10 μA/cm²' },
      ],
    },
  ];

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
  const nameOf = (model: string | null) => (model === null ? '元のモデル' : (ROWS.find(r => r.model === model)?.label ?? model));
</script>

<Page question="形式やコードを変えたあと、学習から画面まで通るか">
  <p>学習データが 1 s しか無いので、値は研究の根拠にしない。見るのは、下の表と図が全部埋まることだけ。</p>
  <Compare rows={ROWS} groups={GROUPS} />
  <h3>GPU の実測</h3>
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
</Page>
