<!-- 第 3 世代の中で試した値と、学習の途中の損失。 -->
<script lang="ts">
  import Gamma from './gamma.svelte';
  import History from './history.svelte';
  import Losses from './losses.svelte';
  import { CORRECTION } from './methods.ts';
</script>

<Losses knobs={CORRECTION} />
<Gamma knobs={CORRECTION} />
<History method="corrected" />
