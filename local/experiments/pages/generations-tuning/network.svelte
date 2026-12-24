<!-- 第 4 世代の中で試した値。 -->
<script lang="ts">
  import Gamma from './gamma.svelte';
  import Losses from './losses.svelte';
  import { NETWORK } from './methods.ts';
</script>

<Losses knobs={NETWORK} />
<Gamma knobs={NETWORK} />
