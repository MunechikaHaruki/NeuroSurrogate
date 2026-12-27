---
description: "研究コードの repo の規則と設計。用語、run と設定の形式、判断基準、コマンド"
---

# NeuroSurrogate

HH 型マルチコンパートメントニューロンの一部の区画で、ゲート変数をまとめて減らした代理モデルに置き換え、
元の発火を保てるかと、メモリと計算がどれだけ減るかを評価する研究コード。まとめ方は、式から導く KAM 縮約、KAM に学習した補正を足すもの、データから学ぶ圧縮 + SINDy。
`remote/neurosurrogate/` のファイルごとの持つものと依存の図は `remote/neurosurrogate/AGENTS.md` にある。設計に手を入れる前にこのファイルを読む。

## 持つもの

最上位は、手元の側 `local/`、計算する機械の側 `remote/`、両方が使う形 `shared/` の 3 つだけ。`local/` と `remote/` の直下は、人やエージェントが直に走らせる入口（手元は使う人ごとに 1 つ：エージェントの `local/cli.ts` と、人の画面 `local/viewer.svelte`。計算する機械は API `serve.ts` と、spec を回す `run-spec.ts`）と、入口が使う部品の役割ごとのディレクトリと、依存やイメージを決めるファイルだけ。手元は 前処理（`local/experiments/` の、宣言 `local/experiments/config/` と、それを解いた spec `local/experiments/resolved/`）→ 通信、計算する機械は 通信 → 段取りと計算 → 統計量 `remote/read/` の順に並ぶ。結果を読むのは使う側（`local/cli.ts` とビューア `local/viewer.svelte`）で、それぞれ API を直に叩き、宣言と API の実験の状態から自分で組み立てる。

