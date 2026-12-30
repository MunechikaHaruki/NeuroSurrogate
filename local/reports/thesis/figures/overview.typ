// 手法の全体（修論用）。元のモデルからサロゲートモデルを作り、確かめるまで。黒＝計算で決まる段、赤＝データから学習する段。
#import "@preview/fletcher:0.5.8" as fletcher: diagram, edge, node
#import "../drawing.typ": drawing

#let red = rgb("#d62728")
#let block(pos, name, title, body, ..args) = node(
  pos,
  box(width: 41mm, align(center)[#title \ #text(8.5pt, body)]),
  name: name,
  stroke: 0.8pt,
  inset: 6pt,
  shape: rect,
  ..args,
)

#let overview = figure(
  drawing(
    100%,
    diagram(
      spacing: (9mm, 11mm),
      edge-stroke: 0.8pt,
      block((0, 0), <orig>)[元のモデル][Traub モデル \ （19 コンパートメント）],
      block(
        (1, 0),
        <group>,
      )[① ゲートを選ぶ][膜電位への効きの向きと \ 速さが近いゲートを組にする],
      block(
        (2, 0),
        <kam>,
      )[② KAM で縮約する][組を等価電位 $psi$ 1 つに \ 置き換える],
      block(
        (2, 1),
        <fit>,
        stroke: 0.8pt + red,
      )[③ 補正を学習する][元のモデルの膜電位に \ 合うように $psi$ の速さを直す],
      block(
        (1, 1),
        <surr>,
      )[サロゲートモデル][膜電位と残りのゲートの式は \ 元のモデルのまま],
      block(
        (0, 1),
        <eval>,
      )[④ 評価する][発火時刻の一致率 $Gamma$ \ GPU のメモリと計算時間],
      edge(<orig>, <group>, "-|>"),
      edge(<group>, <kam>, "-|>"),
      edge(<kam>, <fit>, "-|>"),
      edge(<fit>, <surr>, "-|>"),
      edge(<surr>, <eval>, "-|>"),
      edge(<orig>, <eval>, "-|>", label: text(8.5pt)[比べる], label-side: left),
    ),
  ),
  caption: [提案手法の流れ。赤枠はデータから学習する段、黒枠はそれ以外の段を表す。図の「ゲート」はゲート変数を指す。],
)
