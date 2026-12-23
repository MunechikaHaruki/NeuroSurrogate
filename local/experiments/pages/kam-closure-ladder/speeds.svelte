<!-- まとめる組ごとの、ゲートの速さの差。 -->
<script lang="ts">
  import Speeds from '../blocks/speeds.svelte';

  const SPEEDS = [
    { model: 'corrected-hn', group: 'h+n', label: '段 1：h, n' },
    { model: 'corrected-hnc', group: 'h+n+c', label: '段 2：c を足す' },
    { model: 'corrected', group: 'h+n+a+c', label: '段 3 の soma：a も足す' },
  ];
</script>

<Speeds groups={SPEEDS} />