| 中身 | 場所 |
| --- | --- |
| 実験の宣言（TS。方式ごとのモデルの組み立てと既定値 `models.ts`、入力の組み立て `inputs.ts`、数え方 `measures.ts`、実験の並び `experiments.ts`） | `local/experiments/config/` |
| 宣言に学習の系列を足し、名前と中身の約束を確かめて、宣言の写しにする | `local/experiments/plan.ts` |
| 送る spec を宣言から組んで `local/experiments/resolved/` に書く、古くないか確かめる（入口の write・check・names） | `local/experiments/resolve.ts` |
| 手元の側の通信。計算する機械へ ssh でコードを送り、イメージを用意して API を立て、段取りとテストを回す script（入口の up・run・runs・test・fetch） | `local/experiments/remote.sh` |
| エージェントの入口。手元でできることを全部ここから起こす（引数なしで一覧）。振り分けるだけで処理を持たず、ほかのファイルは直に走らせない。計算する機械の名前と公開しないファイルの場所は、Git の外の `local/` の cli.json から読む | `local/cli.ts` |
| 入口で、使う側の一つ。ビューア（Svelte のコンポーネント）。状態と左の目次は `local/viewer/`（`state.svelte.ts` と `nav.svelte`）、本文は `local/viewer.svelte` で、実験の画面 `local/experiments/experiments.svelte` と書き物 `local/reports/` を描く。置く画面が状態を一つ作り（中継の URL を渡す）、目次を左列に、本文を右に置く。本文を置いていないあいだは API に問い合わせない。実験の画面と書き物は互いを使わず、両方が使う部品は `local/lib/` に置く（置き方と向きは `local/viewer.test.ts`） | `local/viewer.svelte`、`local/viewer/` |
| 実験の画面。宣言の実験 1 つにページ 1 つ。人が読む文章は `local/experiments/pages/<実験の id>.svx`（答える問いは frontmatter の `description`、数式は `$…$`、図の説明は `<div class="caption">` の中の段落）、図と表は同じ名前のディレクトリの `.svelte` に置き、文章からは `<Gamma />` のように引数なしで置く（全部の実験がそろうことは `local/viewer.test.ts`）。スライド `local/experiments/pages/<実験の id>/slides.svx` を持つ実験（test のほか全部）は、見る画面をスライドだけにし、結果と解釈は 1 枚に 1 つずつスライドが書く。ページは下に畳む資料になり、スライドに無い値、式、条件だけを持つ（同じ図を両方に置かない）。スライドの図の詳しい中身は、窓 `local/experiments/pages/blocks/popup.svelte` に重ねて開く。スライドの無い実験のページは、答える問い、結果、比べた形の違いの式、条件を、その実験の言葉で書く（図の値は API から読み、本文に数値の結果を写さない）。モデルと電流は、宣言の名前でなく読む人の言葉で呼ぶ。`local/experiments/experiments.svelte` は開いている実験を渡し（`local/experiments/pages/blocks/context.ts`）、問いを題にしてページを組版する。1 つのページだけが使う図と計算は、そのページのディレクトリに置く。2 つ以上のページが同じ意味で使うものだけを `local/experiments/pages/blocks/` に置き、並べる行と列と呼び名はページの部品が渡す：Γ の表 `compare.svelte` とスライドの `gammas.svelte`、膜電位 `waves.svelte`、VRAM `vram.svelte`、時定数 `speeds.svelte`。表のマスを押すと開く中身は `local/experiments/pages/blocks/cell/` にまとめ、`compare.svelte` とスライドの表が開く（入口は `cell.svelte`。ずれの理由は `why-kam`（学習しない KAM）・`why-learned`、学習で決まったものは `fitted` とその組 1 つの `fitted-part`、名前をページの言葉にするのは `names.ts`）。部品は自分の口の型 `shared/api/<口>.ts` だけを使う。隣の宣言は読まず、API の答えだけを使う | `local/experiments/pages/`、`local/experiments/pages/blocks/`、`local/experiments/experiments.svelte` |
| 書き物（読ませる文章と図）。スライド、修論、論文のまとめと、それらが置く図と計算。書き方と置き方は `local/reports/AGENTS.md` | `local/reports/` |
| 実験の画面と書き物の両方が使う部品。画面に出ない仕組み（API への口 `api.ts`、修論を組む口 `thesis.ts`、URL の # の読み取り、選び方、report の約束）は `local/lib/app/`、描く部品（決まった形の図、枠、学習した式とゲート空間の図）は `local/lib/draw/` | `local/lib/` |
| 固まる前の試作の作業場（Git の外） | `local/reports/scratch/` |
| 手元の TS の npm の依存（設定の検査と、ビューアの Svelte と図） | `local/package.json`、`local/bun.lock` |
| 宣言から組んだ、送る spec.json そのものと、テスト専用の学習の設定 `tests.json` と、宣言の写し `plans.json`（生成物。手で書き換えない。計算する機械の側は `SINDY_RESOLVED` でその場所を受け取る） | `local/experiments/resolved/` |
| 手元と計算する機械が受け渡す形（行きの spec と run の一覧と状態 `spec.ts`、spec の鍵 `hash.ts`、API の口の一覧 `api.ts` と、画面ごとの返事の形 `shared/api/`） | `shared/` |
| 数値計算の Python（元のモデル `remote/neurosurrogate/physics/`、学習と置換 `remote/neurosurrogate/surrogate/`、計算の入口 `remote/neurosurrogate/run.py`、run の置き場の読み書き `remote/neurosurrogate/store.py`、GPU の実測 `remote/neurosurrogate/bench.py`、API が頼まれるたびに起こす eFEL の特徴量 `remote/neurosurrogate/spikes.py`・ゲートの曲線 `remote/neurosurrogate/curves.py`・演算の回数 `remote/neurosurrogate/costs.py`・KAM の ψ への encode `remote/neurosurrogate/compressor.py`）とそのテスト | `remote/neurosurrogate/`、`remote/tests/` |
| 入口。送られてきた resolved/ の spec を回す段取り（先に要る run を用意し、Python の計算の入口を起こす。run・list の CLI もここ） | `remote/run-spec.ts` |
| 段取りと API が使う、置き場の部品。置き場と run 1 本の状態 `places.ts`（resolved/ からパスで spec を引き、spec から runs/ の置き場と指す run を決める）、実験の状態 `status.ts`、run の中のファイルの名前と形と読み方 `files.ts` | `remote/run/` |
| API の答えを作る部品。直下は画面の口ごとに答えを組むファイルだけ（`experiments.ts`（左の目次と実験の見出し）・`compare.ts`（全部の系列 × モデルの Γ の表）・`inputs.ts`・`model.ts`・`bench.ts`）。口だけが使う部品は口と同じ名前のディレクトリ（`remote/read/inputs/` は、1 組の縮約の系統によらない部分 `pair.ts` と系統ごとの `learned.ts`・`kam.ts`、全区画の図 `whole.ts`。`remote/read/model/` は、学習器 1 本 `learner.ts` と、その学習データ `training.ts`・右辺の格子 `field.ts`・項の式 `equations.ts`。`remote/read/bench/summary.ts` は VRAM への書き込みとコードの大きさのまとめ）、画面をまたいで使う部品は `remote/read/lib/`（どの口も最初に引く宣言の写しと状態 `context.ts`、系列 1 つの見出しと列と指標の引き方（compare と inputs が使う）`series.ts`、波形から先の統計量を全部、頼まれるたびに計算する `comparison.ts`、モデルの群の当て方で分けた区画の種類と減らした状態の数 `kinds.ts`、学習器の圧縮器を波形に当てる `compress.ts` と、KAM の decode の曲線を引く `decode.ts`、列を回線に出す線にする `waves.ts`、Python の計算を起こす `python.ts`）。口どうしは import し合わない | `remote/read/` |
| 計算する機械の側の通信。答えを小さい JSON で返す API（口は見せる画面ごとに 1 つ：左の目次と実験の見出し、compare・inputs・model・bench。口を `remote/run/`・`remote/read/` の関数に渡すだけで、何も回さない） | `remote/serve.ts` |
| 発表の中継の口 talk。発表しているスライドの枠（svx-kit の Deck）が今のスライドと原稿を送り、使う側が持つ発表者の画面が読んで「次へ・前へ」を返す。runs は読まず、覚えるだけで保存しない | `remote/talk/` |
| 計算する機械のイメージと Python の依存 | `remote/Dockerfile`、`remote/pyproject.toml`、`remote/uv.lock` |
| run | 計算する機械の `~/sindy/runs/`（手元の runs は `bun local/cli.ts fetch` の写しだけ。どちらも Git の外） |

