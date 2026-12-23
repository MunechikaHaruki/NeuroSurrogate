<!-- 一定の電流での膜電位（描くのは lib/draw/traces.svelte）。Γ は周期がわずかにずれるだけで 0 に落ちるので、発火の様式を波形で見る。 -->
<script lang="ts">
  import Traces from '../../../lib/draw/traces.svelte';
  import { SERIES } from '../../../lib/draw/palette.ts';

  const BEST = 'network-mixed';
  const STEADY = 'steady';
  const CONDITIONS = [
    { input: STEADY, point: 0, label: '細胞体へ 0.1 nA' },
    { input: STEADY, point: 1, label: '細胞体へ 0.3 nA' },
    { input: STEADY, point: 2, label: '細胞体へ 0.5 nA' },
    { input: 'dendrite', point: 0, label: '樹状突起へ 1.5 nA' },
  ];
  const LINES = [
    { model: null, label: '元のモデル', color: SERIES[0] },
    { model: 'kam', label: 'KAM', color: SERIES[1] },
    { model: 'corrected', label: 'KAM + 補正', color: SERIES[2] },
    { model: BEST, label: 'KAM + NN', color: SERIES[4] },
  ];
</script>

<Traces experiment="kam-network" conditions={CONDITIONS} rows={LINES} />
