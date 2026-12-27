<!-- 条件ごとに、元のモデルと各モデルの soma の膜電位を縦に並べる図（Traub 1991 の図 8・9 の並び）。実験 claims のページとスライドが使う。
  conditions は条件（系列、掃引の点、見出し）、rows は並べる線（モデルの名前、元のモデルは null）。dendrite を渡すと、その区画が 0 mV を上向きに越えた時刻を▼で添える（Na を持たない区画の Ca スパイク）。
  window は描く時間の範囲 [ms]（省けば全区間）。range は縦軸の範囲 [mV]。guides は元のモデルの発火の時刻に縦の細線を引く（ずれを目で追うため）。
  fit を渡すと、その幅で描いて SVG ごと引き伸ばす（スライド用。文字も幅に合わせて大きくなる）。値は API の inputs から読む。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { InputsReply } from '../../../shared/api/inputs.ts';
  import type { Measures } from '../../../shared/api/measures.ts';
  import { ask } from '../app/api.ts';
  import { fitted, plot, type Size } from './plot.ts';
  import { PALETTE } from 'svx-kit/palette';

  type Condition = { input: string; point: number; label: string };
  type Row = { model: string | null; label: string; color: string };
  let { experiment, conditions, rows, dendrite, window, range = [-85, 55], height = 54, label = '9em', guides = false, fit, name = '6em' }: { experiment: string; conditions: Condition[]; rows: Row[]; dendrite?: string; window?: [number, number]; range?: [number, number]; height?: number; label?: string; guides?: boolean; fit?: number; name?: string } = $props();

  const CALCIUM = PALETTE.rust;

  type Pair = { soma: InputsReply; dendrite: InputsReply | null };
  let replies = $state.raw<Record<string, Pair> | string>();
  /** 発火とみなす電位を引く数え方。 */
  let measures = $state.raw<Measures>();
  $effect(() => {
    const inputs = [...new Set(conditions.map(c => c.input))];
    const models = rows.flatMap(r => (r.model ? [r.model] : []));
    const one = (input: string, comp: string) => ask('inputs', { experiment, input, comp, models, window });
    if (guides) ask('measures', {}).then(m => (measures = m), e => (replies = String(e)));
    Promise.all(inputs.map(input => Promise.all([one(input, 'soma'), dendrite ? one(input, dendrite) : Promise.resolve(null)]).then(([soma, d]) => [input, { soma, dendrite: d }] as const))).then(
      all => (replies = Object.fromEntries(all)),
      e => (replies = String(e)),
    );
  });

  /** 点 point の、モデル model（元は null）の膜電位の線。 */
  function voltage(reply: InputsReply, point: number, model: string | null) {
    return reply.points[point]?.voltages.find(l => l.model === model)?.points ?? [];
  }

  /** 電位 line [mV] を上向きに越えた時刻。soma の発火は宣言の数え方の線、Ca スパイクは 0 mV で数える。 */
  function crossings(points: { x: number; y: number }[], line: number): number[] {
    const out: number[] = [];
    for (let i = 1; i < points.length; i++) if (points[i - 1]!.y < line && points[i]!.y >= line) out.push(points[i]!.x);
    return out;
  }

  /** 1 本ぶんの soma の膜電位と、区画 dendrite の Ca スパイク（▼）。 */
  function trace({ width, height }: Size, pair: Pair, point: number, row: Row, last: boolean): Element {
    const soma = voltage(pair.soma, point, row.model);
    const calcium = pair.dendrite ? crossings(voltage(pair.dendrite, point, row.model), 0).map(x => ({ x, y: 45 })) : [];
    const domain = window ?? [0, pair.soma.input.duration];
    const rules = guides && measures ? crossings(voltage(pair.soma, point, null), measures.spikeLine) : [];
    return Plot.plot({
      width,
      height: height + (last ? 36 : 0),
      marginLeft: 44,
      marginRight: 14,
      marginTop: 6,
      marginBottom: last ? 40 : 4,
      style: { background: 'transparent', fontFamily: 'inherit', fontSize: fit ? '15px' : '12px' },
      x: { domain, axis: last ? 'bottom' : null, label: '時刻 (ms)', labelAnchor: 'center', labelArrow: 'none' },
      y: { domain: range, ticks: height >= 40 ? [-60, 0] : [], tickSize: 3, label: null },
      marks: [Plot.ruleX(rules, { stroke: PALETTE.line, strokeWidth: 1 }), Plot.line(soma, { x: 'x', y: 'y', stroke: row.color, strokeWidth: 1.2 }), Plot.dot(calcium, { x: 'x', y: 'y', symbol: 'triangle', rotate: 180, r: 4, fill: CALCIUM })],
    });
  }
</script>

{#if typeof replies === 'string'}
  <p class="caution">{replies}</p>
{:else if replies}
  {@const all = replies}
  {#if dendrite}<p class="legend"><span style:color={CALCIUM}>▼</span> 樹状突起（尖端側 0.6λ）の Ca スパイク</p>{/if}
  <div class="grid" style:grid-template-columns="{conditions.length > 1 ? label + ' ' : ''}1fr">
    {#each conditions as condition, c (condition.label)}
      {#if conditions.length > 1}<div class="condition">{condition.label}</div>{/if}
      <div class="traces">
        {#each rows as row (row.label)}
          {@const draw = (size: Size) => trace(size, all[condition.input]!, condition.point, row, c === conditions.length - 1 && row === rows.at(-1))}
          <div class="row" style:grid-template-columns="{name} 1fr">
            <span class="name" style:color={row.color}>{row.label}</span>
            {#if fit}
              <div {@attach fitted(draw, fit, height)}></div>
            {:else}
              <div style:--plot-height={height} {@attach plot(draw)}></div>
            {/if}
          </div>
        {/each}
      </div>
    {/each}
  </div>
{:else}
  <p class="note">読み込み中</p>
{/if}

<style>
  .grid {
    display: grid;
    column-gap: 1em;
    row-gap: 0.8em;
    align-items: center;
  }
  .condition {
    font-weight: bold;
  }
  .row {
    display: grid;
    grid-template-columns: 6em 1fr;
    align-items: center;
  }
  .name {
    font-size: 0.9em;
  }
  .legend {
    margin: 0 0 0.3em;
  }
</style>
