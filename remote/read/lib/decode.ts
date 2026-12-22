// decoder の曲線（compressor/decode.json の、潜在 1 本 → ゲート）を読む：潜在の値からゲートを引くことと、KAM の曲線を逆に読んだ等価電位。

/** 潜在 1 本の decode の曲線（z は増える順）の上で、z = at のゲートの値を線形補間で読む。曲線の端の外は端の値。 */
export function decodeAt(z: number[], values: number[], at: number): number {
  if (at <= z[0]) return values[0];
  const last = z.length - 1;
  if (at >= z[last]) return values[last];
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (z[mid] <= at) lo = mid;
    else hi = mid;
  }
  return values[lo] + ((at - z[lo]) / (z[hi] - z[lo])) * (values[hi] - values[lo]);
}

/**
 * ゲートの値の列 x から、等価電位 v = x̄⁻¹(x) の列 [mV]（Kepler 1992 の §2）。KAM の decode の曲線（z は ψ の格子、values はそのゲートの x̄(ψ)）を逆に読む。
 * 値がそれまでの最大を越える格子点だけを使って（飽和した後の平らな所は捨てる）線形補間し、値域の外の x は端の電位に寄せる（Python の二分法と同じ）。
 */
export function equivalentOf(z: number[], values: number[], x: Float64Array): Float64Array {
  const sign = values[values.length - 1] > values[0] ? 1 : -1;
  const xs: number[] = [];
  const vs: number[] = [];
  for (let i = 0; i < z.length; i++) {
    const value = sign * values[i];
    if (xs.length > 0 && value <= xs[xs.length - 1]) continue;
    xs.push(value);
    vs.push(z[i]);
  }
  return x.map(value => (Number.isFinite(value) ? decodeAt(xs, vs, sign * value) : NaN));
}
