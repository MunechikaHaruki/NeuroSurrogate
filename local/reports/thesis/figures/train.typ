// 図：補正の係数の学習。原稿は diagrams/src/pipeline/train.typ。
#let train = figure(
  image("../../diagrams/out/pipeline/train.svg", width: 95%),
  caption: [補正の係数 $bold(xi)$ の学習。元のモデルの膜電位 $V_i (t)$ とサロゲートモデルの膜電位 $hat(V)_i (t)$ の誤差が小さくなるように $bold(xi)$ を更新する。細胞体の組と樹状突起の組について、この手順を別々に行う。],
)
