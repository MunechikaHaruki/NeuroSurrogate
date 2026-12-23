<!-- 発火の時刻の一致率 Γ の表。 -->
<script lang="ts">
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';
  import { INPUT, METHODS } from './methods.ts';

  const ROWS: Row[] = METHODS.flatMap(m => m.tried.map(t => ({ model: `${m.model}-${t.suffix}`, label: `${m.label}、${t.value}`, cells: [m.knob, t.value] })));
  const GROUPS: Group[] = [{ label: '確かめの電流の種', columns: [10, 11, 12].map((seed, point) => ({ input: INPUT, point, label: String(seed) })) }];
</script>

<Compare fields={['つまみ', '値']} rows={ROWS} groups={GROUPS} />