## 持たないもの

- 汎用の方法の教材（HH、統計など）。この研究が拠る論文（Traub、縮約法）のまとめは svx の report に置く
- ポスターの原稿、人の名前と所属（修論の表紙にだけ要り、組むときに渡す）
- 修論の計画、期日、週次の進捗、受けた指摘
- 本人の事実と、進路の判断基準

## 流れ

手元（`local/`）と計算する機械（`remote/`）は、JSON だけを受け渡す。

- `local/` と `remote/` は互いのコードを import せず、両方が使うのは `shared/` だけ（`local/boundary.test.ts`）。
- 人やエージェントが直に走らせる入口は `local/` と `remote/` の直下だけに置く。ただし書き物の図の値を JSON で持つときは、それを作り直す script（`import.meta.main` で書く）を図の隣に置き、エージェントが直に走らせる（例 `local/reports/materials/kam-on-traub/ifcurve.ts`）。マシン間の通信もここが受け持つ（手元は `local/experiments/remote.sh`、計算する機械は `remote/serve.ts`）。
- 計算する機械へ送るのは `remote/`・`shared/` と、手元が組んだ `local/experiments/resolved/` の写しだけで、宣言と手元のコードは送らない（`local/experiments/remote.sh`）。計算する機械は宣言を知らず、送られてきた resolved/（場所は `SINDY_RESOLVED`）の spec を回し、run の量を返すだけ。
- runs は生データ（波形と学習の書き出し、GPU の実測で使ったツールの出力をツールごとのファイルのまま）だけを持つ。波形から先の統計量（eFEL の特徴量から Γ と列ごとのまとめまで）も、モデルの演算の回数も、どの列を比べるかの組み立ても、設定の表も、計算する機械の API が頼まれるたびに計算して組み、すぐ描ける形で返す（`remote/read/`）。使う側は口の型（口の一覧 `shared/api.ts` と、画面ごとの形 `shared/api/<口>.ts`）だけを知り、run のパスや列の位置（`remote/run/files.ts`）も宣言（`local/experiments/`）も読まず、描き方（色、凡例、数式の書き方）と選んでいる状態だけを持つ。数え方と物差し（発火の線、Γ の許容幅 Δ、バーストの間隔、見せ方の線）は宣言 `local/experiments/config/measures.ts` だけが持ち、API は宣言の写しから、図と修論は API の口 measures から受け取る。`shared/` に置くのは両方が使う形だけで、宣言の形は `local/experiments/config/`、その写しの形（`Plans`）は `shared/spec.ts` が持つ。

