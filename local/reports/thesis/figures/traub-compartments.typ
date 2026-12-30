// Traub の 19 コンパートメントの列（修論用）。細胞体と近くの樹状突起、ほかの樹状突起、両端を塗り分ける。
#import "../drawing.typ": drawing

#let near = (6, 8, 10, 12) // 近くの樹状突起（Na と遅延整流 K を持つ）。1 始まりの番号
#let soma = 9
#let w = 8.2mm

#let fill-of(i) = {
  if i == soma { rgb("#d62728").lighten(60%) } else if i in near {
    rgb("#3333b3").lighten(65%)
  } else if i in (1, 19) { white } else { luma(225) }
}
#let cell(i) = box(
  width: w,
  height: if i == soma { 13mm } else { 8mm },
  fill: fill-of(i),
  stroke: 0.8pt,
  align(center + horizon, text(9pt)[#i]),
)
#let swatch(color, body) = [#box(
    width: 4mm,
    height: 3mm,
    fill: color,
    stroke: 0.6pt,
    baseline: 0.3mm,
  ) #body]
#let range-label(from, to, body) = place(top + left, dx: (from - 1) * w, box(
  width: (to - from + 1) * w,
  align(center, stack(
    spacing: 1.5mm,
    line(length: (to - from + 1) * w - 2mm, stroke: 0.6pt),
    body,
  )),
))

#let traub-compartments = figure(
  drawing(
    100%,
    stack(
      spacing: 2mm,
      stack(
        dir: ltr,
        ..range(1, 20).map(i => align(horizon, box(height: 13mm, align(
          horizon,
          cell(i),
        )))),
      ),
      box(width: 19 * w, height: 7mm, {
        range-label(1, 8)[基底側の樹状突起]
        range-label(9, 9)[#box(width: 14mm)[細胞体]]
        range-label(10, 19)[尖端側の樹状突起]
      }),
      grid(
        columns: 2,
        column-gutter: 8mm,
        row-gutter: 2.5mm,
        swatch(fill-of(9))[細胞体：すべてのチャネル],
        swatch(fill-of(6))[近くの樹状突起：A 型以外のチャネル],

        swatch(fill-of(2))[ほかの樹状突起：Ca、C 型、AHP],
        swatch(white)[両端：漏れ電流だけ],
      ),
    ),
  ),
  caption: [Traub モデルのコンパートメントの並び。色は持つチャネルの違いを、番号は基底側の端から数えたコンパートメントの順番を表す。],
)
