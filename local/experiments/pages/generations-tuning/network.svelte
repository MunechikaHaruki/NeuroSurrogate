<!-- 第 4 世代の中で試した値の Γ の表。窓の損失はスライド（./slides/losses.svelte）が描く。 -->
<script lang="ts">
  import Gamma from './gamma.svelte';
  import { NETWORK } from './methods.ts';
</script>

<Gamma knobs={NETWORK} />
