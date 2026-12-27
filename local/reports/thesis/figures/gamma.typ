// 図：一致率 Γ の数え方。原稿は diagrams/src/metric/gamma.typ（スライドと同じ図）。
#let gamma = figure(
  image("../../diagrams/out/metric/gamma.svg", width: 85%),
  caption: [発火の一致の数え方。緑（図の「元の発火の前後 2 ms の窓」）は元のモデルの発火から許容幅 $Delta = 2$ ms 以内の範囲を表す。この範囲に入ったサロゲートモデルの発火（青）を一致、入らなかった発火（赤）を外れとする。発火時刻は模式的なものである。],
)
