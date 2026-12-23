// 補正の係数 ξ の学習（修論用）。元のモデルの記録を短い窓に切り、窓の始めの状態からサロゲートモデルを走らせ、膜電位の誤差を ξ で微分して更新する。
#import "@preview/fletcher:0.5.8" as fletcher: diagram, edge, node
#import "../parts/style.typ": style
#show: style

#let red = rgb("#d62728")
#let xi = text(fill: red, $bold(xi)$)
#let block(pos, name, title, body, ..args) = node(
  pos,
  align(center)[#title \ #text(8.5pt, body)],
  name: name,
  stroke: 0.8pt,
  inset: 6pt,
  shape: rect,
  ..args,
)

#diagram(
  spacing: (19mm, 10mm),
  edge-stroke: 0.8pt,
  block((0, 1), <orig>)[元のモデルの記録][学習用の電流への応答を \ 短い窓に切る],
  block((1, 1), <sim>, stroke: 0.8pt + red)[サロゲートモデル][窓の長さだけ走らせる \ （#xi の初期値は 0）],
  block((2, 1), <loss>)[損失 $L(xi)$][まとめたコンパートメントの \ 膜電位の二乗誤差],
  block((1.5, 0), <update>, stroke: 0.8pt + red)[#xi を更新][誤差逆伝播で求めた \ 勾配の逆向きへ],
  edge(<orig>, <sim>, "-|>", label: text(8.5pt)[窓の始め \ の状態], label-side: left),
  edge(<sim>, <loss>, "-|>", label: $hat(V)_i (t)$, label-side: left),
  edge(<orig>, (0, 1.9), (2, 1.9), <loss>, "-|>", label: $V_i (t)$, label-side: right),
  edge(<loss>, (2, 0), <update>, "-|>"),
  edge(<update>, (1, 0), <sim>, "-|>"),
)