| 渡るもの | 書く側 | 読む側 |
| --- | --- | --- |
| 実験の条件（spec.json。`local/experiments/resolved/<実験>/` に置いたものをそのまま渡す）、テスト専用の学習の設定（`local/experiments/resolved/tests.json`）、宣言の写し（`local/experiments/resolved/plans.json`） | 手元（`local/experiments/resolve.ts`） | 段取りが Python へ、pytest、API |
| 実験の結果（runs/） | Python | 計算する機械の API |
| 画面ごとの答え（左の目次と実験の見出し、compare・inputs・model・bench。間引いた線、指標、表の値。口の形は `shared/api.ts` と `shared/api/`） | 計算する機械の API | 使う側（`local/cli.ts` とビューア `local/viewer.svelte`） |
| ゲートのレートの式（physics/ の JSON） | 人 | Python |

## 用語

**群 (Group)**:
区画の状態のうち、まとめて 1 つの圧縮器と右辺で置き換える組。状態の名前（`cells` の `states`）で書く。

**form**:
`hybrid` は群に入らなかった状態と膜電位を元の式のまま解く。`sindy` は膜電位も含めて丸ごと同定し、群は全状態の 1 つだけ。

**物理の状態 (physics)**:
hybrid で群に入らなかった状態。元のモデルの微分の式 (`remote/neurosurrogate/physics/cells.py` の `PhysicalCell.derivs`) で解く。

**kernel**:
サロゲートの 1 刻みは一つの汎用関数で、群ごとに潜在を decode して状態を名前で埋め、残りの状態は元の式で微分し、名前で組み直す。学習は群ごとに、圧縮器を先に当ててから右辺を同定する。群の右辺は自分の潜在と膜電位だけを使い、群の間で潜在を混ぜない。初期値は元のモデルの初期値と圧縮器の `gate_inits`、演算コストは群の圧縮器と右辺、膜電位の式、物理の状態のコストの和。群分けを足すのに書くのは設定だけ。

## 形式

### run の置き場

