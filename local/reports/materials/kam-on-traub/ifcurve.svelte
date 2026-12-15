<!-- スライド kam-on-traub（../kam-on-traub.svx）の i-f カーブの図。Traub の単一区画に一定の電流を入れ続けた発火の頻度を、元のモデルと KAM の群分けごとに重ねる。
  計算はせず、隣の ifcurve.json（作り方は ifcurve.ts）を描くだけ。 -->
<script lang="ts">
  import { plot } from '../../../lib/draw/plot.ts';
  import { lineChart } from '../../../lib/draw/charts.ts';
  import { PALETTE, SERIES } from '../../../lib/draw/palette.ts';
  import type { IfCurves } from './ifcurve.ts';
  import values from './ifcurve.json';

  const curves = values as IfCurves;
  /** 線の色。並びは ifcurve.ts の LINES と同じで、先頭の元のモデルだけ実線。 */
  const COLORS = [PALETTE.ink, SERIES[4]!, SERIES[1]!, SERIES[2]!, SERIES[5]!];
  const xs = curves.lines[0]!.points.map(p => p.x);
</script>

<div
  {@attach plot(size =>
    lineChart(size, {
      traces: curves.lines.map((line, i) => ({ label: line.label, points: line.points, color: COLORS[i], dashed: i > 0 })),
      xDomain: [xs[0]!, xs.at(-1)!],
      yDomain: [0, 110],
      xLabel: '一定の電流 (µA/cm²)',
      yLabel: '発火の頻度 (Hz)',
    }),
  )}
></div>
<p class="note">{curves.condition}</p>
