<!-- 発火の時刻の一致率 Γ と状態の数の表。試した形を全部並べる（スライドはその一部）。 -->
<script lang="ts">
  import Compare, { type Group } from '../blocks/compare.svelte';
  import { ROWS } from './rows.ts';

  const SEEDS = 'kistler-seeds';
  const GROUPS: Group[] = [
    {
      label: 'スライドの電流',
      columns: [
        { input: 'kistler', label: 'ランダム' },
        { input: 'quasi', label: '準周期' },
      ],
    },
    {
      label: 'ランダム電流の別の種',
      columns: [
        { input: SEEDS, point: 0, label: '1' },
        { input: SEEDS, point: 1, label: '2' },
        { input: SEEDS, point: 2, label: '3' },
      ],
    },
    {
      label: 'ほかの種類',
      columns: [
        { input: 'synapse', label: 'シナプス' },
        { input: 'chirp', label: 'チャープ' },
        { input: 'pulse', label: '矩形' },
        { input: 'dendrite-kistler', label: '樹状突起' },
      ],
    },
    {
      label: 'バーストする一定・矩形の電流',
      columns: [
        { input: 'burst-soma', point: 0, label: '細胞体 10' },
        { input: 'burst-soma', point: 1, label: '細胞体 11' },
        { input: 'burst-soma', point: 2, label: '細胞体 12' },
        { input: 'burst-dendrite', label: '樹状突起 一定' },
        { input: 'burst-pulse', label: '樹状突起 矩形' },
      ],
    },
  ];
</script>

<Compare fields={['ψ から戻すゲート', '前段の学習']} rows={ROWS} groups={GROUPS} states />