保存の単位は学習器 (`runs/parts/<ハッシュ>/`。群 1 つを潜在へまとめる圧縮器と右辺。学習しない KAM も学習器)、学習器の並びを組んだモデル (`runs/models/<ハッシュ>/`)、入力 (`runs/inputs/<入力のハッシュ>/`。入力は電流 1 本で、系列の掃引の点ごとに 1 つ)、GPU の実測 (`runs/bench/<ハッシュ>/`) の四つで、入力の下に元のモデル (`<入力のハッシュ>/original/`) と置き換えたモデル (`<入力のハッシュ>/<モデルのハッシュ>@<置換する区画を + でつないだもの>/`。例 `3ea34b09c3f4@soma`。どのモデルでどこを置き換えたかが名前で読める) を置く。学習データは置き場を持たず、モデルの学習の入力を単発で回す学習の系列 (`local/experiments/plan.ts` が実験の系列の先頭に足す。モデルはそこでは回さない) の元のモデル `<入力のハッシュ>/original/` がそれにあたる。学習器は学習の入力を鍵 (`shared/hash.ts` の `inputKey`) で (学習しない KAM は何も指さず、群のゲートと区画の型だけで決まる)、モデルは学習器を、評価と GPU の実測はモデルをハッシュで指す。学習器の run は役割の名前の置き場 (圧縮器 `runs/parts/<ハッシュ>/compressor/`、右辺 `runs/parts/<ハッシュ>/rhs/`) に分け、学習に使った区画は `runs/parts/<ハッシュ>/fit.json` に書く。種類 (PCA・KAM・SINDy・補正・ネットワーク) の違いは中身の `kind` とファイルの有無だけが持つ。KAM は細胞全体の膜電流から組む縮約 (Kepler 1992) で、学習はしないが、ほかと同じく群 1 つの学習器として置く。図は置き場 1 つを 1 枚のカードにする。群の学習器はほかの群に依らないので、同じ群を同じ設定で学ぶモデルどうしは同じ学習器を共有する。1 run = spec.json 1 つで、置き場は spec から決まる (`remote/run/places.ts` の `dirOf`)。同じ spec は同じ置き場なので、ディレクトリがあれば回さない。図は Python で描かず、Python が置くのは図に要るデータだけ。run のファイルの形は `remote/neurosurrogate/AGENTS.md` の run.py と `remote/run/files.ts` にある。

- spec はどれも `device` (`cpu` か `gpu`) を持つ。同じ条件でも計算の順序が変わって結果がずれるので、同一性に入れる。学習器は `gpu` (GPU を使うのはネットワークの前段だけ。テスト専用のモデルの学習器と KAM の学習器は `cpu`)、モデル・評価 (学習の入力の元のモデルも) は `cpu`、GPU の実測は `gpu`。決めるのは `local/experiments/resolve.ts` の `partSpec`・`modelSpec`・`simSpec`・`benchSpec`
- spec は `part`・`model`・`sim`・`bench` の 4 種類 (形は `shared/spec.ts`)。KAM と学習した学習器を混ぜたモデルは組まない。宣言のモデル 1 つ (Python では `remote/neurosurrogate/surrogate/config.py` の `Config`) を、`local/experiments/resolve.ts` が群ごとの学習器・それを組んだモデルの spec と、学習の系列に分ける。置換範囲はモデルの側に入るので、置換範囲だけが違う系列は同じ入力のディレクトリに別のモデルとして並ぶ
- **ハッシュを組むのは TS の `shared/hash.ts` だけ。** Python は渡された spec とディレクトリを埋めるだけで、指す run は spec の鍵 (`input`・`parts`・`model.surrogate`) で run の置き場から引き (`remote/neurosurrogate/store.py`)、
  比べる相手は隣の `<入力のハッシュ>/original/` で引く (JS と Python で数値の JSON 表記が違うので、鍵を 2 か所で組まない)
- **比べた束 (どの列を並べたか) は残さない。** 図が選び直すたびに描く
- 形式の版は spec の種類 (part・model・sim・bench) ごとに持つ。形式を変えたら、変えた種類の版を `remote/neurosurrogate/run.py` の `_FORMATS` と `shared/spec.ts` の `FORMATS` で上げる (揃っているかは `remote/run/places.test.ts`)。spec に入るので、
  その種類の古い run と、ハッシュでそれを指す後ろの run (学習器を変えればモデル・置き換えたモデル・GPU の実測) だけが置き場が合わず回し直される。元のモデルの評価 (学習の入力も) は、変えなければ残る
