---
description: neurosurrogate の各ファイルの docstring と依存の図を集めた生成物
---

# neurosurrogate のファイル

生成物。手で書き換えない。各ファイルの持つものは、そのファイルの先頭の docstring が正本で、`uv run python tests/test_design.py` がここに集める。

## 依存

矢印は「import する」向き。実際の import から推移的な辺を除いたもの。

```mermaid
flowchart RL
  subgraph physics["physics/"]
    physics_cells["cells"]
    physics_columns["columns"]
    physics_currents["currents"]
    physics_gpu["gpu"]
    physics_kam["kam"]
    physics_nets["nets"]
    physics_simulate["simulate"]
  end
  subgraph surrogate["surrogate/"]
    surrogate_closure["closure"]
    surrogate_closure_fit["closure_fit"]
    surrogate_compress["compress"]
    surrogate_config["config"]
    surrogate_describe["describe"]
    surrogate_fit["fit"]
    surrogate_model["model"]
    surrogate_native["native"]
    surrogate_network["network"]
    surrogate_network_fit["network_fit"]
    surrogate_network_teach["network_teach"]
    surrogate_sindy["sindy"]
    surrogate_windows["windows"]
  end
  bench["bench"]
  compressor["compressor"]
  costs["costs"]
  curves["curves"]
  run["run"]
  spikes["spikes"]
  store["store"]
  bench --> physics_gpu
  bench --> store
  compressor --> store
  costs --> store
  curves --> physics_kam
  physics_columns --> physics_nets
  physics_gpu --> physics_columns
  physics_kam --> physics_cells
  physics_nets --> physics_cells
  physics_simulate --> physics_currents
  physics_simulate --> physics_nets
  run --> bench
  run --> surrogate_describe
  run --> surrogate_fit
  store --> surrogate_model
  surrogate_closure --> physics_kam
  surrogate_closure --> surrogate_sindy
  surrogate_closure_fit --> surrogate_closure
  surrogate_closure_fit --> surrogate_native
  surrogate_closure_fit --> surrogate_windows
  surrogate_compress --> physics_cells
  surrogate_config --> physics_simulate
  surrogate_describe --> surrogate_model
  surrogate_fit --> surrogate_closure_fit
  surrogate_fit --> surrogate_compress
  surrogate_fit --> surrogate_network_fit
  surrogate_model --> physics_columns
  surrogate_model --> surrogate_config
  surrogate_model --> surrogate_network
  surrogate_native --> physics_columns
  surrogate_native --> surrogate_config
  surrogate_network --> physics_kam
  surrogate_network_fit --> surrogate_native
  surrogate_network_fit --> surrogate_network_teach
  surrogate_network_teach --> physics_columns
  surrogate_network_teach --> surrogate_config
  surrogate_network_teach --> surrogate_network
  surrogate_sindy --> physics_cells
  surrogate_windows --> surrogate_model
```

## physics/cells.py

区画の型と式。状態の名前ごとに微分の式と演算コストを持ち、kernel はそこから組む。

```text
レートの式と単一区画のパラメータは隣の hh.json と traub.json が持つ。区画の型は HH と
Traub で、区画のつながり (ネット) と区画ごとの定数は nets.py が持つ。
```

## physics/currents.py

注入電流の名前 → 波形 (SimSpec.current_type が引く選択肢)。

## physics/kam.py

Kepler–Abbott–Marder の縮約。群のゲートを 1 本の等価電位 ψ にまとめる。

```text
学習せず、元の区画の式から組む。群のゲートは定常値 x̄_i(ψ) で作り直し、ψ は
dψ/dt = Σ_i D_i ẋ_i / Σ_j D_j x̄_j'(ψ)、D_i = ∂(dV/dt)/∂x_i で動かす (Kepler 1992 の
式(6)の重みで ẋ_i を等価電位の速さへ写したもの)。
サロゲートの群の圧縮器と右辺 (kam) として使い、学習した圧縮と同じ段取りで比べる。
導き方は Kepler, Abbott & Marder 1992 (https://doi.org/10.1007/BF00197717)。
```

## physics/nets.py

ネット: 区画のつながりと、区画ごとの定数。SimSpec.target が引く適用先 (NETS) を持つ。

```text
Traub19 の区画ごとの密度・φ・寸法は原著 (Traub et al. 1991) の表 3 と p.637 どおり。
```

