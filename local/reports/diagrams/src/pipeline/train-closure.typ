// KAM + 補正の係数 ξ の推定（スライド用）。元の 19 区画のモデルの軌道を 20 ms の窓に切り、窓の始めの状態から置き換えた細胞を走らせ、
// 置き換えた区画の膜電位 V̂(t) を元のモデルの V(t) に重ねる二乗誤差を、走らせた計算を通して ξ で微分し、勾配法で ξ を更新する繰り返し。
// 色は step-kam.typ と同じ：黒＝Traub の式と KAM のまま、赤＝学習するもの（ξ）。
#import "@preview/fletcher:0.5.8" as fletcher: diagram, edge, node
#import "../parts/style.typ": style
#show: style
#set text(size: 28pt)

#let red = rgb("#d62728")

#let block(pos, body, name, ..args) = node(
  pos,
  pad(y: 5pt, body),
  name: name,
  stroke: 1pt,
  inset: 10pt,
  shape: rect,
  ..args,
)

#align(center, diagram(
  spacing: (26mm, 22mm),
  edge-stroke: 1pt,
  block(
    (0, 0),
    [元のモデル \ #text(size: 24pt)[19 区画、細胞体に 9 s の学習電流 \ （20 ms ごとに強さを 4 段階で切り替え）]],
    <orig>,
  ),
  block(
    (1, 0),
    [置き換えた細胞を 20 ms 走らせる \ #text(size: 24pt)[補正 #text(fill: red, $xi$) を含む（初期値 0 ＝ KAM）]],
    <sim>,
    stroke: 1pt + red,
  ),
  block(
    (2, 0),
    [損失 \ #text(size: 24pt)[置き換えた 5 区画の \ 膜電位の 2 乗誤差]],
    <loss>,
  ),
  block(
    (1.5, -1),
    [#text(fill: red, $xi$) を更新 \ #text(size: 24pt)[勾配法で損失を減らす向きへ]],
    <update>,
    stroke: 1pt + red,
  ),

  edge(<orig>, <sim>, "-|>", label: text(size: 24pt)[窓の始め \ の状態], label-side: left),
  edge(<sim>, <loss>, "-|>", label: $hat(V)(t)$, label-side: left),
  edge(<orig>, (0, 0.9), (2, 0.9), <loss>, "-|>", label: $V(t)$, label-pos: 0.5, label-side: right),
  edge(<loss>, (2, -1), <update>, "-|>"),
  edge(<update>, (1, -1), <sim>, "-|>"),
))
