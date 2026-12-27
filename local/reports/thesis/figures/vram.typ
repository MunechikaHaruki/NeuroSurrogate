// 図：GPU のメモリに置く状態変数。原稿は diagrams/src/gpu/memory.typ。
#let vram = figure(
  image("../../diagrams/out/gpu/memory.svg", width: 88%),
  caption: [GPU による神経回路シミュレーションとメモリ。$V$ は膜電位、$m, h, n, chi$ などはその他の状態変数を表す。全ニューロンの状態変数を VRAM に置き、1 刻みごとに読み書きするため、VRAM の容量がニューロン数の上限を決める。],
)
