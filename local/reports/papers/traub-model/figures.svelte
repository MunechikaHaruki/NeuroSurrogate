<!--
  スライド traub-model（../traub-model.svx）が置く図。図の名前 name とキャプション caption（`$…$` は数式）を受け、図とその下のキャプションを描く。計算は model.ts。
  字はスライドの本文より一段小さい TEXT [cqw] にそろえる。Plot の図は決まった幅で描いて viewBox で置いた幅に縮めるので、描く字の大きさを fontOf で逆算しておく。
  currents は式(2)・表1・表2 を電流ごとの行にまとめ、ゲートの時定数の範囲を対数の軸に並べる。structure は原典の図1（区画の列と密度）を縦に置き直したもの。
  burst は図7、modes は図8・図9 を、原典の式と表からこの実装（model.ts の simulate）で計算して描く。
-->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import { PALETTE } from '../../../lib/draw/palette.ts';
  import { math, texText } from '../../../lib/draw/tex.ts';
  import { CHI_TAU, DENSITY, Q_TAU, SOMA, crossings, simulate, tauRange, type Gate } from './model.ts';

  /** merged を渡すと structure で、ゲートをまとめる区画（0 始まり）とまとめるゲートを MERGED の色で示す（研究報告のスライドが使う）。 */
  let {
    name,
    caption,
    merged,
  }: { name: 'currents' | 'structure' | 'burst' | 'modes'; caption: string; merged?: { compartments: number[]; gates: string[] } } = $props();
  /** まとめる区画とゲートの色（研究報告のスライドの青）。 */
  const MERGED = '#3333b3';

  /** 図の中の字の大きさ [cqw]。本文は 2.4cqw。 */
  const TEXT = 2.1;

  /** Plot の図を、置いた幅いっぱいに縮めて置ける形にする。 */
  function fit(svg: Element): Element {
    svg.setAttribute('viewBox', `0 0 ${svg.getAttribute('width')} ${svg.getAttribute('height')}`);
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    (svg as SVGElement).style.width = '100%';
    (svg as SVGElement).style.height = 'auto';
    (svg as SVGElement).style.display = 'block';
    return svg;
  }
  /** 幅 width [px] で描いて shown [cqw] に置くとき、字が TEXT [cqw] になる大きさ [px]。 */
  const fontOf = (width: number, shown: number) => Math.round((width * TEXT) / shown);
  /** 要素に、作った図を 1 度だけ置く。 */
  const place = (draw: () => Element) => (node: HTMLElement) => {
    node.replaceChildren(draw());
  };

  // ---- 電流の式とゲートの時定数（式(2)・表1・表2）----
  /** 電流ごとの色。 */
  const COLOR = { Na: PALETTE.ink, Ca: PALETTE.rust, DR: PALETTE.green, A: PALETTE.violet, C: '#8a7f3b', AHP: '#a3496b', chi: PALETTE.subtle };
  type Bar = { label: string; range: [number, number]; open: boolean };
  /** ゲートの時定数の範囲と、開く（活性化）か閉じる（不活性化）か。 */
  const gateBar = (gate: Gate, open: boolean): Bar => ({ label: gate, range: tauRange(gate), open });
  const CURRENT_ROWS: { name: string; formula: string; color: string; bars: Bar[] }[] = [
    { name: 'Na', formula: String.raw`\bar g_\text{Na}\,m^2h\,(V-E_\text{Na})`, color: COLOR.Na, bars: [gateBar('m', true), gateBar('h', false)] },
    { name: 'Ca', formula: String.raw`\bar g_\text{Ca}\,s^2r\,(V-E_\text{Ca})`, color: COLOR.Ca, bars: [gateBar('s', true), gateBar('r', false)] },
    { name: 'K(DR) 遅延整流', formula: String.raw`\bar g_\text{DR}\,n\,(V-E_\text{K})`, color: COLOR.DR, bars: [gateBar('n', true)] },
    { name: 'K(A) 一過性', formula: String.raw`\bar g_\text{A}\,ab\,(V-E_\text{K})`, color: COLOR.A, bars: [gateBar('a', true), gateBar('b', false)] },
    { name: 'K(C) Ca 依存', formula: String.raw`\bar g_\text{C}\,c\,\min(1,\chi/250)\,(V-E_\text{K})`, color: COLOR.C, bars: [gateBar('c', true)] },
    { name: 'K(AHP) 後過分極', formula: String.raw`\bar g_\text{AHP}\,q\,(V-E_\text{K})`, color: COLOR.AHP, bars: [{ label: 'q', range: Q_TAU, open: true }] },
    { name: 'Ca 濃度', formula: String.raw`\dot\chi=-\phi I_\text{Ca}-0.075\,\chi`, color: COLOR.chi, bars: [{ label: 'χ', range: [CHI_TAU, CHI_TAU], open: true }] },
  ];
  /** 時定数の対数の軸 [ms]。 */
  const TAU_AXIS: [number, number] = [0.01, 3000];
  const TAU_TICKS = [0.01, 0.1, 1, 10, 100, 1000];
  /** 時定数 τ [ms] の、軸の上の位置 [%]。 */
  const at = (tau: number) => (100 * Math.log10(tau / TAU_AXIS[0])) / Math.log10(TAU_AXIS[1] / TAU_AXIS[0]);

  // ---- 区画と密度（図1・表3）----
  /** 密度の列。DENSITY の行と同じ並び（Na, Ca, DR, A, AHP, C）で、K の 4 つは見出しをまとめる。 */
  const COLUMNS = ['Na', 'Ca', 'DR', 'A', 'AHP', 'C'];
  /** 列ごとの電流に掛かるゲートの積（式(2)・表1）。見出しの下の段に置く。 */
  const GATES = ['m²h', 's²r', 'n', 'ab', 'q', 'c'];
  /** 図の座標（viewBox）。幅 W が置いた幅 STRUCTURE_SHOWN [cqw] にあたる。 */
  const STRUCTURE_SHOWN = 38;
  const W = 500;
  const U = W / STRUCTURE_SHOWN; // 1cqw にあたる座標
  const FONT = TEXT * U;
  const TOP = 3.7 * FONT;
  const ROW = 1.3 * U;
  const H = TOP + 19 * ROW + 2.2 * FONT;
  const STRIP_X = 142;
  const COLUMN_X = 182;
  const COLUMN_W = (W - COLUMN_X) / COLUMNS.length;
  /** 密度の棒の長さの目盛り：この幅が 30 mS/cm²。 */
  const BAR_FULL = COLUMN_W - 8;
  /** 区画の行の上端（区画 19 が上、1 が下。k は 0 始まり）。 */
  const rowY = (k: number) => TOP + (18 - k) * ROW;
  /** 区画の円柱の半幅（半径 2.42・4.23・2.89 µm に比例）。 */
  const halfWidth = (k: number) => (k < SOMA ? 2.42 : k === SOMA ? 4.23 : 2.89) * 4;

  // ---- バーストの中の各区画（図7）と、注入の強さと発火の様式（図8・図9）----
  /** 原典の図の区画：細胞体（9）と、細胞体から尖端側へ 0.6λ の区画（15）。添字は 0 始まり。 */
  const DENDRITE = 14;
  const SOMA_COLOR = PALETTE.ink;
  const DENDRITE_COLOR = PALETTE.rust;
  /** 細胞体へ 0.3 nA を入れた最初の 80 ms（図7）。 */
  const BURST_LENGTH = 80;
  const burst = simulate({ compartment: SOMA, current: 0.3 }, BURST_LENGTH);
  const BURST = { width: 620, shown: 50 };
  /** 図7 の段：上から膜電位、Ca のコンダクタンスの因子 s²r、AHP のゲート q。marks は出来事の番号の位置。 */
  const BURST_ROWS: { label: string; height: number; domain: [number, number]; ticks: number[]; values: (k: number) => number[]; marks: { x: number; y: number; text: string }[] }[] = [
    {
      label: 'V (mV)',
      height: 150,
      domain: [-75, 50],
      ticks: [-60, 0],
      values: k => burst.v[k],
      marks: [
        { x: 9, y: 10, text: '①' },
        { x: 27, y: 38, text: '②' },
        { x: 46, y: -10, text: '③' },
      ],
    },
    { label: 's²r', height: 78, domain: [0, 1], ticks: [0, 1], values: k => burst.s2r[k], marks: [] },
    { label: 'q', height: 78, domain: [0, 0.25], ticks: [0, 0.2], values: k => burst.q[k], marks: [{ x: 66, y: 0.15, text: '④' }] },
  ];

  /** 図7 の段を縦に並べる。区画は細胞体と尖端 0.6λ の 2 本で、横軸は時刻。 */
  function burstRows(): Element {
    const font = fontOf(BURST.width, BURST.shown);
    const box = document.createElement('div');
    BURST_ROWS.forEach((row, i) => {
      const last = i === BURST_ROWS.length - 1;
      const marks: Plot.Markish[] = [Plot.frame({ stroke: PALETTE.line })];
      for (const [k, color] of [
        [DENDRITE, DENDRITE_COLOR],
        [SOMA, SOMA_COLOR],
      ] as const) {
        const points = burst.time.map((t, j) => ({ x: t, y: row.values(k)[j] }));
        marks.push(Plot.line(points, { x: 'x', y: 'y', stroke: color, strokeWidth: 2.5 }));
      }
      marks.push(Plot.text(row.marks, { x: 'x', y: 'y', text: 'text', fontSize: 1.25 * font, fill: PALETTE.ink }));
      box.append(
        fit(
          Plot.plot({
            width: BURST.width,
            height: row.height + (last ? 2.6 * font : 0),
            marginLeft: 4.6 * font,
            marginRight: 0.6 * font,
            marginTop: 0.4 * font,
            marginBottom: last ? 2.6 * font : 0.4 * font,
            style: { fontSize: `${font}px`, background: 'transparent', fontFamily: 'inherit' },
            x: { domain: [0, BURST_LENGTH], ticks: [0, 20, 40, 60, 80], axis: last ? 'bottom' : null, label: '時刻 (ms)', labelAnchor: 'center', labelArrow: 'none', labelOffset: 2.4 * font, tickSize: 0, tickPadding: 8 },
            y: { domain: row.domain, ticks: row.ticks, label: row.label, labelAnchor: 'center', labelArrow: 'none', labelOffset: 4.3 * font, tickSize: 0, tickPadding: 8 },
            marks,
          }),
        ),
      );
    });
    return box;
  }

  /** 図8・図9 の行：注入する区画と電流と、原典が名付けた発火の様式とその仕組み（原典 p.644 と図9 の説明）。 */
  const MODES = [
    { place: '細胞体', current: 0.1, compartment: SOMA, mode: 'バーストの繰り返し', why: 'AHP が薄れると発火し、樹状突起で Ca スパイク' },
    { place: '細胞体', current: 0.3, compartment: SOMA, mode: 'バーストと短い列の混在', why: '短い列は Ca スパイクを伴わず、AHP が小さい' },
    { place: '細胞体', current: 0.5, compartment: SOMA, mode: '単発の繰り返し', why: '樹状突起は AHP と K(C) の分流で Ca スパイクに至らない' },
    { place: '樹状突起', current: 1.5, compartment: DENDRITE, mode: '短いバースト（予言）', why: '樹状突起が分流に勝ち、Ca スパイクを繰り返す' },
  ];
  const MODES_LENGTH = 2000;
  const MODES_PLOT = { width: 760, shown: 36, height: 100 };
  const modeRecords = MODES.map(m => simulate({ compartment: m.compartment, current: m.current }, MODES_LENGTH));

  /** 1 行ぶんの細胞体の膜電位と、尖端側 0.6λ の Ca スパイクの時刻（▼）。最後の行だけ時刻の軸を描き、最初の行に 50 mV の目盛りを添える。 */
  function modeRow(i: number): Element {
    const font = fontOf(MODES_PLOT.width, MODES_PLOT.shown);
    const record = modeRecords[i];
    const last = i === MODES.length - 1;
    const points = record.time.map((t, j) => ({ x: t, y: record.v[SOMA][j] }));
    const calcium = crossings(record, DENDRITE).map(t => ({ x: t, y: 58 }));
    const marks: Plot.Markish[] = [Plot.line(points, { x: 'x', y: 'y', stroke: SOMA_COLOR, strokeWidth: 1.6 }), Plot.dot(calcium, { x: 'x', y: 'y', symbol: 'triangle', rotate: 180, r: 0.42 * font, fill: DENDRITE_COLOR })];
    if (i === 0) {
      marks.push(Plot.ruleX([MODES_LENGTH + 50], { y1: -30, y2: 20, stroke: PALETTE.ink, strokeWidth: 3 }), Plot.text([{ x: MODES_LENGTH + 80, y: -5 }], { x: 'x', y: 'y', text: () => '50 mV', textAnchor: 'start' }));
    }
    return fit(
      Plot.plot({
        width: MODES_PLOT.width,
        height: MODES_PLOT.height + (last ? 2.6 * font : 0),
        marginLeft: 4,
        marginRight: 4.4 * font,
        marginTop: 4,
        marginBottom: last ? 2.6 * font : 4,
        style: { fontSize: `${font}px`, background: 'transparent', fontFamily: 'inherit', overflow: 'visible' },
        x: { domain: [0, MODES_LENGTH], ticks: [0, 1000, 2000], axis: last ? 'bottom' : null, label: '時刻 (ms)', labelAnchor: 'center', labelArrow: 'none', labelOffset: 2.4 * font, tickSize: 0, tickPadding: 8 },
        y: { domain: [-80, 66], axis: null },
        marks,
      }),
    );
  }
