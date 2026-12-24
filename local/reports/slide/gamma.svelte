<!-- 研究報告のスライド（../slide.svx）の、変わる電流 9 本での一致率 Γ の表。見出しに、実際に入れた電流の波形を小さく添える。最後の列は 9 本の平均。値は API（実験 claims）から読む。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import { PALETTE } from 'svx-kit/palette';
  import type { CompareReply } from '../../../shared/api/compare.ts';
  import { ask } from '../../lib/app/api.ts';

  const ROWS = [
    { model: 'kam', label: 'KAM', note: '' },
    { model: 'corrected', label: 'KAM + 補正', note: '前回 12/21' },
    { model: 'network', label: 'KAM + NN', note: '今回' },
  ];
  /** 列。ランダム電流は乱数の種を変えた 4 本。span は見出しの波形に描く長さ [ms]（形が見える長さを電流ごとに選ぶ）。 */
  const RANDOM = [
    { input: 'kistler', point: 0, span: 200 },
    { input: 'kistler-seeds', point: 0, span: 200 },
    { input: 'kistler-seeds', point: 1, span: 200 },
    { input: 'kistler-seeds', point: 2, span: 200 },
  ];
  const OTHERS = [
    { input: 'quasi', point: 0, span: 600, label: '準周期' },
    { input: 'synapse', point: 0, span: 400, label: 'シナプス' },
    { input: 'chirp', point: 0, span: 900, label: 'チャープ' },
    { input: 'pulse', point: 0, span: 400, label: '矩形' },
    { input: 'dendrite-kistler', point: 0, span: 200, label: '樹状突起' },
  ];
  const COLUMNS = [...RANDOM, ...OTHERS];
  const shade = Plot.scale({ color: { type: 'diverging', scheme: 'RdBu', domain: [-1, 1], pivot: 0, clamp: true } });

  let reply = $state.raw<CompareReply | string>();
  $effect(() => {
    ask('compare', { experiment: 'claims', comp: 'soma' }).then(
      r => (reply = r),
      e => (reply = String(e)),
    );
  });

  /** 列の順の、見出しの波形（SVG の線の点の並び。横は 0〜100、縦は電流ごとの最小〜最大を 100〜0 にする）。 */
  let shapes = $state.raw<string[]>([]);
  $effect(() => {
    Promise.all(
      COLUMNS.map(async c => {
        const found = await ask('inputs', { experiment: 'claims', input: c.input, comp: 'soma', models: [], window: [0, c.span] });
        const points = found.points[c.point]!.current;
        const ys = points.map(p => p.y);
        const [low, high] = [Math.min(...ys), Math.max(...ys)];
        return points.map(p => `${(100 * p.x) / c.span},${(100 * (high - p.y)) / (high - low)}`).join(' ');
      }),
    ).then(
      all => (shapes = all),
      e => (reply = String(e)),
    );
  });

  /** モデル 1 つの Γ を列の順に並べ、最後に平均を足す。値の無い列があれば平均も出さない。 */
  function valuesOf(r: CompareReply, model: string): (number | null)[] {
    const values = COLUMNS.map(c => r.series.find(s => s.input === c.input)?.cells[model]?.[c.point]?.gamma ?? null);
    const known = values.filter(v => v !== null);
    return [...values, known.length === values.length ? known.reduce((sum, v) => sum + v, 0) / known.length : null];
  }
</script>

{#if typeof reply === 'string'}
  <p>（表を読めない：{reply}）</p>
{:else if reply}
  <div class="grid">
    <span></span><span class="head" style:grid-column="span {RANDOM.length}">ランダム（{RANDOM.length} 本）</span>
    {#each OTHERS as c (c.label)}<span class="head">{c.label}</span>{/each}
    <span class="head mean">平均</span>
    <span class="name head">電流（一部）</span>
    {#each COLUMNS as c, i (`${c.input}/${c.point}`)}
      <svg viewBox="0 -4 100 108" preserveAspectRatio="none" aria-hidden="true"><polyline points={shapes[i] ?? ''} fill="none" stroke={PALETTE.ink} stroke-width="1.2" vector-effect="non-scaling-stroke" /></svg>
    {/each}
    <span></span>
    {#each ROWS as row (row.model)}
      <span class="name">{row.label}{#if row.note}<small>{row.note}</small>{/if}</span>
      {#each valuesOf(reply, row.model) as value, i (i)}
        <span class="cell" class:mean={i === COLUMNS.length} style:background={value === null ? undefined : shade.apply(value)} style:color={value !== null && value > 0.6 ? 'white' : undefined}>{value === null ? '—' : value.toFixed(2)}</span>
      {/each}
    {/each}
  </div>
{:else}
  <p>（表を読んでいる）</p>
{/if}

<style>
  .grid {
    display: grid;
    grid-template-columns: 15cqw repeat(4, 5.6cqw) repeat(5, minmax(0, 1fr)) 8cqw;
    gap: 0.3cqw;
    align-items: center;
    font-size: 2.1cqw;
    text-align: center;
    white-space: nowrap;
  }
  svg {
    display: block;
    width: 100%;
    height: 4.5cqw;
    margin-bottom: 0.6cqw;
  }
  .head {
    font-size: 1.9cqw;
  }
  .name {
    text-align: left;
  }
  small {
    display: block;
    font-size: 1.7cqw;
  }
  .cell {
    padding: 1cqw 0;
    font-variant-numeric: tabular-nums;
  }
  .mean {
    margin-left: 1cqw;
    font-weight: 700;
  }
</style>
