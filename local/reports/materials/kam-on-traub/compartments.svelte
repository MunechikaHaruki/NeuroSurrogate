<!-- 区画の種類ごとに、減らす変数の数ごとの一番よい組と式(10)の値を並べる表（計算は compartments.ts）。
  行は減らす変数の数、列は区画の種類。 -->
<script lang="ts">
  import { type Best, bestGroups, compartmentTypes, gatesOf, maxReduction } from './compartments.ts';

  /** 組の並びを「h+n / r+q（0.11）」の形で書く。候補が無ければ空。 */
  function label(best: Best): string {
    if (best === null) return '';
    return `${best.blocks.map(group => group.join('+')).join(' / ')}（${best.value.toFixed(2)}）`;
  }

  const columns = $derived(
    compartmentTypes.map(type => ({
      label: type.label,
      gates: gatesOf(type.indices[0]).join(', ') || '—',
      most: maxReduction(type.indices),
      indices: type.indices,
    })),
  );
  const rows = $derived.by(() => {
    const most = Math.max(...columns.map(column => column.most));
    const out: { reduce: number; cells: string[] }[] = [];
    for (let reduce = 1; reduce <= most; reduce++) {
      out.push({ reduce, cells: columns.map(column => (reduce <= column.most ? label(bestGroups(column.indices, reduce)) : '')) });
    }
    return out;
  });
</script>

<table>
  <thead>
    <tr>
      <th>減らす</th>
      {#each columns as column (column.label)}
        <th>{column.label}</th>
      {/each}
    </tr>
    <tr>
      <th>候補</th>
      {#each columns as column (column.label)}
        <td>{column.gates}</td>
      {/each}
    </tr>
  </thead>
  <tbody>
    {#each rows as row (row.reduce)}
      <tr>
        <td>{row.reduce}</td>
        {#each row.cells as cell, i (i)}
          <td>{cell}</td>
        {/each}
      </tr>
    {/each}
  </tbody>
</table>