## physics/columns.py

GPU のカーネル用の区画。値を配列にまとめず、状態を名前 → 値 (細胞の並び) で受け渡す。

```text
持ち越す状態と、刻みごとに作り直すゲートと、膜電位に効かないので定数にする状態を分けて
持つ。カーネルに組むのは gpu.py、置き換えた区画の分を組むのは surrogate/model.py。
```

## physics/gpu.py

細胞を並べて、刻みごとに全細胞をそろえて GPU で解く (Pallas の Triton)。

```text
1 スレッドが 1 区画を持つ。区画ごとに値 (密度・寸法・型) が違うので、区画ごとに
カーネルを分け、1 刻みでは区画の数だけカーネルを起こす (全細胞のその区画を並べて回す)。
全区画がその刻みを終えてから次の刻みへ進む。

刻みをまたいで持ち越す状態 (各区画の V、潜在 z、縮約しなかったゲート) はすべて VRAM
(global memory) に変数ごとの配列 (SoA) で置き、毎刻み読み込んで書き戻す。
ただし、その区画の膜電位に効かない状態 (入る電流の最大コンダクタンスが 0。
ColumnCell の idle) は持ち越さず、初期値の定数としてカーネルに埋め込む。隣の区画の
V は前の刻みの値を VRAM から読む (前進 Euler。CPU の simulate と同じ)。刻みの中だけで
使う値 (z から作り直すゲート、SINDy の項、レート) はカーネルの中の局所の値 (レジスタ)。
```

## physics/simulate.py

ネットを解くシミュレータと、波形 (xarray) の形と、入力の記述 (SimSpec)。

```text
シミュレータは前進 Euler (JAX) の simulate。

波形の Dataset は vars (time × features) と I_ext、I_internal を持つ。features は
(comp_id, variable, gate) の MultiIndex で、gate=False が電位。並びは全区画の電位の
あとに、区画ごとの状態が続く。
```

## surrogate/compress.py

群のゲート ↔ 潜在の圧縮器 (PCA と AutoEncoder)。

```text
どちらも encode・decode・中身・decode の演算コストを持つ。fit の末尾で、学習
データの先頭の潜在 (置き換えた区画の初期値 gate_inits) を埋める。
```

## surrogate/config.py

サロゲートの設定: 区画の状態のどの群を、何で圧縮し、何で時間発展させるか。

```text
設定 (Config) は群 (Group) のリストで、群ごとに圧縮器と右辺を持つ。
群に入らなかった状態は元のモデルの式のまま解く (hybrid)。
form="sindy" は膜電位も含めて丸ごと同定する。組めない組み合わせは、
ここで作るときに弾く。
```

## surrogate/native.py

置き換えたネットの膜電位の損失と勾配を、C++ に書き出して CPU で速く求める。

```text
区画の右辺は cells.py と kam.py の式そのもので、JAX のスカラーの式 (jaxpr) とその VJP を
1 命令ずつ C++ (8 本並びのベクトル) に写す。刻みを進める所と逆にたどる所は native.cpp。
JAX で窓を走らせると 1 刻みごとの呼び出しの手間が計算を上回るので、窓を長く、回数を多く
学ぶために使う。式の正本は JAX の側だけで、合うことは test_surrogate.py が確かめる。
```

## surrogate/network.py

KAM に小さなネットワークを足す右辺: ψ の速さの倍率と、ゲートごとの戻し方を学ぶ。

```text
KAM の仮定は 2 つある。速さ (まとめたゲートの速さの重み付き平均で ψ が動く) と、戻し方
(どのゲートも同じ ψ での定常値 x̄_g(ψ) に戻る)。ネットワーク N(ψ, V) がその両方を直す:

    dψ/dt = KAM(ψ, V) · exp(N_0(ψ, V))
    x_g   = x̄_g(V + (ψ − V) · exp(N_g(ψ, V)))  (regate が真のとき)

ψ = V (落ち着いた状態) では KAM と一致する。ψ と V の差には正の倍率を掛けるだけなので、
どのゲートも V の側へ緩み、ψ は必ず V へ向かう (差に足す形にすると向きが逆になりえて、
ψ が離れ続けて発散する)。
従うゲート (follow) は、ψ から x_g を戻すだけで、ψ の速さ KAM(ψ, V) には入れない。
膜電位への効きの向きが逆のゲート (m・s) を KAM の重み付き平均に混ぜると、
分母が 0 を通るため。
層は tanh 2 段 (幅 width)。重みは 2 組で、A 電流を持つ区画 (soma) と
持たない区画で分ける。
重みは膜電位の軌道に合わせて決める (network_fit.py)。
```

