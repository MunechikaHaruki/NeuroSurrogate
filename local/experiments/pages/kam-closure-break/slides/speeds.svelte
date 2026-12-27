<!-- 足した 2 組の、ゲートの時定数。 -->
<script lang="ts">
  import Speeds from '../../blocks/speeds.svelte';

  const GROUPS = [
    { model: 'corrected-bs', group: 'b+s', label: 'soma の b, s' },
    { model: 'corrected-rc', group: 'r+c', label: 'Ca だけの区画の r, c' },
  ];
</script>

<Speeds groups={GROUPS} fit={520} />
