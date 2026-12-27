<!-- 3 段目の soma の、ゲートの時定数。 -->
<script lang="ts">
  import Speeds from '../../blocks/speeds.svelte';
</script>

<Speeds groups={[{ model: 'corrected', group: 'h+n+a+c', label: 'ゲートの時定数' }]} fit={520} />
