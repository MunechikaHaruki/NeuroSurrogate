// 等価電位の決め方（修論用）。ゲートの値 x を定常値の曲線 x̄(V) で電位 v に読み替える。曲線は模式で、実際のゲートの式ではない。
#import "../drawing.typ": drawing

#let (W, H) = (62mm, 34mm)
#let blue = rgb("#3333b3")
#let red = rgb("#d62728")
#let rise(u) = 1 / (1 + calc.exp(-(u - 0.55) / 0.09))
#let fall(u) = 1 / (1 + calc.exp((u - 0.4) / 0.08))
#let at(u, x) = (u * W, (1 - x) * H)
#let dash(from, to, color) = place(line(start: from, end: to, stroke: (
  paint: color,
  thickness: 0.8pt,
  dash: "dashed",
)))
#let dot(p, color) = place(dx: p.at(0) - 1.2mm, dy: p.at(1) - 1.2mm, circle(
  radius: 1.2mm,
  fill: color,
))
#let tag(p, body) = place(dx: p.at(0), dy: p.at(1), body)
#let plot(body, sub) = stack(
  spacing: 9mm,
  box(width: W, height: H, {
    place(line(start: (0mm, H), end: (W + 3mm, H), stroke: 0.8pt))
    place(line(start: (0mm, H), end: (0mm, -3mm), stroke: 0.8pt))
    tag((W + 4mm, H - 2mm))[電位]
    tag((-4mm, -2mm))[1]
    tag((-4mm, H - 2mm))[0]
    body
  }),
  box(width: W, align(center, sub)),
)
#let trace(f, color) = place(curve(
  stroke: 1.2pt + color,
  curve.move(at(0, f(0))),
  ..range(1, 61).map(i => curve.line(at(i / 60, f(i / 60)))),
))

#let equivalent = figure(
  drawing(
    95%,
    pad(left: 6mm, right: 12mm, top: 4mm, stack(
      dir: ltr,
      spacing: 24mm,
      plot({
        let u = 0.63
        trace(rise, blue)
        tag(at(0.8, 0.88))[$overline(x)_g (V)$]
        dash(at(0, rise(u)), at(u, rise(u)), black)
        dash(at(u, rise(u)), at(u, 0), black)
        dot(at(u, rise(u)), blue)
        tag((-6mm, (1 - rise(u)) * H - 1.5mm))[$x_g$]
        tag((u * W - 1.5mm, H + 1.5mm))[$v_g$]
      })[(a) 値 $x_g$ を電位 $v_g$ に読み替える],
      plot({
        let u = 0.55
        trace(rise, blue)
        trace(fall, red)
        tag(at(0.8, 0.88), text(fill: blue)[$overline(x)_n$])
        tag(at(0.06, 0.88), text(fill: red)[$overline(x)_h$])
        dash(at(u, 1), at(u, 0), black)
        dot(at(u, rise(u)), blue)
        dot(at(u, fall(u)), red)
        dash(at(0, rise(u)), at(u, rise(u)), blue)
        dash(at(0, fall(u)), at(u, fall(u)), red)
        tag((-5mm, (1 - rise(u)) * H - 2.6mm), text(fill: blue)[$n$])
        tag((-5mm, (1 - fall(u)) * H - 0.6mm), text(fill: red)[$h$])
        tag((u * W - 1.5mm, H + 1.5mm))[$psi$]
      })[(b) 1 つの電位 $psi$ から各ゲートを戻す],
    )),
  ),
  caption: [等価電位の概念図。(a) ゲート変数の値 $x_g$ を、定常値がその値に等しくなる電位 $v_g$ に読み替える。(b) 等価電位が近いゲート変数は、共通の電位 $psi$ から定常値の曲線を通して近似的に戻せる。図の「値」と「ゲート」はゲート変数の値を指す。曲線の形は模式的なものである。],
)
