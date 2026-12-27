<!-- 樹状突起への、元のモデルがバーストする電流での膜電位。 -->
<script lang="ts">
  import { SERIES } from 'svx-kit/palette';
  import Waves from '../../blocks/waves.svelte';

  const CONDITIONS = [
    { input: 'burst-dendrite', point: 0, label: '樹状突起へ一定' },
    { input: 'burst-pulse', point: 0, label: '樹状突起へ矩形' },
  ];
  const LINES = [
    { model: null, label: '元のモデル', color: SERIES[0]! },
    { model: 'network', label: '今の形', color: SERIES[1]! },
    { model: 'taught-m-ca', label: '+ m, Ca、前段', color: SERIES[4]! },
    { model: 'taught-m-ca-s1', label: '同じ形、種 1', color: SERIES[6]! },
  ];
</script>

<Waves conditions={CONDITIONS} rows={LINES} window={[0, 1190]} height={80} name="10em" />