</script>

{#snippet swatch(color: string)}
  <svg viewBox="0 0 30 10" class="swatch" aria-hidden="true"><line x1="0" y1="5" x2="30" y2="5" stroke={color} stroke-width="3" /></svg>
{/snippet}

{#snippet currents()}
  <div class="currents">
    <span class="head">電流</span>
    <span class="head">式</span>
    <span class="head axis-head">ゲートの時定数の範囲 τ (ms)</span>
    {#each CURRENT_ROWS as row (row.name)}
      <span class="name">{row.name}</span>
      <span class="formula">{@html math(row.formula)}</span>
      <span class="lane">
        {#each TAU_TICKS as t (t)}<span class="grid" style="left: {at(t)}%"></span>{/each}
        {#each row.bars as bar, j (bar.label)}
          <span class="bar" style="left: {at(bar.range[0])}%; width: max({at(bar.range[1]) - at(bar.range[0])}%, 0.5cqw); top: {row.bars.length === 1 ? 1.15 : 0.35 + j * 1.6}cqw; background: {row.color}; opacity: {bar.open ? 1 : 0.4}"></span>
          <span class="bar-label" style="left: calc({at(bar.range[1])}% + 0.9cqw); top: {row.bars.length === 1 ? 0.45 : -0.35 + j * 1.6}cqw">{bar.label}</span>
        {/each}
      </span>
    {/each}
    <span></span>
    <span></span>
    <span class="ticks">
      {#each TAU_TICKS as t (t)}<span class="tick" style="left: {at(t)}%">{t}</span>{/each}
    </span>
  </div>
{/snippet}

{#snippet structure()}
  <svg viewBox="0 0 {W} {H}" style="width: {STRUCTURE_SHOWN}cqw; display: block" role="img" aria-label="19 コンパートメントの列と、コンパートメントごとの最大コンダクタンス">
    <g font-size={FONT} fill={PALETTE.ink}>
      <!-- 見出し：K の 4 つはまとめる -->
      <text x={COLUMN_X + COLUMN_W * 0.5} y={TOP - 2.5 * FONT} text-anchor="middle">Na</text>
      <text x={COLUMN_X + COLUMN_W * 1.5} y={TOP - 2.5 * FONT} text-anchor="middle">Ca</text>
      <text x={COLUMN_X + COLUMN_W * 4} y={TOP - 2.5 * FONT} text-anchor="middle">K</text>
      <line x1={COLUMN_X + COLUMN_W * 2 + 6} x2={COLUMN_X + COLUMN_W * 6 - 6} y1={TOP - 2.25 * FONT} y2={TOP - 2.25 * FONT} stroke={PALETTE.ink} stroke-width="1.5" />
      {#each COLUMNS.slice(2) as column, j (column)}
        <text x={COLUMN_X + COLUMN_W * (j + 2.5)} y={TOP - 1.35 * FONT} text-anchor="middle">{column}</text>
      {/each}
      <!-- 見出しの下の段：その電流に掛かるゲート -->
      {#each GATES as gates, j (gates)}
        <text x={COLUMN_X + COLUMN_W * (j + 0.5)} y={TOP - 0.25 * FONT} text-anchor="middle" font-style="italic"
          >{#each [...gates] as ch, c (c)}<tspan fill={merged?.gates.includes(ch) ? MERGED : undefined} font-weight={merged?.gates.includes(ch) ? 'bold' : undefined}>{ch}</tspan>{/each}</text
        >
      {/each}
      <!-- 細胞体の行の地 -->
      <rect x={STRIP_X - 26} y={rowY(SOMA)} width={W - STRIP_X + 26} height={ROW} fill={PALETTE.line} opacity="0.6" />
      <!-- 区画の列：円柱を横から見た長方形、幅は半径に比例 -->
      {#each Array.from({ length: 19 }, (_, k) => k) as k (k)}
        <rect x={STRIP_X - halfWidth(k)} y={rowY(k) + 1.5} width={2 * halfWidth(k)} height={ROW - 3} fill={merged?.compartments.includes(k) ? MERGED : 'white'} stroke={PALETTE.ink} stroke-width="1.5" />
        {#each COLUMNS as column, j (column)}
          {#if DENSITY[j][k] > 0}
            <rect x={COLUMN_X + COLUMN_W * j + 4} y={rowY(k) + 3} width={Math.max((DENSITY[j][k] / 30) * BAR_FULL, 2)} height={ROW - 6} fill={PALETTE.green} />
          {/if}
        {/each}
      {/each}
      <!-- 区画の番号と部分の名前 -->
      <text x={STRIP_X - 24} y={rowY(18) + ROW - 1} text-anchor="end">19</text>
      <text x={STRIP_X - 24} y={rowY(SOMA) + ROW - 1} text-anchor="end">9</text>
      <text x={STRIP_X - 24} y={rowY(0) + ROW - 1} text-anchor="end">1</text>
      <text x="0" y={(rowY(14) + rowY(13)) / 2 + 0.35 * FONT}>尖端側</text>
      <text x="0" y={rowY(SOMA) + ROW - 1}>細胞体</text>
      <text x="0" y={(rowY(4) + rowY(3)) / 2 + 0.35 * FONT}>基底側</text>
      <!-- 棒の目盛り -->
      <line x1={COLUMN_X + 4} x2={COLUMN_X + 4 + BAR_FULL / 3} y1={TOP + 19 * ROW + 0.9 * FONT} y2={TOP + 19 * ROW + 0.9 * FONT} stroke={PALETTE.green} stroke-width="6" />
      <text x={COLUMN_X + 10 + BAR_FULL / 3} y={TOP + 19 * ROW + 1.25 * FONT}>10 mS/cm²</text>
    </g>
  </svg>
{/snippet}

{#snippet burstFigure()}
  <div class="legend">
    <span class="legend-item">{@render swatch(SOMA_COLOR)}細胞体（コンパートメント 9）</span>
    <span class="legend-item">{@render swatch(DENDRITE_COLOR)}尖端側 0.6λ（コンパートメント 15）</span>
  </div>
  <div style="width: {BURST.shown}cqw" {@attach place(burstRows)}></div>
{/snippet}

{#snippet modes()}
  <div class="modes">
    <span class="head">注入</span>
    <span class="head">細胞体の膜電位　<span style="color: {DENDRITE_COLOR}">▼</span> 尖端側 0.6λ の Ca スパイク</span>
    <span class="head">発火の様式と仕組み</span>
    {#each MODES as m, i (`${m.place}${m.current}`)}
      <span class="mode-label">{m.place}へ<br />{m.current} nA</span>
      <div style="width: {MODES_PLOT.shown}cqw" {@attach place(() => modeRow(i))}></div>
      <span class="mode-text">{m.mode}<br /><span class="why">{m.why}</span></span>
    {/each}
  </div>
{/snippet}

<figure class="figure">
  {#if name === 'currents'}{@render currents()}{:else if name === 'structure'}{@render structure()}{:else if name === 'burst'}{@render burstFigure()}{:else if name === 'modes'}{@render modes()}{/if}
  <figcaption>{@html texText(caption)}</figcaption>
</figure>

<style>
  .figure {
    margin: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6cqw;
    font-size: 2.1cqw;
    line-height: 1.3;
  }
  figcaption {
    text-align: center;
  }
  /* 電流の式と時定数：電流ごとに 1 行、右の列は対数の軸 */
  .currents {
    display: grid;
    grid-template-columns: auto auto 40cqw;
    grid-auto-rows: 3.1cqw;
    column-gap: 2cqw;
    align-items: center;
    width: 100%;
  }
  .currents .head {
    align-self: end;
  }
  .axis-head {
    text-align: center;
  }
  .name {
    white-space: nowrap;
  }
  .formula {
    white-space: nowrap;
  }
  .lane,
  .ticks {
    position: relative;
    height: 100%;
  }
  .grid {
    position: absolute;
    top: 0;
    bottom: 0;
    border-left: 0.08cqw solid #dce1d8;
  }
  .bar {
    position: absolute;
    height: 1.2cqw;
    border-radius: 0.2cqw;
  }
  .bar-label {
    position: absolute;
    line-height: 2.1cqw;
  }
  .tick {
    position: absolute;
    top: 0.3cqw;
    transform: translateX(-50%);
  }
  .legend {
    font-size: 2.1cqw;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    column-gap: 2.2cqw;
  }
  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 0.5cqw;
  }
  .swatch {
    width: 3cqw;
    height: 1cqw;
  }
  /* 発火の様式：注入ごとに 1 行 */
  .modes {
    display: grid;
    grid-template-columns: auto auto 1fr;
    align-items: center;
    column-gap: 1.6cqw;
    row-gap: 0.8cqw;
  }
  .mode-label {
    text-align: right;
    white-space: nowrap;
  }
</style>
