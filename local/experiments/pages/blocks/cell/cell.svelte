<!-- 1 マスの中身（口 inputs）。結果の表（../compare.svelte）で押したマス（系列・掃引の点・モデル）について、上から
  元の波形との重なり（注入電流、膜電位、発火の帯、発火の数と Γ）、
  なぜずれるか（元のモデルとの 1 組。中身は縮約の系統で分かれ、ここは系統の中身を知らずに置くだけ：学習した縮約は ./why-learned.svelte、KAM は ./why-kam.svelte）、
  畳んだ 2 つ：学習で決まったもの（./fitted.svelte。学習したモデルだけ）と、元のモデルの全部のゲート（./original.svelte）。
  なぜずれるかの時間の範囲は、選ぶまでは元の発火から最初に外れた所の周り。範囲を選べば、どちらの図もその範囲を描き、線もその範囲で間引き直す。
  モデルの呼び名 labels は表と同じもの。 -->
<script lang="ts">
  import type { InputsReply, SpikeTrain } from '../../../../../shared/api/inputs.ts';
  import type { Window } from '../../../../../shared/api/common.ts';
  import WhyKam from './why-kam.svelte';
  import WhyLearned from './why-learned.svelte';
  import Original from './original.svelte';
  import Zoom from './zoom.svelte';
  import Fitted from './fitted.svelte';
  import { experiment } from '../context.ts';
  import { isSteadySweep, rateCurves } from '../../../../lib/draw/rate.ts';
  import { SERIES } from 'svx-kit/palette';
  import { plot } from '../../../../lib/draw/plot.ts';
  import { later, SETTLE } from '../../../../lib/app/selection.svelte.ts';
  import { ask } from '../../../../lib/app/api.ts';
  import { lineChart, responseChart, seriesLegend, spikeRowChart, stimulusChart, valueExtent, type SpikeMark } from '../../../../lib/draw/charts.ts';
  import Card from 'svx-kit/Card.svelte';
  import { summaryValue } from '../../../../lib/draw/text.ts';

  let {
    input,
    point,
    model,
    overlay,
    labels: names,
    onOverlay,
  }: {
    /** 押したマスの系列、掃引の点の番号、モデル。 */
    input: string;
    point: number;
    model: string;
    /** 一緒に重ねるモデル。 */
    overlay: string[];
    /** モデルの名前 → 表と同じ呼び名。表に無いモデルは重ねる相手に出さない。 */
    labels: Record<string, string>;
    onOverlay: (models: string[]) => void;
  } = $props();

  const opened = experiment();
  const view = $derived(opened.view);
  const measures = $derived(opened.measures);
  const nameOf = (m: string) => names[m] ?? m;
  /** 比べる区画。 */
  let comp = $state('soma');

  /** この系列で回し終えたモデル（宣言の順）。 */
  const done = $derived(view.pairs.filter(p => p.input === input && p.state === 'done').map(p => p.model));
  /** 描くモデル。選んだモデルが先頭。実験を読み直しても中身が同じなら頼み直さないよう、並びは文字の鍵を挟んで持つ。 */
  const shownKey = $derived([model, ...overlay.filter(m => m !== model)].filter(m => done.includes(m)).join('\n'));
  const shown = $derived(shownKey ? shownKey.split('\n') : []);
  const entry = $derived(view.models.find(m => m.name === model));
  const viewId = $derived(view.id);

  /** 選んだ時間の範囲。undefined は、重なりは全体、なぜずれるかは最初にずれた所の周り。系列を替えたら戻す。 */
  let range = $state<Window | undefined>();
  $effect.pre(() => {
    void input;
    range = undefined;
  });

  /** 系列の答え。選び直しても、新しい答えが届くまで前の答えを残す（空にするとページが縮み、表示位置が飛ぶ）。 */
  let reply = $state.raw<InputsReply | string>();
  $effect(() => {
    const request = { experiment: viewId, input, comp, models: shown, window: range };
    void opened.version;
    return later(
      () => ask('inputs', request),
      value => (reply = value),
      range ? SETTLE : 0,
    );
  });
  /** 掃引の点の番号。 */
  const k = $derived(typeof reply === 'object' ? Math.min(point, reply.points.length - 1) : 0);

  /** 発火の時刻が最初に元から外れた所：元のモデルと選んだモデルの、相手に ±Δ 以内の発火が無い最初の発火 [ms]。無ければ undefined。 */
  const firstMiss = $derived.by(() => {
    if (typeof reply !== 'object') return undefined;
    const original = reply.spikes.original[k]?.times ?? [];
    const own = reply.spikes.columns[model]?.[k]?.times ?? [];
    const lonely = (from: number[], to: number[]) => from.find(t => !to.some(u => Math.abs(u - t) <= measures.coincidenceWindow));
    const misses = [lonely(original, own), lonely(own, original)].filter(t => t !== undefined);
    return misses.length > 0 ? Math.min(...misses) : undefined;
  });
  /** なぜずれるかの時間の範囲。 */
  const why = $derived.by((): Window => {
    const duration = typeof reply === 'object' ? reply.input.duration : 0;
    if (range) return range;
    if (firstMiss === undefined) return [0, duration];
    const start = Math.max(0, Math.min(firstMiss - 40, duration - 100));
    return [start, Math.min(duration, start + 100)];
  });

  /** 選んだマスの 1 組。 */
  let detail = $state.raw<InputsReply | string>();
  $effect(() => {
    if (typeof reply !== 'object' || reply.input.name !== input || !done.includes(model) || k < 0) return;
    const request = { experiment: viewId, input, comp, models: [model], waves: false, pair: { model, point: k, zoom: [...why] as Window } };
    void opened.version;
    return later(
      () => ask('inputs', request),
      value => (detail = value),
      SETTLE,
    );
  });
  /** 1 組の枠の直前の高さ [px]。読んでいる間はこの高さを残す。 */
  let pairHeight = $state(0);

  /** 発火の帯でマウスを置いた発火と、図の中の横の位置 [px]。 */
  let picked = $state<{ spike: SpikeMark; x: number } | null>(null);
  let rowWidth = $state(0);

  /** 描く発火（元のモデルと、発散していない列）。名前は膜電位の線と同じ。 */
  function trainsAt(r: InputsReply): { label: string; train: SpikeTrain }[] {
    const found = [{ label: '元のモデル', train: r.spikes.original[k] }];
    for (const c of r.columns) if (!r.points[k].diverged.includes(c.model)) found.push({ label: nameOf(c.model), train: r.spikes.columns[c.model]?.[k] });
    return found.filter(t => t.train);
  }
  /** 吹き出しの表の行。マウスを置いた発火と同じ番号の、線ごとの AP の特徴量（列が 1 本なら元のモデルとの差も）。 */
  function spikeRows(trains: { label: string; train: SpikeTrain }[], index: number): { key: string; values: string[] }[] {
    return Object.keys(trains[0]?.train.features ?? {}).map(key => {
      const values = trains.map(t => t.train.features[key]?.[index] ?? null);
      const [o, m] = values;
      return { key, values: [...values.map(summaryValue), ...(values.length === 2 ? [summaryValue(o === null || m === null ? null : o - m)] : [])] };
    });
  }

  /** 畳みの開け閉め。開いたときに初めて読む。 */
  let learned = $state(false);
  let wide = $state(false);

  /** 膜電位の図の高さ [px]。注入電流の図（stimulusChart）は軸を持たずにこの真上に詰める。 */
  const VOLTAGE_HEIGHT = 260;
