#import "../draft.typ": todo
#import "../figures/traub-circuit.typ": traub-circuit
#import "../figures/traub-compartments.typ": traub-compartments
#import "../figures/equivalent.typ": equivalent

= 基礎知識 <background>

本章では、本研究が土台とする既存の知識を説明する。まず縮約の対象である Traub モデルを述べ、次に状態変数を減らす解析的な方法である Kepler らの縮約と、既知の式にデータから学習する項を足す枠組みである Universal Differential Equations を述べる。最後に、元のモデルとサロゲートモデルの発火を比べる指標である一致率 $Gamma$ を定義する。

== Traub モデル <traub>

Traub モデルは、モルモットの海馬 CA3 野の錐体細胞を 19 個のコンパートメントで表したモデルである @traub1991。コンパートメントとは、ニューロンの形を区切った小さな区間であり、その内側では膜電位が一様であるとみなす。19 個のコンパートメントは一列に並び、9 番目が細胞体、1 番目から 8 番目が基底側の樹状突起、10 番目から 19 番目が尖端側の樹状突起にあたる（@fig-traub-compartments）。

#traub-compartments <fig-traub-compartments>

各コンパートメントは、@fig-traub-circuit に示す等価回路で表される。細胞膜は電荷を蓄えるコンデンサとして、膜を貫くイオンチャネルは電位によって抵抗値が変わる抵抗として働く。隣のコンパートメントとは、細胞内を流れる軸方向の電流でつながる。

#traub-circuit <fig-traub-circuit>

$i$ 番目のコンパートメントの膜電位 $V_i$ は、次の式に従う。
$
  C (d V_i) / (d t) = - I_("ion", i) + 1 / A_i sum_(j = i plus.minus 1) g_(i j) (V_j - V_i) + I_("inj", i)
$ <eq-membrane>
ここで、$C$ は単位面積あたりの膜容量、$I_("ion", i)$ は膜を流れるイオン電流の密度、$A_i$ はコンパートメントの膜の面積、$g_(i j)$ は隣り合うコンパートメント $i$ と $j$ の間の軸方向のコンダクタンス、$I_("inj", i)$ は外から注入する電流の密度を表す。両端のコンパートメントでは、片側の隣だけとの和をとる。

イオン電流は、漏れ電流と 6 種類のチャネルの電流の和である。コンパートメントの添字 $i$ を省いて書くと、次のようになる。
$
  I_"ion" = & overline(g)_"L" (V - E_"L") + overline(g)_"Na" m^2 h (V - E_"Na") + overline(g)_"Ca" s^2 r (V - E_"Ca") \
  & + [overline(g)_"DR" n + overline(g)_"A" a b + overline(g)_"AHP" q + overline(g)_"C" c min(1, chi / 250)] (V - E_"K")
$ <eq-ion>
$overline(g)$ は各電流の最大コンダクタンスで、コンパートメントごとに異なる値をとる。$E_"L"$、$E_"Na"$、$E_"Ca"$、$E_"K"$ は、それぞれ漏れ電流、Na#super[+]、Ca#super[2+]、K#super[+] の反転電位である。$m, h, s, r, n, a, b, c, q$ はチャネルの開き具合を表す 0 から 1 の値で、ゲート変数と呼ぶ。$chi$ は細胞内の Ca#super[2+] の濃度を表す無次元の量である。各電流の役割を@tab-currents に示す。

