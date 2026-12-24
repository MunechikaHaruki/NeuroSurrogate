<!-- 発火の時刻の一致率 Γ と状態の数の表。 -->
<script lang="ts">
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';

  const ROWS: Row[] = [
    { model: 'kam-hn', label: 'KAM', cells: ['h, n', 'なし'] },
    { model: 'kam-hna', label: 'KAM', cells: ['h, n, a', 'なし'] },
    { model: 'kam-hnc', label: 'KAM', cells: ['h, n, c', 'なし'] },
    { model: 'kam', label: 'KAM', cells: ['h, n, a, c', 'なし'] },
    { model: 'network-speed', label: 'KAM + NN', cells: ['h, n, a, c', 'ψ の速さ'] },
    { model: 'network-speed-s1', label: 'KAM + NN 乱数 1', cells: ['h, n, a, c', 'ψ の速さ'] },
    { model: 'network-speed-s2', label: 'KAM + NN 乱数 2', cells: ['h, n, a, c', 'ψ の速さ'] },
    { model: 'network', label: 'KAM + NN', cells: ['h, n, a, c', '速さと戻し方'] },
    { model: 'network-s1', label: 'KAM + NN 乱数 1', cells: ['h, n, a, c', '速さと戻し方'] },
    { model: 'network-s2', label: 'KAM + NN 乱数 2', cells: ['h, n, a, c', '速さと戻し方'] },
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

<Compare fields={['まとめるゲート', 'NN が直す所']} rows={ROWS} groups={GROUPS} states />
