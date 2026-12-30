// 図の中の絵を組む枠。body を自然な大きさで組み、本文の幅に対する width の割合へ拡大縮小する。字はゴシック（ヒラギノ角ゴ）、数式は Computer Modern で、本文の段落の設定は持ち込まない。
// size は縮める前の字の大きさ。
#let drawing(width, size: 10pt, body) = {
  set text(font: "Hiragino Sans", size: size, lang: "en")
  show math.equation: set text(font: "New Computer Modern Math")
  set par(
    justify: false,
    leading: 0.65em,
    spacing: 1.2em,
    first-line-indent: 0pt,
  )
  layout(area => {
    let padded = box(inset: 4pt, align(left, body))
    scale(
      area.width * width / measure(padded).width * 100%,
      reflow: true,
      padded,
    )
  })
}
