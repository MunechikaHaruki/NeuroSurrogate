<!-- model の画面。実験のページが model のタブに置き、口 model の答えを一度に頼んで縦に並べる。縮約の系統によらない共通の層：
  モデルの組み立て（cell type・形と、組んだ学習器と学習した入力の名前）と、区画 1 つの 1 刻みの演算の回数（区画の種類ごと）、
  その下に学習器の切り替えと学習器のカード（cell type・形・群のゲート・潜在、学習した入力と使うモデル）、さらにその下を系統ごとの部品に任せる：
  学習した縮約（PCA・AE と SINDy・UDE）は ./model/learned.svelte（学習データのカードから学習した入力の inputs へ移れる）、KAM は ./model/kam.svelte。ここは系統の中身を知らない。
  元のモデルとの比べ（入力の系列での発火の一致）は入力の画面（inputs.svelte）が持ち、ここは入力の名前だけ。 -->
<script lang="ts">
  import type { Window } from '../../../shared/api/common.ts';
  import type { ExperimentView } from '../../../shared/api/experiments.ts';
  import type { ModelReply } from '../../../shared/api/model.ts';
  import { ask } from '../../lib/app/api.ts';
  import { later, SETTLE } from '../../lib/app/selection.svelte.ts';
  import Card from '../../lib/draw/Card.svelte';
  import Kam from './model/kam.svelte';
  import Learned from './model/learned.svelte';

  let {
    view,
    model,
    version,
    onInput,
  }: {
    view: ExperimentView;
    model: string;
    /** run の数。増えたら読み直す。 */
    version: number;
    /** 学習した入力のページを開く。 */
    onInput?: (input: string) => void;
  } = $props();

  /** 設定の行のうち、系統ごとの部品が出すもの。 */
  const SPLIT = new Set(['圧縮器', '右辺']);
  /** 演算の回数の表の列。pm は足し算と引き算。 */
  const OPS = ['exp', 'div', 'pm', 'mul'] as const;
  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

  /** このモデルの宣言（学習した入力と組んだ学習器の名前）。 */
  const entry = $derived(view.models.find(m => m.name === model));
  /** 選んだ学習器。選ぶ前は最初の学習器。 */
  let picked = $state('');
  const part = $derived(entry?.parts.includes(picked) ? picked : entry?.parts[0]);
  /** 頼み方の、学習データの図に描く区画と時間の範囲。学習データを持つ系統の部品が選ぶ（省けば計算する機械の既定）。学習器を替えたら戻す。 */
  let comps = $state<string[] | undefined>();
  let range = $state<Window | undefined>();
  $effect.pre(() => {
    void part;
    comps = undefined;
  });

  let reply = $state.raw<ModelReply | string>();
  $effect(() => {
    const request = { experiment: view.id, model, part, comps, window: range };
    void version;
    return later(
      () => ask('model', request),
      value => (reply = value),
      SETTLE,
    );
  });

  /** この学習器を使うモデル（宣言の順）。 */
  const users = $derived(view.models.filter(m => part !== undefined && m.parts.includes(part)).map(m => m.name));
  /** このモデルで回す入力と、その状態（宣言の順）。 */
  const pairs = $derived(view.pairs.filter(p => p.model === model));
</script>

