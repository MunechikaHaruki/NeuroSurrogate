<!-- 発火の時刻の一致率 Γ の表。 -->
<script lang="ts">
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';

  const KAM = 'kam';
  const CORRECTED = 'corrected';
  const SOMA_STEADY = 'steady';
  const DENDRITE_STEADY = 'dendrite';
  const ROWS: Row[] = [
    { model: KAM, label: 'KAM' },
    { model: CORRECTED, label: 'KAM + 補正' },
  ];
  const GROUPS: Group[] = [
    {
      label: '19 区画、変わる電流',
      columns: [
        { input: 'kistler', label: '揺らぐ' },
        { input: 'quasi', label: '準周期' },
      ],
    },
    {
      label: '19 区画、一定の電流',
      columns: [
        { input: SOMA_STEADY, point: 0, label: '0.1 nA' },
        { input: SOMA_STEADY, point: 1, label: '0.3 nA' },
        { input: SOMA_STEADY, point: 2, label: '0.5 nA' },
        { input: DENDRITE_STEADY, label: '樹状突起' },
      ],
    },
    {
      label: 'soma だけ',
      columns: [
        { input: 'soma-kistler', label: '揺らぐ' },
        { input: 'soma-quasi', label: '準周期' },
      ],
    },
  ];
</script>

<Compare rows={ROWS} groups={GROUPS} states ops />
