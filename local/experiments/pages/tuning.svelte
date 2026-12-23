<!-- 実験 tuning のページ。方式ごとの学習の手順（学習率か、SINDy の閾値）を同じ数だけ試し、既定値を決める。選ぶ物差しは、学習に使わない電流での窓の損失（KAM + 補正だけは、先に決めた値を確かめる）。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { CompareReply } from '../../../shared/api/compare.ts';
  import type { Learner } from '../../../shared/api/model.ts';
  import { ask } from '../../lib/app/api.ts';
  import { later } from '../../lib/app/selection.svelte.ts';
  import { lineChart } from '../../lib/draw/charts.ts';
  import { PALETTE, SERIES } from '../../lib/draw/palette.ts';
  import { axis, plot, PLOT_BASE, type Size } from '../../lib/draw/plot.ts';
  import { eq, tex } from '../../lib/draw/tex.ts';
  import Compare, { type Group, type Row } from './blocks/compare.svelte';
  import { experiment } from './blocks/context.ts';
  import { learner } from './blocks/learner.ts';
  import Page from './blocks/page.svelte';

  /** 方式と、試したつまみの値（モデルの名前の末尾と、見出し）。 */
  const RATES = [
    { suffix: '1e-4', value: '0.0001' },
    { suffix: '1e-3', value: '0.001' },
    { suffix: '1e-2', value: '0.01' },
  ];
  const THRESHOLDS = [
    { suffix: '1e-3', value: '0.001' },
    { suffix: '1e-2', value: '0.01' },
    { suffix: '1e-1', value: '0.1' },
  ];
  const SCALES = [
    { suffix: 'x01', value: '0.1 倍' },
    { suffix: 'x1', value: '1 倍' },
    { suffix: 'x10', value: '10 倍' },
  ];
  const METHODS = [
    { model: 'ae-sindy', label: 'AE + SINDy', knob: '閾値', tried: THRESHOLDS },
    { model: 'pca-sindy', label: 'PCA + SINDy', knob: '閾値', tried: THRESHOLDS },
    { model: 'galerkin-corrected', label: 'PCA + Galerkin + 補正', knob: '学習率', tried: RATES },
    { model: 'corrected', label: 'KAM + 補正', knob: '学習率', tried: RATES },
    { model: 'network', label: 'KAM + NN', knob: '段の学習率', tried: SCALES },
  ];
  const ROWS: Row[] = METHODS.flatMap(m => m.tried.map(t => ({ model: `${m.model}-${t.suffix}`, label: `${m.label}、${t.value}`, cells: [m.knob, t.value] })));
  const INPUT = 'validation';
  const GROUPS: Group[] = [{ label: '確かめの電流の種', columns: [10, 11, 12].map((seed, point) => ({ input: INPUT, point, label: String(seed) })) }];

  /** 学習の損失の図：学習率ごとに 1 本。まとめるゲートの組ごとに 1 枚。 */
  const PARTS = [
    { method: 'galerkin-corrected', group: 'h+n+a+c', label: 'PCA + Galerkin + 補正、soma' },
    { method: 'galerkin-corrected', group: 'h+n+c', label: 'PCA + Galerkin + 補正、樹状突起' },
    { method: 'corrected', group: 'h+n+a+c', label: 'KAM + 補正、soma' },
    { method: 'corrected', group: 'h+n+c', label: 'KAM + 補正、樹状突起' },
  ];

  const opened = experiment();
  let reply = $state.raw<CompareReply | string>();
  let found = $state.raw<(Learner | null)[][] | string>();
  $effect(() => {
    const view = opened.view;
    void opened.version;
    const stops = [
      later(
        () => ask('compare', { experiment: view.id, comp: 'soma' }),
        value => (reply = value),
      ),
      later(
        () => Promise.all(PARTS.map(p => Promise.all(RATES.map(rate => learner(view, `${p.method}-${rate.suffix}`, p.group))))),
        value => (found = value),
      ),
    ];
    return () => stops.forEach(stop => stop());
  });

  /** 試した値ごとの窓の損失：電流の種ごとの値と、その平均。発散して測れない種があれば平均は無し。 */
  function lossesOf(r: CompareReply, method: (typeof METHODS)[number]) {
    const cells = r.series.find(s => s.input === INPUT)?.cells ?? {};
    return method.tried.map(t => {
      const each = (cells[`${method.model}-${t.suffix}`] ?? []).map(c => c.loss);
      const known = each.filter(loss => loss !== null);
      const mean = known.length === 3 ? known.reduce((a, b) => a + b, 0) / 3 : null;
      return { value: t.value, known, mean };
    });
  }

  /** 1 つの方式の、試した値ごとの窓の損失。濃い点が 3 本の平均、輪が一番小さい（選ぶ）値。 */
  function lossChart({ width, height }: Size, losses: ReturnType<typeof lossesOf>, knob: string): Element {
    const each = losses.flatMap(l => l.known.map(loss => ({ value: l.value, loss })));
    const means = losses.flatMap(l => (l.mean === null ? [] : [{ value: l.value, loss: l.mean }]));
    const best = means.filter(m => m.loss === Math.min(...means.map(x => x.loss)));
    return Plot.plot({
      ...PLOT_BASE,
      width,
      height,
      x: { type: 'point', domain: losses.map(l => l.value), label: knob, labelArrow: 'none' },
      y: { ...axis('窓の損失'), domain: [0, 1.1 * Math.max(1e-9, ...each.map(p => p.loss))], grid: true },
      marks: [
        Plot.dot(each, { x: 'value', y: 'loss', r: 3, fill: SERIES[1], fillOpacity: 0.35 }),
        Plot.line(means, { x: 'value', y: 'loss', stroke: SERIES[1] }),
        Plot.dot(means, { x: 'value', y: 'loss', r: 4, fill: SERIES[1] }),
        Plot.dot(best, { x: 'value', y: 'loss', r: 9, stroke: PALETTE.ink, strokeWidth: 1.5 }),
      ],
    });
  }

  function historyChart(size: Size, learners: (Learner | null)[]): Element {
    const histories = learners.map(l => (l && 'history' in l.rhs ? l.rhs.history : []));
    const points = histories.flat();
    return lineChart(size, {
      traces: histories.map((history, i) => ({ label: RATES[i]!.value, points: history.map(([x, y]) => ({ x, y })), color: SERIES[i + 1] })),
      xDomain: [0, Math.max(1, ...points.map(([x]) => x))],
      yDomain: [0, 1.1 * Math.max(1e-9, ...points.map(([, y]) => y))],
      xLabel: '学習の回数',
      yLabel: '学習の損失',
    });
  }
