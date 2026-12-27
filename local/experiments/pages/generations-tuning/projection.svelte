<!-- 第 2 世代の中で試した値の Γ の表と、学習の途中の損失。窓の損失はスライド（./slides/losses.svelte）が描く。 -->
<script lang="ts">
  import Gamma from './gamma.svelte';
  import History from './history.svelte';
  import { PROJECTION } from './methods.ts';
</script>

<Gamma knobs={PROJECTION} />
<History method="galerkin-corrected" />
