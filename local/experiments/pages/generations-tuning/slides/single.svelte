<!-- つまみが 1 つだけの世代 1〜3 で試した値を、横に並べる。 -->
<script lang="ts">
  import { CORRECTION, PROJECTION, SINDY } from '../methods.ts';
  import Losses from './losses.svelte';

  const KNOBS = [SINDY, PROJECTION, CORRECTION].flatMap((knobs, i) => knobs.map(k => ({ ...k, label: `世代 ${i + 1}`, knob: `世代 ${i + 1} の${k.knob}` })));
</script>

<Losses knobs={KNOBS} />
