<!--
  研究報告のスライド（./index.svx）の、周波数を上げていく電流（チャープ）への応答の図。上から注入電流、元のモデル、KAM、KAM + NN の膜電位を、同じ時間軸で並べる。
  薄い帯は、そのモデルの発火の間隔が一番長い区間（チャープの途中で発火が止まる所）で、右に区間の時刻と一致率 Γ を書く。値は API（実験 claims）から読む。
-->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { InputsReply } from '../../../shared/api/inputs.ts';
  import type { Measures } from '../../../shared/api/measures.ts';
  import { ask } from '../../lib/app/api.ts';
  import { fitted, type Size } from '../../lib/draw/plot.ts';
  import { PALETTE, SERIES } from 'svx-kit/palette';

  type Point = { x: number; y: number };
  type Panel = { label: string; points: Point[]; color: string; domain: [number, number]; ticks: number[]; height: number; pause?: [number, number]; gamma?: number };
  const ROWS = [
    { model: null, label: '元のモデル', color: SERIES[0]! },
    { model: 'kam', label: 'KAM', color: SERIES[1]! },
    { model: 'network', label: 'KAM + NN', color: SERIES[2]! },
  ];
  /** 図を描く幅 [px]。置いた幅まで SVG ごと引き伸ばす。 */
  const WIDTH = 400;

  let reply = $state.raw<InputsReply | string>();
  let measures = $state.raw<Measures>();
  $effect(() => {
    ask('measures', {}).then(
      m => (measures = m),
      e => (reply = String(e)),
    );
    ask('inputs', { experiment: 'claims', input: 'chirp', comp: 'soma', models: ['kam', 'network'], window: [0, 2000] }).then(
      r => (reply = r),
      e => (reply = String(e)),
    );
  });

  /** 発火（宣言の数え方の線 line [mV] を上向きに越えた時刻）の間隔が一番長い区間。 */
  function pause(points: Point[], line: number): [number, number] {
    const times = points.filter((p, i) => i > 0 && points[i - 1]!.y < line && p.y >= line).map(p => p.x);
    let longest: [number, number] = [0, 0];
    for (let i = 1; i < times.length; i++) if (times[i]! - times[i - 1]! > longest[1] - longest[0]) longest = [times[i - 1]!, times[i]!];
    return longest;
  }

  function panelsOf(r: InputsReply, { spikeLine }: Measures): Panel[] {
    const { current, voltages } = r.points[0]!;
    return [
      { label: '電流（μA/cm²）', points: current, color: PALETTE.neutral, domain: [0, 30], ticks: [0, 30], height: 36 },
      ...ROWS.map(row => {
        const points = voltages.find(v => v.model === row.model)?.points ?? [];
        const gamma = row.model === null ? undefined : (r.crossings[row.model]?.[0]?.gamma?.value ?? NaN);
        return { label: row.label, points, color: row.color, domain: [-85, 55] as [number, number], ticks: [-60, 0], height: 46, pause: pause(points, spikeLine), gamma };
      }),
    ];
  }

  function chart({ width }: Size, panel: Panel, last: boolean): Element {
    return Plot.plot({
      width,
      height: panel.height + (last ? 36 : 0),
      marginLeft: 36,
      marginRight: 16,
      marginTop: 5,
      marginBottom: last ? 40 : 4,
      style: { background: 'transparent', fontFamily: 'inherit', fontSize: '14px' },
      x: { domain: [0, 2000], axis: last ? 'bottom' : null, ticks: [0, 500, 1000, 1500], label: '時刻 (ms)', labelAnchor: 'center', labelArrow: 'none' },
      y: { domain: panel.domain, ticks: panel.ticks, tickSize: 3, label: null },
      marks: [Plot.rectX(panel.pause ? [panel.pause] : [], { x1: d => d[0], x2: d => d[1], fill: PALETTE.green, fillOpacity: 0.15 }), Plot.line(panel.points, { x: 'x', y: 'y', stroke: panel.color, strokeWidth: 1.2 })],
    });
  }
</script>

{#if typeof reply === 'string'}
  <p>（図を読めない：{reply}）</p>
{:else if reply && measures}
  {@const panels = panelsOf(reply, measures)}
  <div class="grid">
    {#each panels as panel, i (panel.label)}
      <span class="name" style:color={panel.color}>{panel.label}</span>
      <div {@attach fitted(size => chart(size, panel, i === panels.length - 1), WIDTH, 60)}></div>
      {#if panel.pause}
        <span style:color={panel.color}>{panel.pause[0].toFixed(0)}〜{panel.pause[1].toFixed(0)} ms</span>
        <span style:color={panel.color}>{panel.gamma === undefined ? '—' : panel.gamma.toFixed(2)}</span>
      {:else}
        <span class="head">止まる区間</span><span class="head">Γ</span>
      {/if}
    {/each}
  </div>
{:else}
  <p>（図を読んでいる）</p>
{/if}

<style>
  .grid {
    display: grid;
    grid-template-columns: 15cqw minmax(0, 1fr) 17cqw 6cqw;
    align-items: start;
    font-size: 2.1cqw;
    text-align: center;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .grid > span {
    padding-top: 1.6cqw;
  }
  .name {
    text-align: left;
  }
  .head {
    font-weight: 700;
  }
</style>
