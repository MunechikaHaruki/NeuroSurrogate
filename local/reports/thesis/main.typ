// 修論の入口。章の並びだけを持つ。body/ は本人が書く本文、detail/ はエージェントが保つ基礎知識と付録。体裁は style.typ、API の値は api.typ、図と表は figures/ に 1 つ 1 ファイル。組み方は build.ts。
#import "style.typ": appendix, thesis

// 表紙の情報は原稿に書かず、build.ts が渡す。無ければ ??
#let meta = {
  let given = sys.inputs.at("meta", default: "")
  if given == "" { (year: "令和??年度", kind: "??論文", title: "??", advisor: "??", affiliation: ("??",), author: "??") } else { json(bytes(given)) }
}
#show: thesis.with(..meta)

#include "body/intro.typ"
#include "detail/background.typ"
#include "body/method.typ"
#include "body/result.typ"
#include "body/summary.typ"
#include "body/acknowledgement.typ"

// 文献は英語の書式（vol.、no.、and）で並べる
#[
  #set text(lang: "en")
  #bibliography(
    ("../papers/sources/core.bib", "../papers/sources/background/background.bib"),
    title: "参考文献",
    style: "ieee",
  )
]

#show: appendix
#include "detail/appendix.typ"
#include "detail/method.typ"