## surrogate/model.py

サロゲート: 学習器の並びを組んだモデルと、置換に使う区画の型と、ネットの区画の置換。

```text
群ごとの学習器は圧縮器と右辺の組で、どれも同じ口を持つ:
圧縮器は encode・decode・gate_inits (置き換えたモデルの潜在の初期値)・describe・opcost、
右辺は rhs() → (z, V, 状態の名前 → 値, params) ↦ dz/dt と describe・opcost。
GPU のカーネルに載るものは、値を配列にまとめない decode_columns・rhs_columns() も持つ。
群の decode で状態を名前で埋め、残りの状態は元の式で解く (hybrid)。
```

## surrogate/describe.py

学習器の中身を、図が読む形にする。

```text
describe_group は学習器 1 つの曲線と格子と、圧縮器と右辺に固有の中身。latents_on は
元のモデルの軌道 1 本の上の、射影した潜在と、その傾きの正解と、学習器の右辺。
どちらも値を作るだけで、置き場とファイルに書くのは run.py。
```

## surrogate/network_teach.py

KAM + ネットワークの前段の学習: 戻したゲートを、元のモデルのゲートに直に合わせる。

```text
膜電位の軌道だけに合わせる学習 (network_fit.py) は、膜電位の誤差からゲートの遅れを
読み取れず、従うゲートを足すと発火の消える所で止まる。ここでは元のモデルの膜電位と
ほかの状態の上で ψ だけを走らせ (区画ごとに 1 本の微分方程式)、その ψ から戻した
ゲートと、それが流す電流を、元のモデルに合わせる。ネットを解かないので軽い。

損失 = ゲートの誤差²/分散 の平均 + 電流の誤差²/分散。区画の電流に入らないゲートは
数えない。窓の頭の _WARM の割合も数えない。窓 1 本の損失は _CAP で頭打ちにする。
stages は [窓の長さ ms, 回数, 1 回の窓の本数, 学習率] の並び。
```

## surrogate/network_fit.py

KAM + ネットワークの学習: 置き換えたネットを窓ごとに走らせ、膜電位を合わせる。

```text
損失は closure_fit.py と同じ、窓の頭を元のモデルの状態に置いて走らせた膜電位の二乗誤差。
違うのは、窓を段 (stages) ごとに長くできることと、計算を C++ (native.py) で行うこと。
速さの倍率 1、ずれ 0 (= KAM そのもの) から始める。従うゲート (follow) だけは、
V にほぼ追いつく所 (_NEAR) から始める。

- teach   前段 (network_teach.py) の段の並び。省けば前段は無い。
          losses の before は、前段があればその後の値
- stages  [窓の長さ ms, 回数, 1 回の窓の本数, 学習率] の並び。
          前の段の一番良い重みから続ける
- cap     窓 1 本の損失の上限。発火が 1 発ずれた窓に全体が引きずられないようにする
- clip    窓 1 本の勾配の長さの上限
```

## surrogate/sindy.py

SINDy の右辺: 項ライブラリの疎な線形結合を疎回帰で同定する。

```text
項は sympy の式で書き、役割の記号 V (電位)・g (潜在)・u (流入電流) を、同定器へ渡す
列へ束縛する。項の並びは pysindy の feature の並びと一致させ、fit のときに照合する。
```

## surrogate/closure.py

補正を足す右辺: dz/dt = 土台の項 + SINDy と同じ項ライブラリの補正。

```text
土台は学習しない。PCA の向き components を持てば Galerkin の項で、潜在 z から
decode したゲートを元のゲートの式に入れ、PCA の向きへ射影し直したもの。
持たなければ KAM の dψ/dt (圧縮器も KAM)。

補正 Ξ Θ(z, V) の Θ は SINDy と同じ項ライブラリで、Ξ は膜電位の軌道に合わせて決める
(closure_fit.py)。土台が KAM なら補正に (ψ − V) を掛け、ψ = V (落ち着いた状態) で補正が
0 になるようにする (落ち着き先は KAM と同じになり、発火の途中の遅れだけを直す)。
```

