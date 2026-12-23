// 図：PCA の軸への Galerkin 射影。原稿は diagrams/src/pipeline/galerkin.typ。
#let galerkin = figure(
  image("/diagrams/out/pipeline/galerkin.svg", width: 65%),
  caption: [PCA の軸への Galerkin 射影。潜在変数 $z$ から戻したゲート変数の速さを元の式で求め、PCA の軸の方向の成分だけを $z$ の速さとする。],
)
