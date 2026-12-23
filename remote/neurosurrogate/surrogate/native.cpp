// 前進 Euler でネットを解き、窓の膜電位の損失の勾配を逆伝播で求める実行部。
// native.py が、区画の右辺とその VJP を書き出したものと、区画のつながりの表を、下の KERNELS と TABLES の行に埋めて使う。
// 8 本 (窓か電流) を 1 つのベクトルで並べて解き、組ごとにスレッドへ配る。
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <vector>
#if defined(__AVX512F__) && defined(__GLIBC__)
#include <immintrin.h>
#endif
#ifdef _OPENMP
#include <omp.h>
#endif
#define LANES 8
typedef double Vec __attribute__((vector_size(64)));
typedef decltype(Vec{} > Vec{}) Mask;  // 比較の結果の型 (処理系で long か long long)
static inline Vec all(double a) { return Vec{a, a, a, a, a, a, a, a}; }
#if defined(__AVX512F__) && defined(__GLIBC__)
extern "C" {
__m512d _ZGVeN8v_exp(__m512d);
__m512d _ZGVeN8v_tanh(__m512d);
__m512d _ZGVeN8v_expm1(__m512d);
}
static inline Vec vexp(Vec a) { return (Vec)_ZGVeN8v_exp((__m512d)a); }
static inline Vec vtanh(Vec a) { return (Vec)_ZGVeN8v_tanh((__m512d)a); }
static inline Vec vexpm1(Vec a) { return (Vec)_ZGVeN8v_expm1((__m512d)a); }
#else
static inline Vec vexp(Vec a) { for (int k = 0; k < LANES; k++) a[k] = std::exp(a[k]); return a; }
static inline Vec vtanh(Vec a) { for (int k = 0; k < LANES; k++) a[k] = std::tanh(a[k]); return a; }
static inline Vec vexpm1(Vec a) { for (int k = 0; k < LANES; k++) a[k] = std::expm1(a[k]); return a; }
#endif
static inline Vec sel(Mask m, Vec a, Vec b) { return m ? a : b; }
static inline Vec vmax(Vec a, Vec b) { return sel(a > b, a, b); }
static inline Vec vmin(Vec a, Vec b) { return sel(a < b, a, b); }
//TABLES//
//KERNELS//
struct Net {
  Vec constants[COMPS][CONSTANTS];
  Vec weights[SETS][WEIGHTS];
  explicit Net(const double* w) {
    for (int i = 0; i < COMPS; i++) for (int j = 0; j < CONSTANTS; j++) constants[i][j] = all(CONSTANT[i][j]);
    for (int s = 0; s < SETS; s++) for (int j = 0; j < WEIGHTS; j++) weights[s][j] = all(w[s * WEIGHTS + j]);
  }
};
// 隣の区画から流れ込む電流密度と、注入
static inline void inflow(const Vec* x, Vec inject, Vec* u) {
  for (int i = 0; i < COMPS; i++) u[i] = all(0);
  for (int e = 0; e < EDGES; e++) {
    const int a = EDGE[e][0], b = EDGE[e][1];
    const Vec flow = all(AXIAL[e]) * (x[AT[b]] - x[AT[a]]);
    u[a] += flow / all(AREA[a]);
    u[b] -= flow / all(AREA[b]);
  }
  u[STIM] += inject;
}
static inline void advance(const Net& net, const Vec* x, Vec* next, Vec inject) {
  Vec u[COMPS], d[STATES];
  inflow(x, inject, u);
  for (int i = 0; i < COMPS; i++) {
    forward(KIND[i], net.weights[SET[i]], net.constants[i], u[i], x + AT[i], d);
    for (int j = 0; j < COUNT[i]; j++) next[AT[i] + j] = x[AT[i] + j] + all(DT) * d[j];
  }
}
static inline Vec gather(const double* a, long stride, int first, int n) {
  Vec v;
  for (int k = 0; k < LANES; k++) v[k] = a[(first + k < n ? first + k : n - 1) * stride];
  return v;
}
// n 本の窓 (長さ steps) の、置き換えた区画の膜電位の二乗誤差 (scale を掛けた平均) losses と、重みでの勾配 total。
// cap > 0 なら窓の損失を cap·tanh(損失/cap) に抑え、clip > 0 なら窓ごとの勾配の長さを抑える。
extern "C" void gradient(int n, int steps, const double* w, const double* starts, const double* currents,
                         const double* targets, double scale, double cap, double clip, double* total, double* losses) {
  const Net net(w);
  const int groups = (n + LANES - 1) / LANES;
  std::vector<double> parts((size_t)groups * SETS * WEIGHTS, 0.0);
#pragma omp parallel num_threads(std::min(groups, omp_get_max_threads()))
  {
    Vec* x = (Vec*)aligned_alloc(64, sizeof(Vec) * TOTAL * (long)(steps + 1));
#pragma omp for schedule(dynamic, 1)
    for (int g = 0; g < groups; g++) {
      const int first = g * LANES;
      Vec sum = all(0);
      for (int j = 0; j < TOTAL; j++) x[j] = gather(starts + j, TOTAL, first, n);
      for (int t = 0; t < steps; t++) {
        const Vec* now = x + (long)t * TOTAL;
        for (int r = 0; r < TARGETS; r++) {
          const Vec e = now[AT[TARGET[r]]] - gather(targets + (long)t * TARGETS + r, (long)steps * TARGETS, first, n);
          sum += e * e;
        }
        advance(net, now, x + (long)(t + 1) * TOTAL, gather(currents + t, steps, first, n));
      }
      const double norm = scale / ((double)TARGETS * steps);
      Vec factor;
      for (int k = 0; k < LANES; k++) {
        const double loss = sum[k] * norm;
        const bool used = first + k < n, fine = std::isfinite(loss);
        if (used) losses[first + k] = fine ? loss : 1e9;
        const double h = cap > 0 ? std::tanh(loss / cap) : 0.0;
        factor[k] = used && fine ? (1.0 - h * h) * norm * 2.0 : 0.0;
      }
      Vec back[TOTAL], grad[SETS][WEIGHTS];
      memset(back, 0, sizeof(back));
      memset(grad, 0, sizeof(grad));
      for (int t = steps - 1; t >= 0; t--) {
        const Vec* now = x + (long)t * TOTAL;
        if (t < steps - 1) {
          Vec u[COMPS], into[COMPS], before[TOTAL], d[STATES];
          inflow(now, gather(currents + t, steps, first, n), u);
          for (int i = 0; i < COMPS; i++) {
            backward(KIND[i], net.weights[SET[i]], net.constants[i], u[i], now + AT[i], back + AT[i], d, into[i], grad[SET[i]]);
            for (int j = 0; j < COUNT[i]; j++) before[AT[i] + j] = back[AT[i] + j] + all(DT) * d[j];
          }
          for (int e = 0; e < EDGES; e++) {
            const int a = EDGE[e][0], b = EDGE[e][1];
            const Vec flow = all(DT * AXIAL[e]) * (into[a] / all(AREA[a]) - into[b] / all(AREA[b]));
            before[AT[b]] += flow;
            before[AT[a]] -= flow;
          }
          memcpy(back, before, sizeof(back));
        }
        for (int r = 0; r < TARGETS; r++) {
          const Vec e = now[AT[TARGET[r]]] - gather(targets + (long)t * TARGETS + r, (long)steps * TARGETS, first, n);
          back[AT[TARGET[r]]] += factor * e;
        }
      }
      for (int k = 0; k < LANES; k++) {
        double length = 0;
        for (int s = 0; s < SETS; s++) for (int j = 0; j < WEIGHTS; j++) length += std::pow(grad[s][j][k] * DT, 2);
        length = std::sqrt(length);
        if (!std::isfinite(length) || factor[k] == 0) continue;
        const double keep = clip > 0 && length > clip ? clip / length : 1.0;
        for (int s = 0; s < SETS; s++)
          for (int j = 0; j < WEIGHTS; j++) parts[((size_t)g * SETS + s) * WEIGHTS + j] += grad[s][j][k] * DT * keep / n;
      }
    }
    free(x);
  }
  // 足す順をスレッドの割り当てに依らせない (同じ spec が同じ重みになるように)
  for (int g = 0; g < groups; g++)
    for (int j = 0; j < SETS * WEIGHTS; j++) total[j] += parts[(size_t)g * SETS * WEIGHTS + j];
}
