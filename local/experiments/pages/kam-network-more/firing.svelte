<!-- バーストする電流での膜電位（描くのは lib/draw/traces.svelte）。 -->
<script lang="ts">
  import Traces from '../../../lib/draw/traces.svelte';
  import { SERIES } from '../../../lib/draw/palette.ts';

  const CONDITIONS = [
    { input: 'pulse', point: 0, label: '細胞体へ矩形' },
    { input: 'burst-soma', point: 1, label: '細胞体へ一定' },
    { input: 'burst-dendrite', point: 0, label: '樹状突起へ一定' },
  ];
  const LINES = [
    { model: null, label: '元のモデル', color: SERIES[0] },
    { model: 'network', label: '今の形', color: SERIES[1] },
    { model: 'network-m-ca', label: '+ m, Ca', color: SERIES[2] },
    { model: 'taught-m-ca', label: '+ m, Ca、前段', color: SERIES[4] },
  ];
</script>

<Traces experiment="kam-network-more" conditions={CONDITIONS} rows={LINES} window={[0, 1500]} name="9em" />
