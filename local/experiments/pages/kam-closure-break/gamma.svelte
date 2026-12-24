<!-- 発火の時刻の一致率 Γ の表。 -->
<script lang="ts">
  import { tex } from '../../../lib/draw/tex.ts';
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';

  const BS = `soma の ${tex`b, s`}`;
  const RC = `Ca だけの 12 区画の ${tex`r, c`}`;
  const ROWS: Row[] = [
    { model: 'kam', label: '土台　KAM', cells: ['なし'] },
    { model: 'corrected', label: '土台　KAM + 補正', cells: ['なし'] },
    { model: 'kam-bs', label: 'b, s　KAM', cells: [BS] },
    { model: 'corrected-bs', label: 'b, s　KAM + 補正', cells: [BS] },
    { model: 'kam-rc', label: 'r, c　KAM', cells: [RC] },
    { model: 'corrected-rc', label: 'r, c　KAM + 補正', cells: [RC] },
  ];
  const STEADY = 'steady';
  const GROUPS: Group[] = [
    { label: '19 区画', columns: [{ input: 'kistler', label: 'ランダム' }] },
    {
      label: '19 区画、一定の電流',
      note: '時刻のずれが積もり、低く出る',
      columns: [
        { input: STEADY, point: 0, label: '0.1 nA' },
        { input: STEADY, point: 1, label: '0.3 nA' },
        { input: STEADY, point: 2, label: '0.5 nA' },
        { input: 'dendrite', label: '樹状突起' },
      ],
    },
    {
      label: 'soma だけ',
      columns: [
        { input: 'soma-kistler', label: 'ランダム' },
        { input: 'soma-quasi', label: '準周期' },
      ],
    },
  ];
</script>

<Compare fields={['土台に足した組']} rows={ROWS} groups={GROUPS} states />