#figure(
  table(
    columns: 4,
    align: (left, left, left, left),
    stroke: none,
    table.hline(),
    table.header([電流], [ゲート変数], [動かす量], [主な働き]),
    table.hline(stroke: 0.5pt),
    [Na#super[+]], [$m$、$h$], [膜電位], [発火の立ち上がり],
    [Ca#super[2+]], [$s$、$r$], [膜電位], [樹状突起の Ca#super[2+] スパイク],
    [遅延整流 K#super[+]（DR）], [$n$], [膜電位], [発火の後の再分極],
    [A 型 K#super[+]（A）], [$a$、$b$], [膜電位], [発火の遅れ],
    [C 型 K#super[+]（C）], [$c$], [膜電位], [Ca#super[2+] スパイクの後の再分極],
    [後過分極 K#super[+]（AHP）], [$q$], [Ca#super[2+] 濃度 $chi$], [発火の後の長い過分極],
    table.hline(),
  ),
  caption: [Traub モデルのイオン電流とゲート変数。$h, r, b$ は電流を止める向きに働く不活性化のゲート変数、ほかは電流を流す向きに働く活性化のゲート変数である。動かす量は、ゲート変数のレート関数が依存する量を表す。],
) <tab-currents>

膜電位で動くゲート変数 $x$ は、次の式に従う。
$
  (d x) / (d t) = alpha_x (V)(1 - x) - beta_x (V) x
$ <eq-gate>
$alpha_x$ と $beta_x$ は、チャネルが開く速さと閉じる速さを表す膜電位の関数で、レート関数と呼ぶ。これらの関数形と定数は、電位固定実験の結果に基づいて定められている @traub1991。AHP 電流のゲート変数 $q$ も同じ形の式に従うが、レート関数は膜電位ではなく $chi$ の関数である。$chi$ は、Ca#super[2+] 電流による流入と一定の割合の減衰によって、次の式で変化する。
$
  (d chi) / (d t) = - phi.alt overline(g)_"Ca" s^2 r (V - E_"Ca") - beta_chi chi
$ <eq-calcium>
$phi.alt$ は電流を濃度の変化に換算する係数、$beta_chi$ は減衰の速さである。

チャネルの種類は、コンパートメントの位置によって異なる（@tab-channels）。Na#super[+] 電流と遅延整流 K#super[+] 電流は細胞体とその近くの 4 つの樹状突起だけに、A 型 K#super[+] 電流は細胞体だけにある。このため、膜電位に影響する状態変数の数もコンパートメントごとに異なる。ここで状態変数とは、ある時刻の値から次の時刻の値を計算するために保持しなければならない変数を指し、Traub モデルでは膜電位、ゲート変数、$chi$ がこれにあたる。

#figure(
  table(
    columns: 6,
    align: (left, center, center, center, left, center),
    stroke: none,
    table.hline(),
    table.header([コンパートメント], [Na・DR], [A], [Ca・C・AHP], [状態変数], [数]),
    table.hline(stroke: 0.5pt),
    [細胞体（9）], [○], [○], [○], [$V, m, h, n, a, b, c, s, r, q, chi$], [11],
    [近くの樹状突起（6, 8, 10, 12）], [○], [], [○], [$V, m, h, n, c, s, r, q, chi$], [9],
    [ほかの樹状突起（12 個）], [], [], [○], [$V, c, s, r, q, chi$], [6],
    [両端（1, 19）], [], [], [], [$V$], [1],
    table.hline(),
  ),
  caption: [コンパートメントごとのチャネルの有無と、膜電位に影響する状態変数。括弧内はコンパートメントの番号を表す。],
) <tab-channels>

1 個のニューロン全体では、膜電位に影響する状態変数は 121 個になる。Traub モデルは、細胞体に注入する電流を強めるにつれて、発火の様式が周期的なバースト（短い間隔でまとまって起きる発火）から単発の発火の繰り返しへ移る性質を再現する @traub1991。発火の様式は細胞体と樹状突起の間を行き来する電流によって決まるため、サロゲートモデルには、1 つのコンパートメントの応答だけでなく、コンパートメントをつないだときの振る舞いを保つことが求められる。

== Kepler らの縮約 <kam>

Kepler、Abbott、Marder は、性質の似たゲート変数を 1 つの変数にまとめることで、ニューロンモデルの状態変数を減らす方法を提案した @kepler1992。以下では、この方法を 3 人の頭文字から KAM と呼ぶ。KAM の基本的な考え方は、ゲート変数を電位の単位に読み替えて互いに比べられるようにし、近い値をとるものを平均で代表させることである。

まず、@eq-gate を次のように書き直す。
$
  (d x_g) / (d t) = k_g (V) [overline(x)_g (V) - x_g], quad
  k_g = alpha_g + beta_g, quad
  overline(x)_g = alpha_g / (alpha_g + beta_g)
$ <eq-relax>
$g$ はゲート変数の種類を表す添字である。$overline(x)_g (V)$ は膜電位を $V$ に固定したときに $x_g$ が落ち着く値で定常値と呼び、$k_g (V)$ は定常値へ近づく速さである。定常値の曲線が単調であれば、ゲート変数の値 $x_g$ に対して、$overline(x)_g (v_g) = x_g$ を満たす電位 $v_g$ がただ 1 つ決まる。この $v_g$ を等価電位と呼ぶ（@fig-equivalent (a)）。

#equivalent <fig-equivalent>

$x_g = overline(x)_g (v_g)$ を@eq-relax に代入すると、等価電位の式が得られる。
$
  (d v_g) / (d t) = (k_g (V)) / (overline(x)'_g (v_g)) [overline(x)_g (V) - overline(x)_g (v_g)]
$ <eq-equivalent>
$overline(x)'_g$ は $overline(x)_g$ の電位による微分を表す。ここまでは変数の読み替えだけであり、近似は含まない。

次に、等価電位が互いに近いゲート変数の組 $cal(G)$ を選び、それらを重み付き平均 $psi = sum_(g in cal(G)) w_g v_g$ で代表させる。重み $w_g$ は、個々の等価電位と $psi$ とのずれが膜電位の式に与える影響が、ずれの一次の範囲で打ち消し合うように定める。
$
  w_g = D_g / (sum_(g' in cal(G)) D_(g')), quad
  D_g = (partial dot(V)) / (partial x_g) overline(x)'_g (psi)
$ <eq-weight>
$dot(V)$ は膜電位の時間微分であり、$D_g$ は等価電位を少し動かしたときに膜電位の変化の速さがどれだけ変わるかを表す。@eq-equivalent の $v_g$ を $psi$ に置き換えて平均すると、$psi$ の式は次のようになる。
$
  (d psi) / (d t) = sum_(g in cal(G)) w_g (k_g (V)) / (overline(x)'_g (psi)) [overline(x)_g (V) - overline(x)_g (psi)]
$ <eq-kam>
膜電位の式に必要なゲート変数の値は $x_g approx overline(x)_g (psi)$ として戻す（@fig-equivalent (b)）。これにより、組に含まれるゲート変数の数だけあった状態変数が $psi$ の 1 つになる。

この近似が成り立つには、次の 2 つの条件が必要である @kepler1992。
+ *膜電位への効きの向きがそろうこと。* $D_g$ の符号が組の中で同じであれば、重みはすべて正になり、$psi$ は等価電位の平均としての意味を持つ。
+ *定常値へ近づく速さがそろうこと。* $k_g$ が近ければ、等価電位は互いに近い値を保ちながら動く。
2 つ目の条件が満たされる程度は、次の量で見積もられる。値が 1 より十分に小さいほど、まとめることによる誤差が小さい。
$
  epsilon_g = (|sum_(g' in cal(G)) w_(g') k_(g') - k_g|) / (sum_(g' in cal(G)) k_(g'))
$ <eq-criterion>

KAM は元のモデルの式から計算だけで縮約したモデルを導くため、学習用のデータを必要とせず、$psi$ から個々のゲート変数の値を戻せる。一方で、速さのそろわないゲート変数を組に加えると、等価電位が 1 つの値で代表できなくなり、誤差が大きくなる。

== Universal Differential Equations <ude>

Universal Differential Equations（UDE）は、微分方程式のうち既知の部分は式のまま残し、未知の部分だけをデータから学習する関数で表す枠組みである @rackauckas2020。状態を $bold(u)$ とすると、一般に次の形で書かれる。
$
  (d bold(u)) / (d t) = f(bold(u), t, U_bold(theta) (bold(u), t))
$ <eq-ude>
$f$ は既知の式、$U_bold(theta)$ はパラメータ $bold(theta)$ を持つ学習する関数である。$U_bold(theta)$ には、ニューラルネットワークや、あらかじめ選んだ基底関数の線形和などを用いる。

パラメータは、@eq-ude を数値的に解いて得た軌道が観測した軌道に近づくように定める。観測した時刻を $t_n$、そのときの状態を $bold(u)_n$ とすると、損失関数は例えば $sum_n ||bold(u)(t_n; bold(theta)) - bold(u)_n||^2$ である。この損失関数の勾配は、数値解法の計算を逆向きにたどる誤差逆伝播などで求められる。各時刻の微分係数を個別に合わせる方法と異なり、誤差が時間とともに積み重なる影響も含めてパラメータを調整できる。

UDE は、変数を平均したり減らしたりして閉じなくなった式を、データで補う目的にも用いられる @rackauckas2020。神経科学でも、機構に基づく式と学習する関数を組み合わせる枠組みとして注目されており @elgazzar2025、イオン電流の一部をニューラルネットワークで表したニューロンモデルが提案されている @beck2026。

== 一致率 $Gamma$ <gamma>

2 つのニューロンモデルの出力を比べるとき、膜電位の差をそのまま平均すると、発火の時刻がわずかにずれただけで大きな誤差になる。ニューロンは主に発火によって情報を伝えるため、本研究では発火時刻の一致を測る Kistler らの一致率 $Gamma$ @kistler1997 を用いる。

元のモデルの発火数を $N_"orig"$、比べるモデルの発火数を $N_"model"$ とする。元のモデルの発火から前後 $Delta$ 以内に起きた、比べるモデルの発火の数を $N_"coinc"$ とすると、$Gamma$ は次の式で定義される。
$
  Gamma = (N_"coinc" - chevron.l N_"coinc" chevron.r) / (1/2 (N_"orig" + N_"model")) dot 1 / cal(N), quad
  chevron.l N_"coinc" chevron.r = (N_"orig" N_"model") / K, quad
  cal(N) = 1 - N_"orig" / K
$ <eq-gamma>
$K = T \/ (2 Delta)$ は、シミュレーションの長さ $T$ を幅 $2 Delta$ の区間に分けたときの区間の数である。$chevron.l N_"coinc" chevron.r$ は、$N_"model"$ 個の発火を $K$ 個の区間に無作為に置いたときに、偶然に一致する発火の数の期待値を表す。これを差し引くことで、発火数が多いだけで一致率が高くなることを防ぐ。$cal(N)$ は、発火が完全に一致したときに $Gamma = 1$ となるようにする係数である。

したがって、$Gamma = 1$ は発火時刻の完全な一致を、$Gamma = 0$ は無作為な発火と同じ程度の一致を表す。発火が抜けた場合にも、余分な発火が生じた場合にも $Gamma$ は下がる。
