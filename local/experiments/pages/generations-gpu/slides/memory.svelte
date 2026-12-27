<!-- 世代ごとの、1 細胞あたりの VRAM。 -->
<script lang="ts">
  import Vram from '../../blocks/vram.svelte';

  const ROWS = [
    { model: null, label: '元のモデル' },
    { model: 'pca-sindy', label: '1. PCA + SINDy' },
    { model: 'galerkin-corrected', label: '2. PCA + Galerkin + 補正' },
    { model: 'corrected', label: '3. KAM + 補正' },
    { model: 'network', label: '4. KAM + NN' },
  ];
</script>

<Vram rows={ROWS} margin={190} />