## surrogate/windows.py

置き換えたネットを、短い窓ごとに元のモデルの状態から走らせる。

```text
長く走らせると発火の時刻のずれが積もり、膜電位の差は式の良し悪しを表さなくなる。窓の頭を
毎回元のモデルの状態に置き直し、窓の中の膜電位の差だけを見る。補正の学習
(closure_fit.py) が合わせる量と、学習に使わない入力の上で測る損失
(run.py の windows.json) は、どちらもこの窓で測る。
```

## surrogate/closure_fit.py

補正の学習: 置き換えたネットを窓ごとに走らせ、膜電位を元のモデルに合わせる。

```text
各点の dz/dt に合わせる SINDy は Galerkin にほぼ落ちるので、合わせる相手を観測できる
膜電位の軌道にする。学習の入力のネットの学習に使う区画を置き換え、窓 (windows.py) の頭を
元のモデルの状態に置いて走らせ、置き換えた区画の膜電位の二乗誤差を勾配法で下げる。
係数 Ξ は 0 (= 土台の項そのもの) から始める。1 刻みずつの計算なので、損失と勾配は
C++ (native.py) で求める。
```

## surrogate/fit.py

学習: 群 1 つの学習器 (圧縮器, 右辺) を、学習データから作る。

```text
圧縮器を学習してから右辺を同定する。ほかの群には依らない。右辺の同定は種類ごとに
sindy.py・closure_fit.py・network_fit.py が持ち、ここは学習データから列を
取り出して渡す。
```

## curves.py

ゲートの曲線 (定常値と時定数)。run には書かず、API が頼まれるたびに呼ぶ。

```text
`python -m neurosurrogate.curves '[{"cell": 型, "gate": 状態, "V": [膜電位]}, ...]'`
が、頼みごとの曲線を同じ順の JSON の並びで書く。起こすのは API (../read/lib/python.ts)。
```

## spikes.py

波形のスパイクの特徴量 (eFEL)。run には書かず、API が頼まれるたびに呼ぶ。

```text
`python -m neurosurrogate.spikes '[{"dt": 刻み, "n": 長さ}, ...]'` が、標準入力の
little-endian float64 を並びの長さで切った波形ごとに、特徴量を JSON の並びで書く
(nan は null)。run の形式は知らない。起こすのは API (../read/lib/python.ts) で、
波形を読んで渡すのも、元のモデルとの比べも API (../read/lib/comparison.ts) が持つ。
```

## store.py

run の置き場のファイル: 波形と学習器と JSON を書いて読み、モデルの学習器を組む。

```text
置き場は `runs/parts/<ハッシュ>/` (学習器 1 つ)、`runs/models/<ハッシュ>/`
(学習器の並びを組んだモデル)、`runs/inputs/<鍵>/original/` (入力 1 本の元のモデル)。
どれも spec.json を持ち、学習器の spec は学習の入力を鍵で、
モデルの spec は学習器をハッシュで指す。学習データは置き場を持たず、
学習の入力の元のモデルがそれにあたる。KAM の学習器は学習しないので学習の入力を指さず、
群のゲートと区画の型だけで決まる。ファイルの形の一覧は run.py にある。
```

## bench.py

GPU の実測: 細胞を並べ、刻みごとに全細胞をそろえて回し、置き場ごとの量を測る。

