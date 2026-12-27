<!-- 世代 × 電流と学習の種の Γ の表。PCA + SINDy は乱数を使わないので、種 0 だけが埋まる。 -->
<script lang="ts">
  import Gammas, { type Column } from '../../blocks/gammas.svelte';
  import { ROWS } from '../rows.ts';

  const INPUTS = [
    { input: 'kistler', label: 'ランダム' },
    { input: 'quasi', label: '準周期' },
  ];
  const SEEDS = [
    { seed: '', label: '種 0' },
    { seed: '-s1', label: '種 1' },
    { seed: '-s2', label: '種 2' },
  ];
  const COLUMNS: Column[] = INPUTS.flatMap(({ input, label }) => SEEDS.map(s => ({ input, point: 0, label: `${label}\n${s.label}`, seed: s.seed })));
</script>

<Gammas rows={ROWS} columns={COLUMNS} name="28cqw" />
