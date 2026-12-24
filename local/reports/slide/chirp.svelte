<!--
  研究報告のスライド（../slide.svx）の、周波数を上げていく電流（チャープ）への応答の図。上から注入電流、元のモデル、KAM、KAM + NN の膜電位を、同じ時間軸で並べる。
  薄い帯は、元のモデルの発火の間隔が一番長い区間（チャープの途中で発火が止まる所）。値は API（実験 claims）から読む。
-->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { InputsReply } from '../../../shared/api/inputs.ts';
  import { ask } from '../../lib/app/api.ts';
  import { fitted, type Size } from '../../lib/draw/plot.ts';
  import { PALETTE, SERIES } from 'svx-kit/palette';

  type Point = { x: number; y: number };
  type Panel = { label: string; points: Point[]; color: string; domain: [number, number]; ticks: number[]; height: number };
  const ROWS = [
    { model: null, label: '元のモデル', color: SERIES[0]! },
    { model: 'kam', label: 'KAM', color: SERIES[1]! },
    { model: 'network', label: 'KAM + NN', color: SERIES[2]! },
  ];
  /** 図を描く幅 [px]。置いた幅まで SVG ごと引き伸ばす。 */
  const WIDTH = 640;

  let reply = $state.raw<InputsReply | string>();
  $effect(() => {
    ask('inputs', { experiment: 'claims', input: 'chirp', comp: 'soma', models: ['kam', 'network'], window: [0, 2000] }).then(
      r => (reply = r),
      e => (reply = String(e)),
    );
  });

  /** 発火（0 mV を上向きに越えた時刻）の間隔が一番長い区間。 */
  function pause(points: Point[]): [number, number] {
    const times = points.filter((p, i) => i > 0 && points[i - 1]!.y < 0 && p.y >= 0).map(p => p.x);
    let longest: [number, number] = [0, 0];
    for (let i = 1; i < times.length; i++) if (times[i]! - times[i - 1]! > longest[1] - longest[0]) longest = [times[i - 1]!, times[i]!];
    return longest;
  }

  function panelsOf(r: InputsReply): Panel[] {
    const { current, voltages } = r.points[0]!;
    return [
      { label: '電流 (μA/cm²)', points: current, color: PALETTE.neutral, domain: [0, 30], ticks: [0, 30], height: 42 },
      ...ROWS.map(row => ({ label: row.label, points: voltages.find(v => v.model === row.model)?.points ?? [], color: row.color, domain: [-85, 55] as [number, number], ticks: [-60, 0], height: 54 })),
    ];
  }

  function chart({ width }: Size, panel: Panel, band: [number, number], last: boolean): Element {
    return Plot.plot({
      width,
      height: panel.height + (last ? 34 : 0),
      marginLeft: 122,
      marginRight: 26,
      marginTop: 5,
      marginBottom: last ? 38 : 4,
      style: { background: 'transparent', fontFamily: 'inherit', fontSize: '14px' },
      x: { domain: [0, 2000], axis: last ? 'bottom' : null, ticks: 5, label: '時刻 (ms)', labelAnchor: 'center', labelArrow: 'none' },
      y: { domain: panel.domain, ticks: panel.ticks, tickSize: 3, label: null },
      marks: [Plot.rectX([band], { x1: d => d[0], x2: d => d[1], fill: PALETTE.green, fillOpacity: 0.15 }), Plot.line(panel.points, { x: 'x', y: 'y', stroke: panel.color, strokeWidth: 1.2 }), Plot.text([panel.label], { frameAnchor: 'left', dx: -120, fill: panel.color, textAnchor: 'start' })],
    });
  }
</script>

{#if typeof reply === 'string'}
  <p>（図を読めない：{reply}）</p>
{:else if reply}
  {@const panels = panelsOf(reply)}
  {@const band = pause(panels[1]!.points)}
  <div>
    {#each panels as panel, i (panel.label)}
      <div {@attach fitted(size => chart(size, panel, band, i === panels.length - 1), WIDTH, 60)}></div>
    {/each}
  </div>
{:else}
  <p>（図を読んでいる）</p>
{/if}