```text
`uv run python -m neurosurrogate.bench <spec.json> <runs> <細胞の数>
[--out <dir>] [--once]`。
spec は run.py の `bench` の spec (入力と、元のモデルか学習器を組んだモデル)。
1 回の呼び出しで 1 つの細胞の数だけを測り、自分で測ったもの (時間、状態の置き方、
発火の回数) を JSON で標準出力に書く。`--out` を渡せば、
使ったツールの出力を加工せずにそのディレクトリへツールごとのファイルで書く (JAX の
memory_stats、nvidia-smi の CSV、1 刻みのカーネルのコードの大きさとして、
XLA が書いた PTX を同じ版の ptxas でコンパイルし直した ptxas -v の報告と cuobjdump
-elf のセクションの表)。ncu の CSV は ncu をかぶせる側
(`measure_ncu`) が同じディレクトリに書く。API の bench の口
(remote/read/bench.ts) はこれらをそのまま返す。細胞の数ごとに別のプロセスで呼ぶのは、
XLA の先取りを切って VRAM を細胞の数ごとに測るためと、Nsight Compute
(ncu) をかぶせるため。`--once` は ncu の下で 1 回だけ回す (時間は測らない)。

1 刻みがカーネル 1 回 (physics.gpu)。刻みをまたいで持ち越す状態 (V、潜在 z、縮約
しなかったゲート) は VRAM に置いて毎刻み読み書きし、刻みの中だけで使う値はレジスタに
置く。ncu では途中の 1 刻みのカーネルを測る (VRAM からの読み込みと書き戻しの量、
レジスタの数と溢れ (local memory))。持ち越す状態の数から出した量の予想は自分で書く。
細胞 i には系列の点 i mod 点の数 の電流を入れる。発火の回数は、同じ電流の細胞どうしで
揃うかの確かめに使う。
```

## compressor.py

学習器の圧縮器そのものを列に当てる (encode か decode)。run には書かず、API が

```text
頼まれるたびに呼ぶ。

`python -m neurosurrogate.compressor '{"part": 学習器の run の置き場, "op": "encode" か
"decode", "columns": 列の数}'` が、標準入力の列 (little-endian float64。列ごとに連続。
encode なら群のゲート、decode なら潜在) を圧縮器に通し、出てきた列を JSON の並びで書く。
起こすのは API (../read/lib/python.ts) で、run に式も全範囲の曲線も無い AE だけに使う
(PCA と KAM は API が run のファイルから計算する。../read/lib/compress.ts)。
```

## costs.py

1 刻みの費用: 区画 1 つの演算の回数と、細胞 1 つの持ち越す状態の数。

```text
run には書かず、API が頼まれるたびに呼ぶ。

`python -m neurosurrogate.costs '{"runs": 置き場, "model": 鍵, "comps": [区画],
"net": ネットか null}'` が、
元の区画 (original) と、組んだモデルで置き換えた区画ごと (replaced。comps の順) の演算の
回数を JSON で書く。
どの区画を 1 つの種類とみなすかと、減らした状態の数は API が持つ
(../read/lib/kinds.ts)。
net ({"target", "comps", "replace_targets"}) を渡せば、その細胞 1 つが刻みをまたいで
持ち越す状態の数 (states) を、元のモデルと、replace_targets を置き換えた後で数える。
起こすのも API (../read/lib/python.ts)。
```

## run.py

計算の入口: `uv run python -m neurosurrogate.run <spec.json> <run のディレクトリ>`。

```text
spec.json 1 つを受け取り、run のディレクトリを埋めるだけの純粋な計算。掃引は手元が
入力 1 本ずつに開いて送り、何を回すか、ハッシュ、重複の回避、run の置き場と一覧は
bun の段取り (`../run/`) が持ち、spec の形は
`../../shared/spec.ts` が持つ。ドメインのどの層からも import されない最上位の層。
spec の種類は 4 つ (`kind`)。学習の入力の元のモデル → 学習器 → モデル →
シミュレーションの順に、後ろの spec が前の run を鍵で指す。学習データは置き場を
持たず、学習の入力 (学習用の電流の単発の入力) の元のモデル
`runs/inputs/<入力の鍵>/original/` がそれにあたる:

- `part`  学習器 1 つ (群 1 つを潜在へまとめる圧縮器と右辺)。`input` は学習の
          入力の鍵で、`cell`・`form`・`train_comps`・`group` で学習する。
          KAM は学習しないので `input` と `train_comps` を持たず、
          `cell` と `group` だけで決まる。置き場は `runs/parts/<ハッシュ>/`
- `model` 学習器の並びを組んだモデル。`parts` は学習器のハッシュの並び (群の順)、
          `cell`・`form`。学習はせず、学習器がそろうかを確かめるだけで、組み立ては
          spec.json が持つ。置き場は `runs/models/<ハッシュ>/`
- `sim`   入力 × モデルのシミュレーション。`input` は電流 1 本 (`{spec}`。掃引は
          手元が点ごとの入力に開いて送る)。`model` は
          `{surrogate, replace_targets}` か null (元のモデル)。置き場は
          `runs/inputs/<入力のハッシュ>/` の下で、元のモデルは `original/`、
          置き換えたモデルは段取りが組んだ鍵の名前。`surrogate` は
          `runs/models/` のモデルを指す
