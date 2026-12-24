<!-- 一定の電流での膜電位。Traub 1991 の図 8・9 と同じ並び（描くのは lib/draw/traces.svelte）。
  ▼は尖端側 0.6λ の区画 c14 の Ca スパイク（Na を持たない区画なので、0 mV を上向きに越えた時刻。論文のまとめ traub-model の図と同じ判定）。 -->
<script lang="ts">
  import Traces from '../../../lib/draw/traces.svelte';
  import { SERIES } from 'svx-kit/palette';

  const KAM = 'kam';
  const CORRECTED = 'corrected';
  const NETWORK = 'network';
  const SOMA_STEADY = 'steady';
  const DENDRITE_STEADY = 'dendrite';
  const CONDITIONS = [
    { input: SOMA_STEADY, point: 0, label: '細胞体へ 0.1 nA' },
    { input: SOMA_STEADY, point: 1, label: '細胞体へ 0.3 nA' },
    { input: SOMA_STEADY, point: 2, label: '細胞体へ 0.5 nA' },
    { input: DENDRITE_STEADY, point: 0, label: '樹状突起へ 1.5 nA' },
  ];
  const LINES = [
    { model: null, label: '元のモデル', color: SERIES[0] },
    { model: KAM, label: 'KAM', color: SERIES[1] },
    { model: CORRECTED, label: 'KAM + 補正', color: SERIES[2] },
    { model: NETWORK, label: 'KAM + NN', color: SERIES[4] },
  ];
</script>

<Traces experiment="claims" conditions={CONDITIONS} rows={LINES} dendrite="c14" />
