<!-- 元のモデルの全部のゲート（口 inputs の whole）。押したマスと同じ系列と掃引の点の、置き換える前の run の生の値で、1 マスの中身（./cell.svelte）が畳んで置く。
  区画と時間の範囲を選び、膜電位、内部電流、ゲート、ゲートでない状態を描く。最初の区画は比べている 1 つだけ。選んだモデルがまとめるゲートの群は ./groups.svelte。 -->
<script lang="ts">
  import type { InputsReply } from '../../../../../shared/api/inputs.ts';
  import type { Window } from '../../../../../shared/api/common.ts';
  import { ask } from '../../../../lib/app/api.ts';
  import { later, SETTLE } from '../../../../lib/app/selection.svelte.ts';
  import Card from '../../../../lib/draw/Card.svelte';
  import { lineChart } from '../../../../lib/draw/charts.ts';
  import { plot } from '../../../../lib/draw/plot.ts';
  import { experiment } from '../context.ts';
  import GroupGates from './groups.svelte';
  import Zoom from './zoom.svelte';

  let {
    input,
    point,
    model,
    comp,
  }: {
    input: string;
    /** 掃引の点の番号。 */
    point: number;
    /** 選んでいるモデル。まとめるゲートの群を描く。 */
    model: string;
    /** 最初に出す区画。 */
    comp: string;
  } = $props();

  const opened = experiment();
  const view = $derived(opened.view);
  const viewId = $derived(view.id);
  let range = $state<Window | undefined>();
  let picked = $state<string[] | undefined>();
  $effect.pre(() => {
    void input;
    range = undefined;
  });
  const comps = $derived(picked ?? [comp]);
  const groups = $derived(view.models.find(m => m.name === model)?.groups ?? []);

  let reply = $state.raw<InputsReply | string>();
  $effect(() => {
    const request = { experiment: viewId, input, models: [], waves: false, window: range, whole: comps.length > 0 ? { point, comps: [...comps] } : undefined };
    void opened.version;
    return later(
      () => ask('inputs', request),
      value => (reply = value),
      SETTLE,
    );
  });
</script>

{#snippet chart(title: string, note: string, traces: { label: string; points: { x: number; y: number }[] }[], domain: Window, yLabel: string)}
  <figure>
    <figcaption>{title} <small>{note}</small></figcaption>
    <div {@attach plot(size => lineChart(size, { traces, xDomain: domain, xLabel: '時間 (ms)', yLabel }))}></div>
  </figure>
{/snippet}

{#if typeof reply === 'string'}
  <p class="note">{reply}</p>
{:else if !reply}
  <p class="note">読み込み中</p>
{:else}
  {@const r = reply}
  {@const domain = range ?? ([0, r.input.duration] as Window)}
  {@const k = Math.min(point, r.points.length - 1)}
  <Card kicker="データ" title="元のモデルの波形" subtitle={`${r.input.spec.target} を置き換えずに回した run ${r.input.original[k]?.run ?? ''}`}>
    {#snippet controls()}
      <Zoom zoom={domain} duration={r.input.duration} onZoom={w => (range = w)} whole />
      <fieldset class="control basis-full">
        <legend>出す区画</legend>
        <div>
          {#each r.input.comps as name (name)}
            <label><input type="checkbox" checked={comps.includes(name)} onchange={e => (picked = e.currentTarget.checked ? [...comps, name] : comps.filter(c => c !== name))} />{name}</label>
          {/each}
        </div>
      </fieldset>
    {/snippet}
    {#if comps.length === 0}
      <p class="note">出す区画を選ぶと出る。</p>
    {:else if r.whole}
      {@const w = r.whole}
      {@render chart('膜電位 V', '', w.voltage, domain, '膜電位 (mV)')}
      {#if w.internal.length > 0}{@render chart('内部電流 I_internal', '隣の区画との結合電流。刺激した区画は注入電流も含む', w.internal, domain, 'I_internal (µA/cm²)')}{/if}
      {@render chart('ゲート', '開いている割合（0〜1）', w.gates, domain, 'ゲート')}
      {#each w.states as state (state.label)}{@render chart(state.label, 'ゲートでない状態（Traub の XI は Ca 濃度）', [state], domain, state.label)}{/each}
      {#if groups.length > 0}<GroupGates {model} {groups} {comps} gates={w.gates} {domain} />{/if}
    {/if}
  </Card>
{/if}
