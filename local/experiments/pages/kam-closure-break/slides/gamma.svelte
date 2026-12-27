<!-- 速さが桁で違う組を足したときの Γ の表。 -->
<script lang="ts">
  import Gammas, { type Column, type Model } from '../../blocks/gammas.svelte';

  const ROWS: Model[] = [
    { model: 'kam', label: '土台　KAM' },
    { model: 'corrected', label: '土台　KAM + 補正' },
    { model: 'kam-bs', label: 'b, s を足す　KAM' },
    { model: 'corrected-bs', label: 'b, s を足す　KAM + 補正' },
    { model: 'kam-rc', label: 'r, c を足す　KAM' },
    { model: 'corrected-rc', label: 'r, c を足す　KAM + 補正' },
  ];
  const COLUMNS: Column[] = [
    { input: 'kistler', point: 0, label: '19 区画\nランダム' },
    { input: 'soma-kistler', point: 0, label: '細胞体だけ\nランダム' },
    { input: 'soma-quasi', point: 0, label: '細胞体だけ\n準周期' },
  ];
</script>

<Gammas rows={ROWS} columns={COLUMNS} name="30cqw" pad="0.45cqw" />
