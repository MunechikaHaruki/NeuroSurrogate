// 補正の係数 ξ の学習（修論用）。元のモデルの記録を短い窓に切り、窓の始めの状態からサロゲートモデルを走らせ、膜電位の誤差を ξ で微分して更新する。
#import "@preview/fletcher:0.5.8" as fletcher: diagram, edge, node
#import "../drawing.typ": drawing

#let red = rgb("#d62728")
#let learned = text(fill: red, $bold(xi)$)
#let block(pos, name, title, body, ..args) = node(
  pos,
  align(center)[#title \ #text(8.5pt, body)],
  name: name,
  stroke: 0.8pt,
  inset: 6pt,
  shape: rect,
  ..args,
)

#let train = figure(
  drawing(
    95%,
    diagram(
      spacing: (19mm, 10mm),
      edge-stroke: 0.8pt,
      block(
        (0, 1),
        <orig>,
      )[元のモデルの記録][学習用の電流への応答を \ 短い窓に切る],
      block(
        (1, 1),
        <sim>,
        stroke: 0.8pt + red,
      )[サロゲートモデル][窓の長さだけ走らせる \ （#learned の初期値は 0）],
      block(
        (2, 1),
        <loss>,
      )[損失 $L(learned)$][まとめたコンパートメントの \ 膜電位の二乗誤差],
      block(
        (1.5, 0),
        <update>,
        stroke: 0.8pt + red,
      )[#learned を更新][誤差逆伝播で求めた \ 勾配の逆向きへ],
      edge(
        <orig>,
        <sim>,
        "-|>",
        label: text(8.5pt)[窓の始め \ の状態],
        label-side: left,
      ),
      edge(<sim>, <loss>, "-|>", label: $hat(V)_i (t)$, label-side: left),
      edge(
        <orig>,
        (0, 1.9),
        (2, 1.9),
        <loss>,
        "-|>",
        label: $V_i (t)$,
        label-side: right,
      ),
      edge(<loss>, (2, 0), <update>, "-|>"),
      edge(<update>, (1, 0), <sim>, "-|>"),
    ),
  ),
  caption: [補正の係数 $bold(xi)$ の学習。元のモデルの膜電位 $V_i (t)$ とサロゲートモデルの膜電位 $hat(V)_i (t)$ の誤差が小さくなるように $bold(xi)$ を更新する。細胞体の組と樹状突起の組について、この手順を別々に行う。],
)
