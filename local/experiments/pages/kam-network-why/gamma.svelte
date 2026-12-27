<!-- 発火の時刻の一致率 Γ と状態の数の表（KAM だけ。KAM + NN の表はスライドが持つ）。 -->
<script lang="ts">
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';

  const ROWS: Row[] = [
    { model: 'kam-hn', label: 'KAM', cells: ['h, n'] },
    { model: 'kam-hna', label: 'KAM', cells: ['h, n, a'] },
    { model: 'kam-hnc', label: 'KAM', cells: ['h, n, c'] },
    { model: 'kam', label: 'KAM', cells: ['h, n, a, c'] },
  ];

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
  ];
</script>

<Compare fields={['まとめるゲート']} rows={ROWS} groups={GROUPS} states />
