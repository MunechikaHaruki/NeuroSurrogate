<!-- 世代ごとの GPU の実測。 -->
<script lang="ts">
  import Measured from '../blocks/measured.svelte';

  const LABELS = {
    'pca-sindy': '1. PCA + SINDy',
    'galerkin-corrected': '2. PCA + Galerkin + 補正',
    corrected: '3. KAM + 補正',
    network: '4. KAM + NN',
  };
</script>

<Measured labels={LABELS} />
