<!-- 一定の電流での Γ の表と、モデルごとの状態の数と演算の回数。変わる電流と細胞体だけの表はスライド（./slides.svx）が持つ。 -->
<script lang="ts">
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';

  const SOMA_STEADY = 'steady';
  const DENDRITE_STEADY = 'dendrite';
  const ROWS: Row[] = [
    { model: 'kam', label: 'KAM' },
    { model: 'corrected', label: 'KAM + 補正' },
    { model: 'network', label: 'KAM + NN' },
  ];
  const STEADY: Group[] = [
    {
      label: '19 区画、一定の電流',
      columns: [
        { input: SOMA_STEADY, point: 0, label: '0.1 nA' },
        { input: SOMA_STEADY, point: 1, label: '0.3 nA' },
        { input: SOMA_STEADY, point: 2, label: '0.5 nA' },
        { input: DENDRITE_STEADY, label: '樹状突起' },
      ],
    },
  ];
</script>

<Compare rows={ROWS} groups={STEADY} states ops />
