<!-- まとめる組ごとの、ゲートの速さの差。 -->
<script lang="ts">
  import Speeds from '../blocks/speeds.svelte';

  const SPEEDS = [
    { model: 'corrected-bs', group: 'b+s', label: 'soma の b, s' },
    { model: 'corrected-rc', group: 'r+c', label: 'Ca だけの区画の r, c' },
  ];
</script>

<Speeds groups={SPEEDS} />