- **画面の口は見せる run と、その spec がハッシュで指す run だけを読む**: 口は画面ごとに 1 つで、開ける run は画面が見せる run と spec の欄が指す run だけ。model の口はモデルの run とその学習器の run (演算の回数を数える) と、見る学習器の学習の入力の元のモデル (学習データ)、bench の口は GPU の実測の run だけ、compare の口は実験の全部の系列の入力の run (元のモデルと置き換えたモデル)、inputs の口は選んだ入力の run とそのモデル。元のモデルと置き換えたモデルの指標はどちらの口も `remote/read/lib/series.ts` で組み、同じマスの値は同じになる。入力の口の 1 組だけは、その入力の上で圧縮を確かめるため、モデルの spec が指す学習器の圧縮器 (`runs/parts/<ハッシュ>/` の compressor/) まで読む。ほかの run は名前で指すだけ (`remote/serve.test.ts` が口ごとの読み先を確かめる)
- **記録した run を描画が書き換えない**: 図は読むだけ
- JSON に nan は書かない (null)。JS の JSON が読めないため
- **書きかけと印**: 書きかけは `<置き場>.partial/` (中に書き手の `pid`)、置換できないと分かったモデルの印は `<置き場>.unreplaceable`。扱いは `remote/neurosurrogate/AGENTS.md` の run.py と `remote/run-spec.ts` の docstring にある

### レートの式

ゲートのレート α, β は `remote/neurosurrogate/physics/<モデル>.json` に 1 本 1 行で書き、Python (`remote/neurosurrogate/physics/cells.py`) がこの行から式を組む。ほとんどは `rate(u) = A f(z)`、`z = (θ - u) / s` の形で、`f` は `exp` (e^z)、`sigmoid` (1 / (1 + e^z))、`linexp` (z / (e^z - 1)) のどれか。`u` は原著の基準電位からの電位 (Traub は V + 60、HH は静止電位から)。JSON には `f` の名前と `A`・`theta`・`s` だけを書く。レートの演算コストもこの形から導く。c・r (電位で場合分けし、β を α との差で置く) と Ca で動く q はこの形に収まらない。

### 設定ファイル

宣言 (`local/experiments/config/`) の書き方は `local/experiments/config/AGENTS.md` にある。

## 判断基準

迷ったら今の読みやすさを優先する。将来の柔軟性は根拠にならない。

- **抽象は浅く保つ。** 抽象は重複を消すためでなく、ずれを防ぐためだけに使う。読む人 (エージェントも本人も初見で読む) が辿る段を増やさない。
- **変種はデータで書く。** 新しい群分けや区画は設定か表に足し、変種ごとの関数を書かない。並びを手で揃える箇所を作らない。
- **約束はテストで持つ。** 守らせたいことは `remote/tests/`（Python）と各 TS の隣のテストに書き、文章でしか守られない規則を増やさない。テストは 20 秒以内。
- **数値を変えないリファクタは、新旧の出力を突き合わせる。** 同じ spec を変更前と変更後のコードで回し、run の中身 (学習の書き出し、指標、変数ごとの波形) が一致することを確かめる。
- **後方互換は取らない。** 保存形式を変えたら、変えた種類の形式の版を上げ (上の「形式」)、古い run は回し直す。互換の shim は入れない。
- **実行経路を二重に持たない。** 重い計算は `run.py`、回すのは送られてきた resolved/ の spec だけで段取りは `remote/run-spec.ts`、統計量を計算して小さくして返すのは `remote/read/` と `remote/serve.ts`、描画はビューア（`local/experiments/`・`local/reports/`・`local/lib/draw/`）だけ。
- **波形は回線に出さない。** runs は計算する機械に置いたまま、図は API に、間引いた線と指標を組んだ答えを頼む。帯域の細い回線（テザリング）でも回る量に保つ。
- **数値の振る舞いが変わる変更は、手を止めて報告する。**
- **git は明示指示があるときだけ。**

## 規則

