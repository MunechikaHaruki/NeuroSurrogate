<!-- スライド adr（../adr.svx）が置く図。1 枚に収まるよう、行の高さを詰めて描く。値は判断を決めたときの控え（./values.json）を読み、計算する機械には頼まない。
  name で図を選ぶ：compressors（群分けごとの PCA と AE の Γ）、training（細胞の形ごとの、学習データを変えた Γ）、
  pinned（平均 15 の電流での 7 区画の膜電位。PCA + SINDy）。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import { responseChart } from '../../../lib/draw/charts.ts';
  import { PALETTE } from '../../../lib/draw/palette.ts';
  import { axis, plot, PLOT_BASE } from '../../../lib/draw/plot.ts';
  import values from './values.json';

  /** 描く図の名前（../adr.svx の Figures の name）。 */
  let { name }: { name: 'compressors' | 'training' | 'pinned' } = $props();

  /** 点 1 つ。row は行、side は色で分ける二択のどちらか、panel は左右の図。gamma の null は発散。 */
  type Dot = { row: string; side: string; panel: string; gamma: number | null };
  /** 二択を行ごとに並べる図。sides は二択の名前（先が橙、後が緑）、panels は左右の図の名前（1 つなら分けない）。 */
  type Pairs = { dots: Dot[]; rows: string[]; sides: [string, string]; panels: string[] };

  const COLORS = [PALETTE.rust, PALETTE.green];
  /** 発散した点を置く横の位置（Γ の軸の左の外）。 */
  const DIVERGED = -0.2;

  const spikes = new Map(values.spikes.map(s => [s.shape, s.count]));
  /** 細胞の形の行の名前。元のモデルの発火の数を添える。 */
  const shapeRow = (shape: string) => `${shape}（${spikes.get(shape)} 発）`;
  const shapes = values.spikes.map(s => shapeRow(s.shape));

  /** PCA と AE。行は PCA の Γ の高い順で、発散は下。 */
  function compressors(): Pairs {
    const pca = values.compressors.filter(c => c.compressor === 'pca');
    const rows = pca.toSorted((a, b) => (b.gamma ?? -1) - (a.gamma ?? -1)).map(c => c.grouping);
    const dots = values.compressors.map(c => ({ row: c.grouping, side: c.compressor.toUpperCase(), panel: '', gamma: c.gamma }));
    return { dots, rows, sides: ['AE', 'PCA'], panels: [''] };
  }
  function training(): Pairs {
    const dots = values.training.map(t => ({ row: shapeRow(t.shape), side: t.source, panel: t.grouping, gamma: t.gamma }));
    return { dots, rows: shapes, sides: ['soma の単一区画', '19 区画の中の soma'], panels: ['h+n', 'h+n+c'] };
  }
  const pairs = $derived(
    name === 'compressors' ? compressors()
    : training(),
  );

  /** 平均 15 の電流での 7 区画の soma の膜電位（0〜520 ms）を、元のモデルと PCA + SINDy で重ねる。 */
  function pinnedVoltage(width: number): Element {
    const traces = values.closure_voltage.map(v => ({ label: v.model, points: (v.points as [number, number][]).map(([x, y]) => ({ x, y })), color: v.model === '元のモデル' ? PALETTE.ink : PALETTE.rust }));
    return responseChart({ width, height: 170 }, { traces, labels: traces.map(t => t.label), xDomain: [0, 520], yDomain: [-95, 40], xLabel: '時間 (ms)', yLabel: 'V (mV)' });
  }

  /** 左右の図 1 つ。行ごとに二択の点を線で結ぶ。発散は左の外に × で置く。 */
  function pairsChart({ dots, rows, sides }: Pairs, panel: string, width: number): Element {
    const shown = dots.filter(d => d.panel === panel);
    const at = (d: Dot) => d.gamma ?? DIVERGED;
    const color = (d: Dot) => COLORS[sides.indexOf(d.side)]!;
    const alive = shown.filter(d => d.gamma !== null);
    // 二択が両方発散した行では × が重なるので、上下にずらす
    const dead = (side: string) => shown.filter(d => d.gamma === null && d.side === side);
    return Plot.plot({
      ...PLOT_BASE,
      width: Math.max(280, width),
      height: 20 * rows.length + 64,
      marginLeft: Math.max(145, 13 * Math.max(...rows.map(r => r.length))),
      marginTop: shown.length > alive.length ? 30 : 8,
      ariaLabel: `${panel} の Γ`,
      x: { domain: [shown.length > alive.length ? DIVERGED - 0.05 : -0.05, 1.03], ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], ...axis('Γ（1 で発火が一致）'), grid: true },
      y: { type: 'point', domain: rows, label: null, padding: 0.5 },
      marks: [
        Plot.line(shown, { x: at, y: 'row', z: 'row', stroke: PALETTE.neutral, strokeWidth: 1.5, strokeOpacity: 0.6 }),
        Plot.dot(alive, { x: 'gamma', y: 'row', r: 5, fill: color, stroke: PALETTE.paper }),
        ...sides.map((side, i) => Plot.dot(dead(side), { x: at, y: 'row', dy: i === 0 ? -4 : 4, symbol: 'times', r: 4, stroke: color, strokeWidth: 2 })),
        ...(shown.length > alive.length ? [Plot.text(['発散'], { x: () => DIVERGED, frameAnchor: 'top', dy: -14, fill: PALETTE.subtle })] : []),
      ],
    });
  }

</script>

{#if name === 'pinned'}
  <p class="note"><b style:color={PALETTE.rust}>PCA + SINDy</b>（黒は元のモデル）</p>
  <div {@attach plot(({ width }) => pinnedVoltage(width))}></div>
{:else}
  <p class="note">
    {#each pairs.sides as side, i (side)}<span style:color={COLORS[i]} style:margin-right="1.2em">● {side}</span>{/each}
  </p>
  <div style:display="grid" style:grid-template-columns={`repeat(${pairs.panels.length}, minmax(0, 1fr))`}>
    {#each pairs.panels as panel (panel)}
      <div>
        {#if panel}<p class="note" style:margin="0 0 0 145px"><b>{panel}</b></p>{/if}
        <div {@attach plot(({ width }) => pairsChart(pairs, panel, width))}></div>
      </div>
    {/each}
  </div>
{/if}
