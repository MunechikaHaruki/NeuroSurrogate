<!-- 学習した式の係数のヒートマップ。対象ごとに、縦をゲート、横をレートの種類 × 単項にした表（./learned.ts の coefficientTables）と、
  レートを持たない項の行、色の凡例を置く。SINDy・補正・KAM + 補正の係数のカードが使う。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { SindyEquation } from '../../../shared/api/model.ts';
  import { coefficientColor, coefficientTables } from './learned.ts';
  import { math } from 'svx-kit/tex';
  import { summaryValue } from './text.ts';

  /** equations は式、gates は群のゲート（並びの順。大文字でも小文字でもよい）。 */
  let { equations, gates }: { equations: SindyEquation[]; gates: string[] } = $props();

  const grid = $derived(
    coefficientTables(
      equations,
      gates.map(g => g.toLowerCase()),
    ),
  );
  const paint = $derived(coefficientColor(Math.max(grid.limit, 1e-12)));
</script>

{#snippet cell(xi: number)}
  <td class="border border-paper px-3 py-2 text-center font-mono text-xs" style="background: {paint.fill(xi)}; color: {paint.ink(xi)}" title={String(xi)}>{xi === 0 ? '' : summaryValue(xi)}</td>
{/snippet}
<div class="not-prose flex flex-wrap gap-8 overflow-x-auto">
  {#each grid.tables as table (table.target)}
    <div>
      {#if grid.tables.length > 1}<p class="mb-1 text-sm">{@html math(table.target)} の式</p>{/if}
      <table class="text-sm">
        <thead>
          <tr>
            <th class="pr-2 text-right align-bottom text-xs font-normal">ゲート</th>
            {#each table.columns as column (column)}<th class="px-2 pb-1 text-center align-bottom font-normal">{@html math(column)}</th>{/each}
          </tr>
        </thead>
        <tbody>
          {#each table.gates as gate, g (gate)}
            <tr>
              <th class="pr-3 text-right font-normal">{@html math(gate)}</th>
              {#each table.values[g] as xi, i (i)}{@render cell(xi)}{/each}
            </tr>
          {/each}
        </tbody>
      </table>
      {#if table.rest.length > 0}
        <table class="mt-2 text-sm">
          <tbody>
            <tr>
              <th class="pr-3 text-right text-xs font-normal">レートなし</th>
              {#each table.rest as term (term.term)}<th class="px-2 text-center font-normal">{@html math(term.term)}</th>{/each}
            </tr>
            <tr>
              <th></th>
              {#each table.rest as term (term.term)}{@render cell(term.xi)}{/each}
            </tr>
          </tbody>
        </table>
      {/if}
    </div>
  {/each}
</div>
<div {@attach node => void node.replaceChildren(Plot.legend({ color: { type: 'diverging', scheme: 'RdBu', domain: [-grid.limit, grid.limit], pivot: 0, label: '係数' } }))}></div>