- **TS と Python はコードを import し合わない。** TS が読むのはデータだけ（設定 JSON と runs の run）。シミュレータは TS にも二重にあってよく、ずれは共通の基準値のテストで見張る。
- 依存の向きは `physics ← surrogate ← 直下`（`run.py`・`store.py`・`bench.py`・`spikes.py`・`curves.py`・`costs.py`・`compressor.py`）。表は `remote/tests/test_conventions.py` の `_ALLOWED`。落ちたらテストを緩めずコードを直す。
- run の保存形式を知るのは、Python では `run.py`（どのファイルを書くか）と `store.py`（波形の形と、置き場から学習器・モデル・波形を読むこと）、TS では `remote/run/files.ts` だけ。Python は数値計算と eFEL と演算の回数だけを持ち、それより先の統計量は `remote/read/lib/comparison.ts`、段取りは TS が持つ。
- 結果を読む図は実験の画面（`local/experiments/`）と書き物（`local/reports/`）だけに置く。ビューアは置く画面の部品に依存せず、引くのは `local/package.json` の依存と、口の型（`shared/api.ts` と `shared/api/<口>.ts`）と、元のモデルのレートの式（physics/ の JSON）だけ（`local/viewer.test.ts`）。API は計算する機械にあるので、置く画面は { op, body } を API へ渡す中継を一つ持つ（`local/lib/app/api.ts` の `relay`）。スライドの枠（原稿、読み上げ、PDF と動画の書き出しも）、色、図のカードと、操作欄・補足・文の列（`.prose-column`）の見た目は npm の依存 svx-kit が持ち、写しを作らない（素の CSS では `var(--svx-green)` のように引く）。グラフの土台（`local/lib/draw/plot.ts`）と部品の中の数式（`local/lib/draw/tex.ts`）、ボタン・操作の並び・凡例の見た目（`local/viewer.css`）は、ここが持つ。置く画面は、svx-kit の Vite の設定と look.css で組む。
- ファイルは動く側で置く。手元だけが使うものは `local/`、計算する機械だけが使うものは `remote/`、両方が使う形だけを `shared/` に置き、最上位にはほかを置かない。`local/` と `remote/` の直下には、直に走らせる入口と、役割ごとのディレクトリと、依存やイメージを決めるファイル（`package.json`、`Dockerfile`、`pyproject.toml` など）だけを置き、コードは役割のディレクトリに番号なしの名前で平らに置く。テストは隣の `<名前>.test.ts`、参照値は `<名前>.reference.json`。実験の宣言は `local/experiments/config/` に置く。
- `_` 始まりの名前は「そのファイルの外から参照しない」印（`remote/tests/test_conventions.py` が見る）。
- ファイルの持つものは各ファイルの先頭の docstring に書く。`remote/neurosurrogate/AGENTS.md` は生成物なので手で書き換えない（`remote/tests/test_design.py` が作り直し、古いと落ちる）。
- 学習・評価と runs は ssh で入れる NVIDIA の GPU の機械（名前は Git の外の cli.json の host）に置く。機械の名前と接続先は repo に書かない。run の meta.json の `env` に、回した backend・device・版・host・コード・イメージを書く。
- 大きな改装のあとは下のテストを通す。

## Commands

```bash
bun local/cli.ts             # 手元でできることの一覧（宣言を spec にする、送って回す、状態を見る、修論とスライドを組む）
bun test local shared        # 手元（ビューアも）と受け渡す形の TS のテスト
# 計算する機械の側（remote/。手元でもテストとテストの学習の評価は回る。gpu の学習 spec は GPU の機械でしか回らない）
# 手元で回すときは、読む spec の場所を export SINDY_RESOLVED=local/experiments/resolved で渡す（イメージは /code/resolved）
bun remote/run-spec.ts run <実験の id か、resolved/ の下のパス>...   # その spec を並列に回す。指す学習の入力・学習器・モデルと元のモデルを先に回す
bun remote/run-spec.ts list           # 完成した run の一覧
uv run --project remote pytest -q remote/tests   # 規約、区画の式、サロゲート、neurosurrogate/run.py
bun test remote                          # 段取り・API・指標の TS のテスト
```

整形と lint は `ruff format` と `ruff check`、型は `remote/` で `uv run mypy .`。道具は [uv](https://docs.astral.sh/uv/) と [bun](https://bun.sh/)。計算する機械のイメージ（`remote/Dockerfile`）は、ベースと道具を digest、Python の依存を `uv.lock` で固定する。段取りと API の TS は、動かすときに npm の依存を持たない（発表の口の形 `shared/api/talk.ts` だけは svx-kit の型を指すが、型なので消える）。
