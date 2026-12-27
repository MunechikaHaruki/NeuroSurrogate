<!-- 切り出した細胞体だけでの、Γ の表（左）と、ランダム電流での膜電位（右。発散した KAM + NN は波形が無いので並べない）。 -->
<script lang="ts">
  import Traces from '../../../../lib/draw/traces.svelte';
  import { ALONE, LINES, MODELS } from './columns.ts';
  import Gammas from '../../blocks/gammas.svelte';

  const RANDOM = [{ input: 'soma-kistler', point: 0, label: 'ランダム' }];
  const WAVES = LINES.filter(l => l.model !== 'network');
</script>

<div class="halves">
  <Gammas rows={MODELS} columns={ALONE} />
  <div class="traces"><Traces experiment="claims" conditions={RANDOM} rows={WAVES} window={[0, 500]} range={[-150, 55]} fit={640} height={115} name="7em" /></div>
</div>

<style>
  .halves {
    display: grid;
    grid-template-columns: 34cqw 1fr;
    gap: 3cqw;
    align-items: start;
  }
  .traces {
    font-size: 1.7cqw;
  }
</style>
