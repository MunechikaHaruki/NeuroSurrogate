---
description: "書き物の規則。スライド、修論、論文のまとめ、模式図の書き方と置き方"
---

# 書き物

人が文章を書き、置く図と計算は隣のコードが持つ。固まる前の試作は `scratch/`（Git の外）。

## 形

- 人が文章を書く Markdown の `<名前>.svx`（mdsvex。frontmatter の `description` が目次の一文、数式は `$…$`・`$$…$$`）。svx の report が import して置く図と計算は同じ名前のディレクトリ。
- 直下に置くのは見るもの（スライド、修論、先行研究 `prior-work.svx`）だけ。疑ったときだけ開くものは一段のまとまり `<まとまり>/` に入れ、目次では畳む（呼び名はビューアの `../viewer/state.svelte.ts`）。
- 目次に名前の代わりに出す題は frontmatter の `title`。
- svx の文章を持たないもの（その場で計算するだけの図、修論）は Svelte のページ `<名前>.svelte`（module の `page` の `description` が目次の一文。計算と原稿は同じ名前のディレクトリ。まとまりの中にも置ける）にする。
- run の値を使うのは、今の結果の正確さが要るスライドと修論と、実験ごとのページだけ。
- 代理モデルをなぜ今の形にしたかの記録は、別に書かない。根拠は同じ条件で回し直せる実験（方式の比べは `generations`、世代の中の試行錯誤は `generations-tuning`）で、そのページが問いと答えを持つ。

## 論文のまとめ

- 研究で使う所だけの入口は直下の `prior-work.svx` で、論文ごとの詳しいまとめは `papers/` に置く。`<名前>.svx` は 1 本か何本かの論文を人が解釈しやすい形にまとめたスライド（名前はテーマで、論文と 1 対 1 でなくてよい。原著の節立てに沿う式と図で、導出の細部は書かない。表紙の題の下に `papers/sources/refs.svelte` を `<Refs keys={[...]} />` で置き、扱う論文を書誌のキーで引く）。
- 原典は `papers/sources/` だけに置き、核の書誌の正本 `core.bib`（BibTeX。キーは第一著者の姓＋年で、修論もここを引き、svx の frontmatter に書誌を書かない）と、原著 `<キー>.pdf`（出版社のものなので Git の外）を持つ。
- 核ではないが背景として持つ論文は `papers/sources/background/` に、書誌 `background.bib` と原著 `<キー>.pdf` で置く（`<Refs>` はどちらのキーも引ける）。

## 修論

- 修論は `thesis/` の Typst で書く：章は `thesis/chapters/`、図と表は `thesis/figures/` に 1 つ 1 ファイル、体裁は `thesis/style.typ`。
- 計算する機械の値は原稿の中で `#ask(口, 頼み方, 描き方)`（`thesis/api.typ`）と書き、数字を手で写さない。
- 組むのは `thesis/build.ts`（画面 `thesis.svelte` の「組む」も、置いた画面の口を通してこれを呼ぶ）で、足りない値だけを取って `thesis/data.json` に足す。値は Git に入れ、PDF は入れない。
- 人の名前と所属は原稿に書かず、組むときに YAML で渡す（スライドの表紙の発表者も同じで、置く画面がビューアの cover に渡す）。

## スライド

- frontmatter に `slides: true` を持つ svx（研究報告の `slide.svx`）は、本文の `---` で区切ったスライドとして svx-kit の Deck が見せる（← → でめくり、F で全画面。PDF は入口 `../cli.ts` の slides）。
- 話す原稿はスライドごとに `<aside>` に書き（名前と所属、数式は書かない）、V で VOICEVOX が読み上げながらめくる。
- 原稿は `### 見出し` で話のまとまりごとに区切る（1 枚に 3 つまで。見出しは、そこで話す要点の語句。`slide/script.test.ts` が確かめる）。見出しは読み上げず、字幕にも出さない。
- 発表している間は、今のスライドの原稿を、区切りの見出しを付けて、API の口 talk を通して手元の発表者の画面に出し、そこからめくれる。
- 声、話す速さ、文の間とめくるときの休みと、字幕と読みが違う語は frontmatter の `voice`（形は svx-kit の Voice）。
- 原稿は、見出しごとのマイクで話した文にも差し替えられる（声を文字にする口は置く画面が渡す）。
- 原稿と `voice` はスライドの画面でも直せ、置いた画面の口を通して svx に書き戻す（どのファイルかは `slide/script.ts` が決め、書くのは svx-kit）。正本は svx の 1 つだけ。

## 模式図

- 修論・スライド・svx の report で使う静的な模式図（Typst・Schemdraw）の原稿は `diagrams/src/<種類>/` で、`diagrams/diagrams.sh` が Git の外の `out/<種類>/` に SVG と PDF で書き出し、svx の report は `diagrams/diagram.svelte` で 1 枚ずつ置く。
