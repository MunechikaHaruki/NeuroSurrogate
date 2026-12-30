// 図：1 コンパートメントの等価回路。隣の traub-circuit.svg は traub-circuit.py が描く。
#let traub-circuit = figure(
  image("traub-circuit.svg", width: 60%),
  caption: [$i$ 番目のコンパートメントの等価回路。$V_i$ は細胞の内側と外側の電位差、$I_"inj"$ は外から注入する電流を表す。イオン電流は漏れ電流、Na#super[+] 電流、遅延整流 K#super[+] 電流だけを描き、残りは省略した。],
)
