---
description: "書き物の規則。スライド、修論、論文のまとめ、判断の記録、模式図の書き方と置き方"
---

# 書き物

人が文章を書き、置く図と計算は隣のコードが持つ。固まる前の試作は `scratch/`（Git の外）。

## 形

- 人が文章を書く Markdown の `<名前>.svx`（mdsvex。frontmatter の `description` が目次の一文、数式は `$…$`・`$$…$$`）。svx の report が import して置く図と計算は同じ名前のディレクトリ。
- svx の report は一段のまとまり `<まとまり>/` に束ねてよい。
- svx の文章を持たないもの（その場で計算するだけの図、修論）は Svelte のページ `<名前>.svelte`（module の `page` の `description` が目次の一文。計算と原稿は同じ名前のディレクトリ。まとまりの中にも置ける）にする。
- run の値を使うのは、今の結果の正確さが要るスライドと修論と、実験ごとのレポートだけ。

## 判断の記録（ADR）

- 代理モデルをなぜ今の形にしたか（ADR）は `materials/adr.svx` の 1 本のスライドにまとめ、判断 1 つを 1 枚（太字の決めたこと、決め手の図、理由）にする（図が多い判断は続きの枚に分ける）。
- 値は決めた時点で API から一度だけ取り出して隣の `values.json` に条件・日付・commit と一緒に固定し、run を読まず、回し直しても更新しない。

## 論文のまとめ

- 論文のまとめは `papers/` で、`<名前>.svx` は 1 本か何本かの論文を人が解釈しやすい形にまとめたスライド（名前はテーマで、論文と 1 対 1 でなくてよい。原著の節立てに沿う式と図で、導出の細部は書かない。表紙の題の下に `papers/sources/refs.svelte` を `<Refs keys={[...]} />` で置き、扱う論文を書誌のキーで引く）。
- 原典は `papers/sources/` だけに置き、核の書誌の正本 `core.bib`（BibTeX。キーは第一著者の姓＋年で、修論もここを引き、svx の frontmatter に書誌を書かない）と、原著 `<キー>.pdf`（出版社のものなので Git の外）を持つ。
- 核ではないが背景として持つ論文は `papers/sources/background/` に、書誌 `background.bib` と原著 `<キー>.pdf` で置く（`<Refs>` はどちらのキーも引ける）。

## 修論

- 修論は `thesis/` の Typst で書く：章は `thesis/chapters/`、図と表は `thesis/figures/` に 1 つ 1 ファイル、体裁は `thesis/style.typ`。
- 計算する機械の値は原稿の中で `#ask(口, 頼み方, 描き方)`（`thesis/api.typ`）と書き、数字を手で写さない。
- 組むのは `thesis/build.ts`（画面 `thesis.svelte` の「組む」も、置いた画面の口を通してこれを呼ぶ）で、足りない値だけを取って `thesis/data.json` に足す。値は Git に入れ、PDF は入れない。
- 人の名前と所属は原稿に書かず、組むときに YAML で渡す（スライドの表紙の発表者も同じで、置く画面がビューアの cover に渡す）。

## スライド

- frontmatter に `slides: true` を持つ svx（研究報告の `slide.svx`）は、本文の `---` で区切ったスライドとして `../lib/draw/deck.svelte` が見せる（← → でめくり、F で全画面、印刷で 1 枚 1 ページの PDF）。
- 話す原稿はスライドごとに `<aside>` に書き（名前と所属、数式は書かない）、V で VOICEVOX が読み上げながらめくる。
- 話すときの要点は、原稿とは別の `<aside class="points">` に箇条書きで書く（1 枚に 3 つまで、語句だけ。`slide/script.test.ts` が確かめる。スライドにも原稿の欄にも出さず、読み上げない）。
- 発表している間は、今のスライドの要点とその下に原稿を、API の口 talk を通して iPad の発表者の画面に出し、iPad からめくれる。
- 声、話す速さ、文の間とめくるときの休みと、字幕と読みが違う語は frontmatter の `voice`（`../lib/app/voice.ts`）。
- 原稿と `voice` はスライドの画面でも直せ、置いた画面の口を通して `slide/script.ts` が svx に書き戻す。正本は svx の 1 つだけ。

## 模式図

- 修論・スライド・svx の report で使う静的な模式図（Typst・Schemdraw）の原稿は `diagrams/src/<種類>/` で、`diagrams/diagrams.sh` が Git の外の `out/<種類>/` に SVG と PDF で書き出し、svx の report は `diagrams/diagram.svelte` で 1 枚ずつ置く。