- `bench` GPU の実測。`inputs` は細胞に順に割り当てる入力の並び (系列の掃引の点)、
          `model` は sim と同じで、細胞を `cells` の数ずつ
          並べて刻みごとに全細胞をそろえて GPU で回し、細胞の数ごとの `<細胞の数>/` に
          使ったツールの出力を加工せずにツールごとのファイルで書く
          (neurosurrogate.bench)。
          置き場は `runs/bench/<ハッシュ>/`

どれも `device` (cpu か gpu) を持つ。計算の順序が変わって結果がずれるので同一性に
入れ、JAX の backend が合わなければ回さない (backend は呼ぶ側が JAX_PLATFORMS で選ぶ)。
gpu でも GPU を使うのは AE の学習だけで、シミュレーションは CPU で回す。

書くもの (図が読む形。`.f64` は little-endian の float64 を並べただけ、
JSON の nan は null):

    spec.json  meta.json (kind = part / model / original / replaced / bench,
               name, created, elapsed = 計算にかかった秒,
               units = sim の電流パラメータの単位, env = 回した環境:
               backend、device、jax と python の版、host、コードとイメージの版)
    part       learner.joblib (圧縮器と右辺)、compressor/decode.json (潜在 →
               ゲートの曲線を潜在の軸ごとに。区画の型の状態の並びも)、
               compressor/plane.json (AE だけ。群のゲート 2 本ずつの平面の上で
               encoder が返す潜在の格子)、rhs/field.json (学習器の右辺と、元のモデルの
               潜在の速さの (V, z) の格子)、compressor/own.json と
               rhs/own.json (圧縮器と右辺に固有の中身。kind で形が変わる。PCA は
               向きと平均も、KAM は Kepler 1992 の式(10)の左辺)、
               学習した学習器だけ fit.json (学習に使った区画の名前)。KAM は学習データを
               持たないので、decode を ψ の範囲で書き、右辺の格子は書かない
    model      無し (組み立ては spec.json、学習器の中身は学習器の run。
               1 刻みの演算の回数は、API が頼まれるたびに costs.py が数える)
    sim        waves/。学習した学習器で置き換えたモデルは、群を当てた区画ごとに加えて、
               projected/<comp>/ (original/ のゲートを潜在へ射影したもの)、その傾きの
               正解 (前進差分) slope/<comp>/、学習器の右辺が返す dz/dt の
               predicted/<comp>/ を持つ (どれも waves と同じ形で I_ext.f64 は無い)。
               置き換えたモデル (膜電位も同定する form=sindy を除く) は windows.json
               (短い窓ごとに元のモデルの状態から走らせた膜電位の損失。
               surrogate/windows.py) も持つ。
               run は生データだけを持ち、スパイクの特徴量 (spikes.py) と元のモデルとの
               比べは、API が頼まれるたびに波形から計算する
    bench      <細胞の数>/ に、bench.json (bench.py が自分で測った時間・状態の置き方・
               発火の回数)、jax.memory_stats.{placed,after}.json、
               nvidia-smi.{apps,gpu}.csv、ncu.csv (`ncu` が真なら)、
               ptxas.txt と cuobjdump.txt (1 刻みのカーネルのコードと定数の大きさ)。
               どれもツールの出力のままで、API の bench の口
               (remote/read/bench.ts) もそのまま返す

    waves/meta.json           t0, dt, 点ごとの長さ n (sim は入力 1 本なので点 0 だけ),
                              features [[comp_id, 変数, gate]],
                              I_internal の nodes, comp 名 → id
    waves/<点>/comp<id>.f64   その comp の変数 (features の並び順)。変数ごとに連続
    waves/<点>/I_ext.f64      waves/<点>/I_internal.f64 (node ごとに連続)

途中で落ちても半端な run を残さないよう、隣の一時ディレクトリ (`<名前>.partial`)
に書いてから名前を変える。一時ディレクトリには書いているプロセスの pid を置き、API は
それで「計算中」を返す。ディレクトリが既にあれば回さない。
置換できない組み合わせは何も書かずに終了コード 3、同じ run を生きた別のプロセスが
書いていれば終了コード 4。
```
