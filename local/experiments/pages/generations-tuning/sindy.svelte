<!-- 第 1 世代の中で試した値。 -->
<script lang="ts">
  import Gamma from './gamma.svelte';
  import Losses from './losses.svelte';
  import { SINDY } from './methods.ts';
</script>

<Losses knobs={SINDY} />
<Gamma knobs={SINDY} />
