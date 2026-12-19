<!-- 膜電位で動く 8 つのゲートの、定常値 x̄(V)（kind = steady）か時定数 τ(V) = 1/k（kind = tau、対数軸）の曲線（計算は traub.ts）。
  KAM の条件 ①（定常値を電圧に読み替える）と ③（速さがそろう）を見せる。 -->
<script lang="ts">
  import { plot } from '../../../lib/draw/plot.ts';
  import { lineChart } from '../../../lib/draw/charts.ts';
  import { SERIES } from '../../../lib/draw/palette.ts';
  import { gateNames, rates, speed, steady } from './traub.ts';

  let { kind }: { kind: 'steady' | 'tau' } = $props();

  /** 横軸の膜電位（mV）。 */
  const voltages: number[] = [];
  for (let v = -100; v <= 40; v += 0.5) voltages.push(v);

  const traces = $derived(
    gateNames.map((gate, i) => ({
      label: gate,
      color: SERIES[i + 1] ?? SERIES[0],
      points: voltages.map(v => {
        const rate = rates(v)[gate];
        return { x: v, y: kind === 'steady' ? steady(rate) : 1 / speed(rate) };
      }),
    })),
  );
</script>

<div
  {@attach plot(size =>
    lineChart(size, {
      traces,
      xDomain: [-100, 40],
      yDomain: kind === 'steady' ? [0, 1] : [0.01, 1000],
      yScale: kind === 'steady' ? 'linear' : 'log',
      xLabel: '膜電位 V (mV)',
      yLabel: kind === 'steady' ? '定常値 x̄(V)' : '時定数 τ (ms)',
    }),
  )}
></div>
