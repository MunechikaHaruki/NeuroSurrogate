<!-- まとめるゲートの段ごとの、細胞体だけの細胞での Γ の表。 -->
<script lang="ts">
  import Gammas, { type Column, type Model } from '../../blocks/gammas.svelte';

  const ROWS: Model[] = [
    { model: 'kam-hn', label: 'h, n　KAM' },
    { model: 'corrected-hn', label: 'h, n　KAM + 補正' },
    { model: 'kam-hnc', label: 'h, n, c　KAM' },
    { model: 'corrected-hnc', label: 'h, n, c　KAM + 補正' },
    { model: 'kam', label: 'h, n, a, c　KAM' },
    { model: 'corrected', label: 'h, n, a, c　KAM + 補正' },
  ];
  const COLUMNS: Column[] = [
    { input: 'soma-kistler', point: 0, label: 'ランダム' },
    { input: 'soma-quasi', point: 0, label: '準周期' },
  ];
</script>

<Gammas rows={ROWS} columns={COLUMNS} name="25cqw" pad="0.8cqw" />
