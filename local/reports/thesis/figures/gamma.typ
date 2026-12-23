// 図：一致率 Γ の数え方。原稿は diagrams/src/metric/gamma.typ（スライドと同じ図）。
#let gamma = figure(
  image("/diagrams/out/metric/gamma.svg", width: 85%),
  caption: [発火の一致の数え方。元のモデルの発火の前後に許容幅の窓（緑）を置き、窓に入ったサロゲートモデルの発火（青）を一致、入らなかった発火（赤）を外れとする。発火時刻は模式的なものである。],
)
