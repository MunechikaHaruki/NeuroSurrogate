// KAM + 補正のサロゲートモデルの 1 刻み。まとめた等価電位 ψ から定常値の曲線でゲートを戻し、膜電位の式に渡す。
// ψ の速さは KAM の式（固定）に、(ψ − V) を掛けた補正（係数 ξ を学習）を足したもの。色：黒＝Traub の式と KAM、青＝まとめるゲートと ψ、赤＝学習する補正。
#import "@preview/fletcher:0.5.8" as fletcher: diagram, edge, node
#import "../drawing.typ": drawing

#let red = rgb("#d62728")
#let blue = rgb("#3333b3")
#let hnc = text(fill: blue, $h, n, c$)
#let psi = text(fill: blue, $psi$)

#let block(pos, body, name, ..args) = node(
  pos,
  pad(y: 5pt, body),
  name: name,
  stroke: 1pt,
  inset: 7pt,
  shape: rect,
  ..args,
)
#let joint(pos) = node(
  pos,
  none,
  shape: circle,
  radius: 2pt,
  fill: black,
  stroke: none,
)

#let step = figure(
  drawing(
    100%,
    size: 28pt,
    align(center, stack(
      spacing: 8mm,
      diagram(
        spacing: (7mm, 8mm),
        edge-stroke: 1pt,
        node((0, 0), text(fill: blue, $psi(t)$), name: <zin>),
        node((0, 2.6), $V(t)$, name: <vin>),
        node(
          (0, 4),
          [$x(t)$ \ #text(size: 24pt)[残りの状態 \ $m, b, q, dots$]],
          name: <xin>,
        ),

        block(
          (3, -1),
          [補正（学習） \ #text(size: 24pt)[$(psi - V) sum_k #text(fill: red, $xi_k$) thin theta_k (psi, V)$]],
          <cor>,
          stroke: 1pt + red,
        ),
        block(
          (3, 0.6),
          [KAM（固定） \ #text(size: 24pt)[$sum_g w_g (k_g (V)) / (overline(x)'_g (psi)) [overline(x)_g (V) - overline(x)_g (psi)]$]],
          <kam>,
        ),
        node((5, 0), $+$, name: <sum>, shape: circle, stroke: 1pt, inset: 3pt),
        block(
          (2, 1.9),
          [定常値の曲線 \ #text(size: 24pt)[#psi $->$ #hnc $= overline(x)_g (psi)$]],
          <dec>,
        ),

        block(
          (5, 2.6),
          $display(C (d V) / (d t) = -I_"ion" (V, #hnc, x) + I_"inj")$,
          <dv>,
        ),
        block(
          (5, 4),
          $display((d x) / (d t) = alpha_x (V)(1 - x) - beta_x (V) x)$,
          <dx>,
        ),
        block(
          (6, 2),
          [1 刻み \ 進める],
          <ode>,
          enclose: ((6, 0), (6, 4)),
        ),
        node((7, 0), text(fill: blue, $psi(t + Delta t)$), name: <zout>),
        node((7, 2.6), $V(t + Delta t)$, name: <vout>),
        node((7, 4), $x(t + Delta t)$, name: <xout>),

        // ψ は補正と KAM と、ゲートを戻す曲線へ
        joint((1, 0)),
        edge(<zin>, (1, 0)),
        edge((1, 0), (1, -1), <cor>, "-|>"),
        edge((1, 0), (1, 0.6), <kam>, "-|>"),
        edge((1, 0.6), (1, 1.9), <dec>, "-|>"),
        edge(
          <dec>,
          (5, 1.9),
          <dv>,
          "-|>",
          label: hnc,
          label-pos: 0.6,
          label-side: left,
        ),
        edge(<kam>, (5, 0.6), <sum>, "-|>"),
        edge(<cor>, (5, -1), <sum>, "-|>"),
        // V は膜電位の式と、KAM と、補正へ
        edge(<vin>, <dv>, "-|>"),
        joint((0.5, 2.6)),
        edge(
          (0.5, 2.6),
          (0.5, -0.75),
          (3, -0.75),
          "-|>",
          snap-to: (none, <cor>),
          crossing: true,
          crossing-thickness: 16,
        ),
        edge(<xin>, <dx>, "-|>"),
        edge(<dx>, <dv>, "-|>"),
        edge(
          <sum>,
          (6, 0),
          "-|>",
          snap-to: (auto, <ode>),
          label: text(fill: blue, $display((d psi) / (d t))$),
          label-side: left,
        ),
        edge(<dv>, (6, 2.6), "-|>", snap-to: (auto, <ode>)),
        edge(<dx>, (6, 4), "-|>", snap-to: (auto, <ode>)),
        edge((6, 0), <zout>, "-|>", snap-to: (<ode>, auto)),
        edge((6, 2.6), <vout>, "-|>", snap-to: (<ode>, auto)),
        edge((6, 4), <xout>, "-|>", snap-to: (<ode>, auto)),
      ),
      text(
        size: 28pt,
      )[黒：Traub の式と KAM のまま　#text(fill: blue)[青：まとめるゲートと等価電位 $psi$]　#text(fill: red)[赤：学習する補正]],
    )),
  ),
  caption: [サロゲートモデルの 1 刻み。細胞体の近くの樹状突起で $h, n, c$ をまとめる場合を示す。細胞体では $a$ もまとめる。$x$ は残りの状態変数を表し、$b$ は細胞体だけが持つ。$q$ と $chi$ の式、および一部の矢印（$V$ と $x$ から KAM へ、$V$ から $x$ の式へ）は省略した。],
)
