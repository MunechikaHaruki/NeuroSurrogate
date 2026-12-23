<!-- 発火の時刻の一致率 Γ の表。 -->
<script lang="ts">
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';

  const BEST = 'network-mixed';
  const SPEED = 'r₀';
  const BOTH = 'r₀ と r_g';
  /** 欄は、学ぶもの（ページの「モデルの形」の表の記号）、学習電流。 */
  const ROWS: Row[] = [
    { model: 'kam', label: 'KAM', cells: ['学ばない', ''] },
    { model: 'kam-two', label: 'KAM、ψ を 2 本', cells: ['学ばない', ''] },
    { model: 'corrected', label: 'KAM + 補正', cells: ['ξ', '4 つの値'] },
    { model: 'network-speed', label: 'KAM + NN（速さだけ）', cells: [SPEED, '種類を混ぜる'] },
    { model: 'network-train', label: 'KAM + NN（4 つの値で学習）', cells: [BOTH, '4 つの値'] },
    { model: BEST, label: 'KAM + NN', cells: [BOTH, '種類を混ぜる'] },
    { model: 'network-mixed-s1', label: 'KAM + NN、種 1', cells: [BOTH, '種類を混ぜる'] },
    { model: 'network-mixed-s2', label: 'KAM + NN、種 2', cells: [BOTH, '種類を混ぜる'] },
  ];
  const SEEDS = 'kistler-seeds';
  const GROUPS: Group[] = [
    {
      label: 'スライドの電流',
      columns: [
        { input: 'kistler', label: '揺らぐ' },
        { input: 'quasi', label: '準周期' },
      ],
    },
    {
      label: '揺らぐ電流の別の種',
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

<Compare fields={['学ぶもの', '学習電流']} rows={ROWS} groups={GROUPS} states />
