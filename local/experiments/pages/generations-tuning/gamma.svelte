<!-- 発火の時刻の一致率 Γ の表。 -->
<script lang="ts">
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';
  import { INPUT, type Knob } from './methods.ts';

  /** 並べるつまみ。同じモデルが 2 つのつまみに出るときは、初めの 1 行だけにする。 */
  let { knobs }: { knobs: Knob[] } = $props();

  const ROWS: Row[] = $derived(
    knobs.flatMap(m => m.tried.map(t => ({ model: t.model, label: t.value, cells: [m.knob] }))).filter((row, i, all) => all.findIndex(r => r.model === row.model) === i),
  );
  const GROUPS: Group[] = [{ label: '確かめの電流の種', columns: [10, 11, 12].map((seed, point) => ({ input: INPUT, point, label: String(seed) })) }];
</script>

<Compare fields={['つまみ']} rows={ROWS} groups={GROUPS} />
