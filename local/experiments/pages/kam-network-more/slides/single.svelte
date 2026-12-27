<!-- 細胞体への、元のモデルがバーストする電流での膜電位。 -->
<script lang="ts">
  import { SERIES } from 'svx-kit/palette';
  import Waves from '../../blocks/waves.svelte';

  const CONDITIONS = [
    { input: 'pulse', point: 0, label: '細胞体へ矩形' },
    { input: 'burst-soma', point: 1, label: '細胞体へ一定' },
  ];
  const LINES = [
    { model: null, label: '元のモデル', color: SERIES[0]! },
    { model: 'network', label: '今の形', color: SERIES[1]! },
    { model: 'taught-m-ca', label: '+ m, Ca、前段', color: SERIES[4]! },
    { model: 'taught-ms', label: '+ m, s、前段', color: SERIES[5]! },
  ];
</script>

<Waves conditions={CONDITIONS} rows={LINES} window={[0, 1190]} height={80} name="10em" />
