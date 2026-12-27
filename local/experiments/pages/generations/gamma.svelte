<!-- 一定の電流での Γ の表と、世代ごとのまとめ方と状態の数。変わる電流の表はスライド（./slides.svx）が持つ。 -->
<script lang="ts">
  import Compare, { type Group } from '../blocks/compare.svelte';
  import { ROWS } from './rows.ts';

  const STEADY: Group[] = [
    {
      label: '一定の電流',
      columns: [
        { input: 'steady', point: 0, label: '0.1 nA' },
        { input: 'steady', point: 1, label: '0.3 nA' },
        { input: 'steady', point: 2, label: '0.5 nA' },
        { input: 'dendrite', label: '樹状突起' },
      ],
    },
  ];
</script>

<Compare fields={['まとめるゲート', 'まとめ方', 'まとめた変数の式']} rows={ROWS} groups={STEADY} states />
