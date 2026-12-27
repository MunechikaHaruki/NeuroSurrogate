<!-- 発火の数え方を、実際の波形の上で見せる図。元のモデルの発火の前後の許容幅を帯にし、KAM + NN の発火が帯に入れば一致とする。線と幅は宣言の数え方から、波形は API の inputs から読む。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import { PALETTE, SERIES } from 'svx-kit/palette';
  import type { Point } from '../../../../../shared/api/common.ts';
  import type { InputsReply } from '../../../../../shared/api/inputs.ts';
  import { ask } from '../../../../lib/app/api.ts';
  import { fitted, type Size } from '../../../../lib/draw/plot.ts';
  import { experiment } from '../../blocks/context.ts';

  const MODEL = 'network';
  /** 一致と外れが両方ある区間 [ms]。 */
  const WINDOW: [number, number] = [1055, 1155];

  const opened = experiment();
  const { spikeLine, coincidenceWindow } = opened.measures;

  let reply = $state.raw<InputsReply | string>();
  $effect(() => {
    ask('inputs', { experiment: opened.view.id, input: 'kistler', comp: 'soma', models: [MODEL], window: WINDOW }).then(
      r => (reply = r),
      e => (reply = String(e)),
    );
  });

  /** 区間の中で、膜電位が発火の線を上向きに越えた時刻 [ms]。 */
  function spikes(points: Point[]): number[] {
    const times: number[] = [];
    for (let i = 1; i < points.length; i++) {
      if (points[i - 1]!.y < spikeLine && points[i]!.y >= spikeLine) times.push(points[i]!.x);
    }
    return times;
  }

  function chart({ width, height }: Size, points: Point[], color: string, bands: number[], marks: { time: number; hit: boolean }[], last: boolean): Element {
    return Plot.plot({
      width,
      height,
      marginLeft: 44,
      marginRight: 8,
      marginTop: 18,
      marginBottom: last ? 24 : 6,
      style: { background: 'transparent', fontFamily: 'inherit', fontSize: '14px' },
      x: { domain: WINDOW, axis: last ? 'bottom' : null, ticks: 5, tickFormat: (t: number) => `${t} ms`, label: null },
      y: { domain: [-80, 45], ticks: [-60, spikeLine, 40], tickSize: 3, label: null },
      marks: [
        Plot.rectX(bands, { x1: t => t - coincidenceWindow, x2: t => t + coincidenceWindow, fill: PALETTE.green, fillOpacity: 0.22 }),
        Plot.ruleY([spikeLine], { stroke: PALETTE.neutral, strokeDasharray: '4 3' }),
        Plot.line(points, { x: 'x', y: 'y', stroke: color, strokeWidth: 1.6, clip: true }),
        Plot.dot(marks, { x: 'time', y: spikeLine, r: 4, fill: m => (m.hit ? PALETTE.green : PALETTE.rust) }),
        Plot.text(marks, { x: 'time', frameAnchor: 'top', dy: -16, text: m => (m.hit ? '一致' : '外れ'), fill: m => (m.hit ? PALETTE.green : PALETTE.rust), fontWeight: 700 }),
      ],
    });
  }

  /** 発火ごとに、相手の発火が許容幅の中にあるか。 */
  const judged = (own: number[], other: number[]) => own.map(time => ({ time, hit: other.some(t => Math.abs(t - time) <= coincidenceWindow) }));
</script>

{#if typeof reply === 'string'}
  <p>（図を読めない：{reply}）</p>
{:else if reply}
  {@const line = (model: string | null) => (reply as InputsReply).points[0]!.voltages.find(v => v.model === model)!.points}
  {@const original = spikes(line(null))}
  {@const replaced = spikes(line(MODEL))}
  <div class="rows">
    <b style:color={SERIES[0]}>元のモデル</b>
    <div {@attach fitted(size => chart(size, line(null), SERIES[0]!, original, judged(original, replaced), false), 620, 118)}></div>
    <b style:color={SERIES[2]}>KAM + NN</b>
    <div {@attach fitted(size => chart(size, line(MODEL), SERIES[2]!, original, judged(replaced, original), true), 620, 136)}></div>
  </div>
  <p class="note">膜電位が {spikeLine} mV（破線）を上向きに越えたら 1 発。元の発火の ±{coincidenceWindow} ms（緑の帯）に入れば一致。</p>
{:else}
  <p>（図を読んでいる）</p>
{/if}

<style>
  .rows {
    display: grid;
    grid-template-columns: 13cqw minmax(0, 1fr);
    align-items: center;
    font-size: 2.1cqw;
  }
  .note {
    margin: 0.5cqw 0 0;
    font-size: 2cqw;
  }
</style>