</script>

{#if !done.includes(model)}
  <p class="note">まだ回し終えていない。</p>
{:else if typeof reply === 'string'}
  <p class="note">{reply}</p>
{:else if !reply}
  <p class="note">読み込み中</p>
{:else}
  {@const r = reply}
  {@const domain = range ?? ([0, r.input.duration] as Window)}
  {@const labels = ['元のモデル', ...r.columns.map(c => nameOf(c.model))]}
  {@const guides = [{ label: '刺激', tone: 'muted' as const, x: r.input.stimulus }]}
  {@const currents = r.points.map(p => ({ label: 'I_ext', points: p.current }))}
  {@const voltages = r.points.map(p => p.voltages.map(v => ({ label: v.model === null ? '元のモデル' : nameOf(v.model), points: v.points, dashed: v.model !== null })))}
  {@const lost = r.points[k]?.lost ?? false}
  {@const others = done.filter(m => m !== model && m in names)}

  <Card kicker="内訳" title="元の波形との重なり" subtitle={`${comp} の膜電位。実線が元のモデル、破線が置き換えたモデル。発火の帯の縦線にマウスを置くと、その発火の特徴量が出る`}>
    {#snippet controls()}
      <Zoom zoom={domain} duration={r.input.duration} onZoom={w => (range = w)} whole />
      <button type="button" disabled={firstMiss === undefined} onclick={() => (range = range ? undefined : why)}>{range ? '全体に戻す' : '最初にずれた所を拡大'}</button>
      <label class="control"
        ><span>区画</span><select bind:value={comp}
          >{#each r.input.comps as c (c)}<option value={c}>{c}</option>{/each}</select
        ></label
      >
      {#if others.length > 0}
        <fieldset class="control basis-full">
          <legend>一緒に重ねるモデル</legend>
          <div>
            {#each others as m (m)}
              <label><input type="checkbox" checked={overlay.includes(m)} onchange={e => onOverlay(e.currentTarget.checked ? [...overlay, m] : overlay.filter(x => x !== m))} />{nameOf(m)}</label>
            {/each}
          </div>
        </fieldset>
      {/if}
    {/snippet}
    <table>
      <thead><tr><th>線</th><th>発火の数</th><th>元と一致した数</th><th>うち偶然の分</th><th>Γ</th></tr></thead>
      <tbody>
        <tr><td><span class="swatch" style:background={SERIES[0]}></span>元のモデル</td><td class="font-mono">{lost ? '発散' : r.points[k].fired}</td><td></td><td></td><td></td></tr>
        {#each r.columns as c, i (c.model)}
          {@const row = r.crossings[c.model]?.[k]}
          {@const g = row?.gamma}
          <tr
            ><td class="font-mono"><span class="swatch" style:background={SERIES[(i + 1) % SERIES.length]}></span>{nameOf(c.model)}</td>{#if !row}<td colspan="4">—</td>{:else if row.diverged}<td colspan="4">発散</td>{:else}<td class="font-mono">{row.count[1]}</td><td class="font-mono">{g ? g.matched : '—'}</td><td class="font-mono">{g ? g.expected.toFixed(1) : '—'}</td><td class="font-mono font-semibold">{g ? g.value.toFixed(2) : '—'}</td>{/if}</tr
          >
        {/each}
      </tbody>
    </table>
    <div {@attach plot(size => stimulusChart(size, { traces: [currents[k]], xDomain: domain, yDomain: valueExtent(currents), yLabel: r.input.unit ? `I (${r.input.unit})` : 'I', guides }))}></div>
    <div {@attach plot(size => responseChart({ width: size.width, height: VOLTAGE_HEIGHT }, { traces: voltages[k], labels, xDomain: domain, yDomain: valueExtent(voltages.filter((_, p) => !r.points[p].lost).flat()), xLabel: '時間 (ms)', yLabel: 'V (mV)', guides }))}></div>
    {@const trains = trainsAt(r)}
    {@const marks = trains.flatMap(t => t.train.times.map((time, index) => ({ label: t.label, index, t: time })))}
    <div class="relative" bind:clientWidth={rowWidth}>
      <div {@attach plot(size => spikeRowChart(size, { spikes: marks, labels, xDomain: domain, onPick: p => (picked = p) }))}></div>
      {#if picked}
        {@const p = picked}
        <div class="not-prose pointer-events-none absolute bottom-full z-10 rounded-md border border-line bg-paper px-2 py-1 text-[11px] whitespace-nowrap shadow-md" style:left={`${p.x}px`} style:transform={p.x > rowWidth / 2 ? 'translateX(-100%)' : 'none'}>
          <table class="m-0 [&_td]:px-1.5 [&_td]:py-px [&_td]:text-right [&_td:first-child]:text-left [&_th]:px-1.5 [&_th]:text-right [&_th:first-child]:text-left">
            <thead>
              <tr>
                <th>#{p.spike.index}・{p.spike.t.toFixed(2)} ms</th>
                {#each trains as t (t.label)}<th>{t.label}</th>{/each}
                {#if trains.length === 2}<th>差</th>{/if}
              </tr>
            </thead>
            <tbody>
              {#each spikeRows(trains, p.spike.index) as row (row.key)}
                <tr
                  ><td>{row.key}</td>{#each row.values as value, i (i)}<td>{value}</td>{/each}</tr
                >
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
    {#if isSteadySweep(r.input)}
      {@const curves = rateCurves(r)}
      {@const top = Math.max(1, ...curves.flatMap(c => c.points.map(p => p.y))) * 1.1}
      <details>
        <summary class="cursor-pointer text-xs text-subtle">電流の強さと発火率（i-f カーブ）</summary>
        <div {@attach plot(() => seriesLegend(curves.map(c => c.label)))}></div>
        <div
          {@attach plot(size =>
            lineChart(size, {
              traces: curves.flatMap((c, i) => [
                { ...c, color: SERIES[i % SERIES.length], dashed: i > 0 },
                { ...c, color: SERIES[i % SERIES.length], dots: true },
              ]),
              xDomain: [r.input.values[0], r.input.values[r.input.values.length - 1]],
              yDomain: [0, top],
              xLabel: r.input.unit ? `注入電流 (${r.input.unit})` : '注入電流',
              yLabel: '発火率 (Hz)',
              legend: false,
            }),
          )}
        ></div>
        <p class="note">刺激の窓（{r.input.stimulus[0]}–{r.input.stimulus[1]} ms）の平均の発火率。発火の時刻がずれても、頻度が合えば線は重なる。発散した点は落とす。</p>
      </details>
    {/if}
    {#snippet info()}
      <p>発火は膜電位が {measures.spikeLine} mV を上向きに横切ること。Γ = (N_coinc − N_model N_orig / K) / ((N_orig + N_model) / 2) / (1 − N_orig / K)（Kistler et al. 1997 の式 (4.1)）。N_coinc は元の発火の ±Δ 以内に置き換えたモデルも発火した数（元と一致した数）、K は系列の長さを幅 2Δ で割ったビンの数、N_model N_orig / K は発火の時刻が無関係なときに偶然一致する数。</p>
      <p>「最初にずれた所」は、元のモデルと選んだモデルのどちらかの発火のうち、相手に ±{measures.coincidenceWindow} ms 以内の発火が無い最初のもの。発火の帯は波形の山の時刻で描く。膜電位の縦軸は掃引の全点で揃える。</p>
    {/snippet}
  </Card>

  {@const pair = typeof detail === 'object' ? detail.pair : null}
  {@const ready = pair && pair.model === model && !lost ? pair : null}
  {@const scope = `${nameOf(model)}、${comp}、${why[0].toFixed(0)}–${why[1].toFixed(0)} ms${!range && firstMiss !== undefined ? '（最初にずれた所の周り）' : ''}`}
  <!-- 読んでいる間は直前の高さを残す。1 組が 1 行に縮むとページが短くなり、選んでいる最中に表示位置が動くため。 -->
  <div bind:clientHeight={pairHeight} style:min-height={ready || typeof detail === 'string' || lost ? undefined : `${pairHeight}px`}>
    {#if typeof detail === 'string'}
      <p class="note">1 組を読めなかった：{detail}</p>
    {:else if lost}
      <p class="note">元のモデル自身が発散しているので、ずれの内訳は出さない。</p>
    {:else if !ready}
      <p class="note">ずれの内訳を読んでいる。</p>
    {:else if ready.family === 'kam'}
      <WhyKam pair={ready} {scope} domain={why} {comp} />
    {:else}
      <WhyLearned pair={ready} {scope} domain={why} {comp} onTrain={entry ? r.input.trained.includes(entry.name) : false} />
    {/if}
  </div>

  {#if entry?.train}
    <details bind:open={learned}>
      <summary class="cursor-pointer text-sm">学習で決まったもの</summary>
      {#if learned}<div class="mt-3 flex flex-col gap-4">
          {#key model}<Fitted {model} />{/key}
        </div>{/if}
    </details>
  {/if}
  <details bind:open={wide}>
    <summary class="cursor-pointer text-sm">元のモデルの全部のゲート</summary>
    {#if wide}<div class="mt-3"><Original {input} point={k} {model} {comp} /></div>{/if}
  </details>
{/if}

<style>
  .swatch {
    display: inline-block;
    margin-right: 0.375rem;
    border-radius: 2px;
    width: 0.625rem;
    height: 0.625rem;
  }
</style>