</script>

<Page question="方式ごとに同じ数だけ試すと、学習に使わない電流で膜電位が一番合うのはどの値か">
  {#if typeof reply === 'string'}
    <p class="note">読めなかった：{reply}</p>
  {:else if reply}
    {@const r = reply}
    <div class="grid gap-6 md:grid-cols-3">
      {#each METHODS as method (method.model)}
        <figure class="m-0 min-w-0">
          <figcaption class="text-sm"><strong>{method.label}</strong></figcaption>
          <div style:--plot-height="200" {@attach plot(size => lossChart(size, lossesOf(r, method), method.knob))}></div>
        </figure>
      {/each}
    </div>
  {:else}
    <p class="note">読み込み中</p>
  {/if}
  <p class="caption">学習にもほかの実験にも使わない揺らぐ電流 3 本での、20 ms の窓の膜電位の損失。薄い点が 1 本ずつ、濃い点が平均、輪が平均の一番小さい値。KAM + 補正のほかは、輪の値を既定にする。</p>
  <p>AE + SINDy、PCA + SINDy、PCA + Galerkin + 補正の輪は、試した範囲の端にある。外にもっと良い値があるかもしれない。</p>

  <h3>選ぶ物差し</h3>
  <p>窓ごとに元の状態から走らせた膜電位 {@html tex`\hat V`} の、元の {@html tex`V`} とのずれ。学習で下げる量と同じ形なので、学習をしない方式にもそのまま測れる。</p>
  {@html eq`L = \frac{\left\langle (\hat V - V)^2 \right\rangle}{\mathrm{Var}(V)}`}
  <p>Γ はほかの実験で確かめる量なので、選ぶのには使わない。例外は KAM + 補正で、既定の学習率 0.001 と 100 回は、この実験より前に、揺らぐ電流での Γ を見て決めた。</p>

  <h3>発火の時刻の一致</h3>
  <Compare fields={['つまみ', '値']} rows={ROWS} groups={GROUPS} />
  <p>KAM + 補正では、窓の損失は 0.01 と 0.001 でほとんど差が無いのに、Γ は 0.01 で大きく落ちる。窓の損失は 20 ms の中の形を、Γ は長く走らせた発火の時刻を見るので、窓の中で合っても時刻は合うとは限らない。</p>

  <h3>学習の回数</h3>
  {#if typeof found === 'string'}
    <p class="note">読めなかった：{found}</p>
  {:else if found}
    {@const all = found}
    <div class="grid gap-6 md:grid-cols-2">
      {#each PARTS as part, i (part.label)}
        <figure class="m-0 min-w-0">
          <figcaption class="text-sm"><strong>{part.label}</strong></figcaption>
          <div style:--plot-height="200" {@attach plot(size => historyChart(size, all[i]!))}></div>
        </figure>
      {/each}
    </div>
  {:else}
    <p class="note">読み込み中</p>
  {/if}
  <p class="caption">学習の前に決めた同じ窓で、10 回ごとに測った損失。線は学習率ごとで、どれも方式の既定の回数まで。</p>

  <h3>どの値でも変えない手順</h3>
  <ul>
    <li>置き換える 5 区画の軌道で学ぶ。soma だけを切り離すと、隣の区画との電流の出入りが学習データに入らない。</li>
    <li>窓の頭の {@html tex`\psi`} は、イオン電流が元と同じになる値に置く。まとめたゲートの平均で置くと、窓の頭で膜電位の速さが飛ぶ。</li>
    <li>補正は、各時刻の正しい速さに直接合わせず、走らせた膜電位に合わせる。各時刻の小さなずれは、走らせると積もる。</li>
  </ul>
</Page>
