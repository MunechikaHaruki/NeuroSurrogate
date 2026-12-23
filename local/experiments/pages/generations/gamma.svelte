<!-- 発火の時刻の一致率 Γ の表。 -->
<script lang="ts">
  import Compare, { type Group } from '../blocks/compare.svelte';
  import { ROWS } from './rows.ts';

  const GROUPS: Group[] = [
    {
      label: 'スライドの電流',
      columns: [
        { input: 'kistler', label: '揺らぐ' },
        { input: 'quasi', label: '準周期' },
      ],
    },
    {
      label: '一定の電流',
      note: '時刻のずれが積もり、低く出る',
      columns: [
        { input: 'steady', point: 0, label: '0.1 nA' },
        { input: 'steady', point: 1, label: '0.3 nA' },
        { input: 'steady', point: 2, label: '0.5 nA' },
        { input: 'dendrite', label: '樹状突起' },
      ],
    },
  ];
</script>

<Compare fields={['まとめるゲート', 'まとめ方', 'まとめた変数の式']} rows={ROWS} groups={GROUPS} states />
