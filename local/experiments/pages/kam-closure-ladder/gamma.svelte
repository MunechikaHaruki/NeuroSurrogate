<!-- 一定の電流での Γ の表と状態の数。ランダム電流と細胞体だけの表はスライドが持つ。 -->
<script lang="ts">
  import { tex } from '../../../lib/draw/tex.ts';
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';

  const HN = tex`h, n`;
  const HNC = tex`h, n, c`;
  const HNAC = tex`h, n, a, c`;
  /** 段ごとに KAM と KAM + 補正。欄は soma の組、樹状突起の組、補正の係数。 */
  const ROWS: Row[] = [
    { model: 'kam-hn', label: '1　KAM', cells: [HN, HN, ''] },
    { model: 'corrected-hn', label: '1　KAM + 補正', cells: [HN, HN, '5 区画で共有'] },
    { model: 'kam-hnc', label: '2　KAM', cells: [HNC, HNC, ''] },
    { model: 'corrected-hnc', label: '2　KAM + 補正', cells: [HNC, HNC, '5 区画で共有'] },
    { model: 'kam', label: '3　KAM', cells: [HNAC, HNC, ''] },
    { model: 'corrected', label: '3　KAM + 補正', cells: [HNAC, HNC, '組ごと'] },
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

<Compare fields={['soma の組', '樹状突起の組', '補正の係数']} rows={ROWS} groups={GROUPS} states />
