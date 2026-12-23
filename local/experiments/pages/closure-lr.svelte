<!-- 実験 closure-lr のページ。補正の学習率を 10 倍にしたときの、学習の損失と Γ。 -->
<script lang="ts">
  import type { Learner } from '../../../shared/api/model.ts';
  import { later } from '../../lib/app/selection.svelte.ts';
  import { lineChart } from '../../lib/draw/charts.ts';
  import { SERIES } from '../../lib/draw/palette.ts';
  import { plot, type Size } from '../../lib/draw/plot.ts';
  import { eq, tex } from '../../lib/draw/tex.ts';
  import Compare, { type Group, type Row } from './blocks/compare.svelte';
  import { experiment } from './blocks/context.ts';
  import { learner } from './blocks/learner.ts';
  import Page from './blocks/page.svelte';

  const SLOW = 'kam-closure-cells(anchor=true)';
  const FAST = 'kam-closure-cells-trial(lr=0.01,steps=100)';
  const ROWS: Row[] = [
    { model: 'kam-cells', label: 'KAM', cells: ['学ばない'] },
    { model: SLOW, label: 'KAM + 補正（載せる値）', cells: ['0.001'] },
    { model: FAST, label: 'KAM + 補正（10 倍）', cells: ['0.01'] },
  ];
  const STEADY = 'traub19NaDR-steady(duration=2000,value=3.01+9.04+15.06)';
  const GROUPS: Group[] = [
    { label: '19 区画', columns: [{ input: 'traub19NaDR-kistler(mean=15,sigma=20)', label: '揺らぐ' }] },
    {
      label: '19 区画、一定の電流',
      note: '時刻のずれが積もり、低く出る',
      columns: [
        { input: STEADY, point: 0, label: '0.1 nA' },
        { input: STEADY, point: 1, label: '0.3 nA' },
        { input: STEADY, point: 2, label: '0.5 nA' },
        { input: 'traub19NaDRc14-steady(duration=2000,value=68.56)', label: '樹状突起' },
      ],
    },
    { label: 'soma だけ', columns: [{ input: 'traub1-quasi', label: '準周期' }] },
  ];

  /** 損失の図：まとめるゲートの組ごとに 1 枚、学習率ごとに 1 本。値は学習の前に決めた同じ窓で測った、膜電位の二乗誤差（元の膜電位の分散で割ったもの）。 */
  const PARTS = [
    { group: 'h+n+a+c', label: 'soma の補正' },
    { group: 'h+n+c', label: '樹状突起の補正' },
  ];
  const LINES = [
    { model: SLOW, label: '学習率 0.001' },
    { model: FAST, label: '学習率 0.01' },
  ];
  const opened = experiment();
  let found = $state.raw<(Learner | null)[][] | string>();
  $effect(() => {
    const view = opened.view;
    void opened.version;
    return later(
      () => Promise.all(PARTS.map(g => Promise.all(LINES.map(l => learner(view, l.model, g.group))))),
      value => (found = value),
    );
  });

  function chart(size: Size, learners: (Learner | null)[]): Element {
    const histories = learners.map(l => (l && 'history' in l.rhs ? l.rhs.history : []));
    const points = histories.flat();
    return lineChart(size, {
      traces: histories.flatMap((history, i) => {
        const trace = { label: LINES[i]!.label, points: history.map(([x, y]) => ({ x, y })), color: SERIES[i + 1] };
        return [trace, { ...trace, dots: true }];
      }),
      xDomain: [0, Math.max(1, ...points.map(([x]) => x))],
      yDomain: [0, 1.1 * Math.max(1e-9, ...points.map(([, y]) => y))],
      xLabel: '学習の回数',
      yLabel: '窓の膜電位の損失',
    });
  }
</script>

<Page question="補正の学習率を 10 倍に上げると、同じ 100 回の学習で元の発火にもっと近づくか">
{#if typeof found === 'string'}
  <p class="note">読めなかった：{found}</p>
{:else if found}
  {@const all = found}
  <div class="grid gap-6 md:grid-cols-2">
    {#each PARTS as g, i (g.label)}
      <figure class="m-0 min-w-0">
        <figcaption class="text-sm"><strong>{g.label}</strong></figcaption>
        <div style:--plot-height="240" {@attach plot(size => chart(size, all[i]!))}></div>
      </figure>
    {/each}
  </div>
{:else}
  <p class="note">読み込み中</p>
{/if}
  <p class="caption">学習の前に決めた同じ窓で、10 回ごとに測った損失。0 回は補正なしの KAM。</p>

  <h3>発火の時刻の一致</h3>
  <Compare fields={['学習率']} rows={ROWS} groups={GROUPS} />
  <p>損失は 20 ms の窓の中だけ、Γ は 2 s を通して測る。窓の損失が下がっても、長く走らせた発火の時刻が合うとは限らないので、両方を見る。</p>

  <h3>学習率が決めるもの</h3>
  <p>学ぶのは補正 {@html tex`(\psi - V)\sum_k \xi_k\,\theta_k(\psi, V)`} の係数 {@html tex`\xi`}。窓ごとに元の状態から走らせた膜電位 {@html tex`\hat V`} の、元の {@html tex`V`} とのずれを下げる。</p>
  {@html eq`L(\xi) = \frac{\left\langle \left(\hat V(t;\, \xi) - V(t)\right)^2 \right\rangle}{\mathrm{Var}(V)}`}
  <p>項 {@html tex`\theta_k`} は学習データの上での大きさでそろえてあるので、学習率は、どの項でも、1 回の更新で補正が変わる量をそのまま決める。更新は Adam、1 回に使う窓は 32 本。</p>
</Page>
