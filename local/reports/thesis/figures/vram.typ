// GPU で多数のニューロンを計算するときの VRAM の使い方（修論用）。刻みをまたぐ状態変数を全ニューロンぶん VRAM に置くので、ニューロンが増えると入りきらない。
#import "@preview/fletcher:0.5.8" as fletcher: diagram, edge, node
#import "../drawing.typ": drawing

#let red = rgb("#d62728")
#let row(label, color: black, dash: none) = stack(
  dir: ltr,
  spacing: 1mm,
  box(width: 32mm, height: 5.5mm, align(right + horizon, text(
    fill: color,
    label,
  ))),
  ..($V$, $m$, $h$, $n$, $dots$, $chi$).map(x => box(
    width: 5.5mm,
    height: 5.5mm,
    stroke: (paint: color, thickness: 0.6pt, dash: dash),
    align(center + horizon, text(fill: color, x)),
  )),
)
#let frame(pos, name, title, body) = node(
  pos,
  stack(spacing: 2.5mm, align(center, title), body),
  name: name,
  shape: rect,
  stroke: 0.8pt,
  inset: 3mm,
)

#let vram = figure(
  drawing(
    88%,
    diagram(
      spacing: (40mm, 4mm),
      edge-stroke: 0.8pt,
      frame(
        (0, 0),
        <gpu>,
      )[GPU の計算コア][#grid(columns: 4, gutter: 1.5mm, ..range(12).map(
          _ => box(width: 5.5mm, height: 5.5mm, fill: luma(225), stroke: 0.5pt),
        ))],
      frame((1, 0), <vram>)[VRAM][#stack(
        spacing: 1.5mm,
        row[ニューロン 1],
        row[ニューロン 2],
        align(center, $dots.v$),
        row[ニューロン $N$],
      )],
      node((1, 1), stack(
        spacing: 1.5mm,
        row(color: red, dash: "dashed")[ニューロン $N+1$],
        align(center, text(fill: red)[入りきらない]),
      )),
      edge(
        <vram>,
        <gpu>,
        "-|>",
        shift: 4mm,
        label: [時刻 $t$ の状態変数],
        label-side: left,
      ),
      edge(
        <gpu>,
        <vram>,
        "-|>",
        shift: 4mm,
        label: [時刻 $t + Delta t$ の状態変数],
        label-side: left,
      ),
    ),
  ),
  caption: [GPU による神経回路シミュレーションとメモリ。$V$ は膜電位、$m, h, n, chi$ などはその他の状態変数を表す。全ニューロンの状態変数を VRAM に置き、1 刻みごとに読み書きするため、VRAM の容量がニューロン数の上限を決める。],
)
