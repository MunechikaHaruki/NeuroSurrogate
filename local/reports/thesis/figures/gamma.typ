// 一致率 Γ の数え方。元のモデルの発火ごとに ±2 ms の窓を置き、サロゲートモデルの発火が窓に入れば一致として数える。
// 一致の数から偶然の一致の数を引き、発火の数で正規化したものが Γ（Kistler et al. 1997）。発火の時刻は模式で、実際の値ではない。
#import "../drawing.typ": drawing

#let width = 110mm
#let row = 10mm
#let window = 5.5mm
#let blue = rgb("#3333b3")
#let red = rgb("#d62728")
#let green = rgb("#2e8b3a")

// 元のモデルの発火と、サロゲートモデルの発火（0〜1 の時刻）。最後の 1 本は窓から外れ、途中に余計な発火が 1 本ある。
#let original = (0.08, 0.27, 0.46, 0.66, 0.88)
#let model = (0.09, 0.26, 0.36, 0.47, 0.67, 0.95)
#let matched(t) = original.any(o => calc.abs(o - t) * width < window / 2)

// 窓。縁を描いて、端がどこかを見えるようにする
#let band(height) = box(
  width: window,
  height: height,
  fill: green.lighten(60%),
  stroke: (x: 1pt + green),
)

#let spike(x, color) = place(dx: x * width - 1.25pt, dy: 1.5mm, box(
  width: 2.5pt,
  height: row - 3mm,
  fill: color,
))

#let gamma = figure(
  drawing(
    85%,
    size: 16pt,
    grid(
      columns: 2,
      column-gutter: 4mm,
      row-gutter: 2mm,
      align: (right + horizon, left + horizon),
      [元のモデル],
      box(width: width, height: row, {
        for o in original {
          place(dx: o * width - window / 2, band(row))
          spike(o, black)
        }
      }),

      [サロゲートモデル],
      box(width: width, height: row, {
        for o in original { place(dx: o * width - window / 2, band(row)) }
        for m in model { spike(m, if matched(m) { blue } else { red }) }
      }),

      [],
      text(
        size: 13pt,
      )[#band(3mm) 元の発火の前後 2 ms の窓　#text(fill: blue)[| 一致]　#text(fill: red)[| 外れ]],
    ),
  ),
  caption: [発火の一致の数え方。緑（図の「元の発火の前後 2 ms の窓」）は元のモデルの発火から許容幅 $Delta = 2$ ms 以内の範囲を表す。この範囲に入ったサロゲートモデルの発火（青）を一致、入らなかった発火（赤）を外れとする。発火時刻は模式的なものである。],
)
