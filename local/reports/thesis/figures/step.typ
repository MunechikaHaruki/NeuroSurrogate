// 図：サロゲートモデルの 1 刻み。原稿は diagrams/src/pipeline/step-kam.typ（スライドと同じ図）。
#let step = figure(
  image("../../diagrams/out/pipeline/step-kam.svg", width: 100%),
  caption: [サロゲートモデルの 1 刻み。細胞体の近くの樹状突起で $h, n, c$ をまとめる場合を示す。細胞体では $a$ もまとめる。$x$ は残りの状態変数を表し、$b$ は細胞体だけが持つ。$q$ と $chi$ の式、および一部の矢印（$V$ と $x$ から KAM へ、$V$ から $x$ の式へ）は省略した。],
)
