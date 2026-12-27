<!-- 一定の電流での Γ の表と状態の数。ランダム電流と細胞体だけの表はスライドが持つ。 -->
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
    {
      label: '19 区画、一定の電流',
      columns: [
        { input: STEADY, point: 0, label: '0.1 nA' },
        { input: STEADY, point: 1, label: '0.3 nA' },
        { input: STEADY, point: 2, label: '0.5 nA' },
        { input: 'dendrite', label: '樹状突起' },
      ],
    },
  ];
</script>

<Compare fields={['土台に足した組']} rows={ROWS} groups={GROUPS} states />
