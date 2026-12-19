<!-- 1 細胞（19 区画）が刻みをまたいで持ち越す状態の数を、モデルごとに区画の種類別に並べる表（計算は compartments.ts の cellStates）。 -->
<script lang="ts">
  import { cellStates, compartmentTypes, stateModels } from './compartments.ts';

  const base = cellStates({}).total;
  const rows = stateModels.map(model => {
    const states = cellStates(model.groups);
    return { label: model.label, byType: states.byType, total: states.total, cut: (1 - states.total / base) * 100 };
  });
</script>

<table>
  <thead>
    <tr>
      <th>モデル</th>
      {#each compartmentTypes as type (type.name)}
        <th>{type.label}</th>
      {/each}
      <th>受動（2）</th>
      <th>合計</th>
    </tr>
  </thead>
  <tbody>
    {#each rows as row (row.label)}
      <tr>
        <td>{row.label}</td>
        {#each row.byType as count, i (i)}
          <td>{count}</td>
        {/each}
        <td>2</td>
        <td
          >{row.total}{#if row.cut > 0}（−{row.cut.toFixed(0)} %）{/if}</td
        >
      </tr>
    {/each}
  </tbody>
</table>