{#snippet row(label: string, value: string)}
  <tr><th scope="row" class="pr-4 !text-left font-normal whitespace-nowrap">{label}</th><td class="font-mono">{value}</td></tr>
{/snippet}

{#if typeof reply === 'string'}
  <p class="note" aria-live="polite">停止：{reply}</p>
{:else if !reply}
  <p class="note">モデルを読んでいる。</p>
{:else}
  {@const m = reply.model}
  {@const train = entry?.train}
  <Card kicker="モデル" title="組み立て" subtitle={`${m.run.state}・${m.run.run}`}>
    <table>
      <tbody>
        <tr><th scope="row" class="pr-4 !text-left">cell type</th><td class="font-mono">{m.cell}</td></tr>
        <tr><th scope="row" class="pr-4 !text-left">形</th><td class="font-mono">{m.form}</td></tr>
        {#if train}<tr><th scope="row" class="pr-4 !text-left">学習した入力</th><td><span class="font-mono">{train}</span></td></tr>{/if}
        <tr
          ><th scope="row" class="pr-4 !text-left">学習器</th><td
            >{#each m.parts as name, i (name)}{#if i > 0}・{/if}<span class="font-mono">{name}</span>{/each}</td
          ></tr
        >
      </tbody>
    </table>
    {#snippet info()}
      <p>学習器の中身は、このカードの下で学習器を選んで見る。</p>
    {/snippet}
  </Card>

  <Card kicker="モデル" title="演算の回数" subtitle="区画 1 つの 1 刻みの、演算ごとの回数。かっこの中は元の区画との差">
    {#if m.cost}
      {@const { original, kinds } = m.cost}
      <table>
        <thead><tr><th>区画</th><th>減らした状態</th>{#each OPS as op (op)}<th class="font-mono">{op}</th>{/each}</tr></thead>
        <tbody>
          <tr><td>元の区画</td><td></td>{#each OPS as op (op)}<td>{original[op]}</td>{/each}</tr>
          {#each kinds as kind, i (i)}
            <tr><td>{kind.comps?.join('・') ?? '置き換えた区画（どれも同じ）'}</td><td>{kind.reduced}</td>{#each OPS as op (op)}<td>{kind.ops[op]} <small>（{signed(kind.ops[op] - original[op])}）</small></td>{/each}</tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="note">モデルをまだ組んでいない。</p>
    {/if}
    {#snippet info()}
      <p>置き換えた区画の回数は、群ごとの圧縮器の decode と右辺、膜電位の式、群に入らなかった状態の元の式の和。差が負なら、置き換えで 1 刻みの演算が減った。区画ごとに群を変えるモデルは、当たる群が同じ区画を 1 行にまとめる。減らした状態の数は比べの表と同じ数え方で、比べの表は一番多い行の数を使う。</p>
    {/snippet}
  </Card>
  {#if pairs.length > 0}
    <p class="note">
      元のモデルとの比べは入力ごとに見る：{#each pairs as p, i (p.input)}{#if i > 0}・{/if}<span class="font-mono">{p.input}</span> <small>{p.state}</small>{/each}
    </p>
  {/if}

  {#if m.parts.length > 0}
    <div class="not-prose flex flex-wrap items-center gap-2" role="tablist">
      <span class="text-sm text-subtle">学習器</span>
      {#each m.parts as name (name)}
        <button type="button" role="tab" aria-selected={name === part} class={['rounded-md border px-3 py-1 font-mono text-sm', name === part ? 'border-green bg-green/10 text-green' : 'border-line hover:bg-line/40']} onclick={() => (picked = name)}>{name}</button>
      {/each}
    </div>
  {/if}
  {#if reply.learner}
    {@const r = reply.learner}
    <Card kicker="学習器" title={r.label} subtitle={r.run}>
      <table>
        <tbody>
          {#each r.setup.filter(s => !SPLIT.has(s.label)) as s (s.label)}{@render row(s.label, s.value)}{/each}
          {#if r.train}<tr><th scope="row" class="pr-4 !text-left font-normal whitespace-nowrap">学習した入力</th><td><span class="font-mono">{r.train}</span></td></tr>{/if}
          <tr
            ><th scope="row" class="pr-4 !text-left font-normal whitespace-nowrap">使うモデル</th><td
              >{#each users as name, i (name)}{#if i > 0}・{/if}<span class="font-mono">{name}</span>{/each}</td
            ></tr
          >
        </tbody>
      </table>
      {#snippet info()}
        <p>この学習器は {r.label} の状態だけを潜在 {r.latents.join('・')} へまとめ、ほかの学習器の潜在とは混ぜない。同じ群を持つモデルどうしは、この学習器を共有する。</p>
      {/snippet}
    </Card>

    {#if r.compressor.kind === 'kam'}
      <Kam {r} />
    {:else}
      <Learned {r} {onInput} bind:comps bind:range />
    {/if}
  {:else if part}
    <p class="note">学習器 <span class="font-mono">{part}</span> はまだ回していない。</p>
  {/if}
{/if}
