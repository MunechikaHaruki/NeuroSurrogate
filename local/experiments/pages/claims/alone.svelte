<!-- 19 区画から切り出した soma だけの細胞での Γ の表。 -->
<script lang="ts">
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';

  const ROWS: Row[] = [
    { model: 'kam', label: 'KAM' },
    { model: 'corrected', label: 'KAM + 補正' },
    { model: 'network', label: 'KAM + NN' },
  ];
  const GROUPS: Group[] = [
    {
      label: 'soma だけ',
      columns: [
        { input: 'soma-kistler', label: 'ランダム' },
        { input: 'soma-quasi', label: '準周期' },
      ],
    },
  ];
</script>

<Compare rows={ROWS} groups={GROUPS} />
