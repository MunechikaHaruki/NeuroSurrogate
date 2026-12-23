<!-- 発火の時刻の一致率 Γ の表。 -->
<script lang="ts">
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';

  const KAM = 'kam';
  const PCA = 'pca-sindy';
  const AE = 'ae-sindy';
  const STEADY = 'short';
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
</script>

<Compare rows={ROWS} groups={GROUPS} />
