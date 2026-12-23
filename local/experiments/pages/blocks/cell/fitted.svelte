<!-- 選んだモデルの、学習で決まったもの（口 model）。1 マスの中身（./cell.svelte）が畳んで置く。まとめた組が 2 つ以上なら切り替え、中身は ./fitted-part.svelte に任せる。 -->
<script lang="ts">
  import type { ModelReply } from '../../../../../shared/api/model.ts';
  import { ask } from '../../../../lib/app/api.ts';
  import { later } from '../../../../lib/app/selection.svelte.ts';
  import { experiment } from '../context.ts';
  import Part from './fitted-part.svelte';
  import { compsText, gatesText } from './names.ts';

  let { model }: { model: string } = $props();
  const opened = experiment();
  const id = $derived(opened.view.id);

  const entry = $derived(opened.view.models.find(m => m.name === model));
  /** モデルが組んだ学習器の名前（`<モデル>.<群>`）。並びは groups と同じ。 */
  const parts = $derived(entry?.parts ?? []);
  /** 切り替えの見出し：当てる区画と、まとめるゲート。 */
  const labels = $derived((entry?.groups ?? []).map(g => [compsText(g.comps), gatesText(g.gates)].filter(Boolean).join(' の ')));
  const key = $derived(parts.join('\n'));
  let picked = $state('');
  const part = $derived(key.split('\n').includes(picked) ? picked : key.split('\n')[0]!);

  /** 学習データの軌道を描く時間の範囲 [ms]。全部描くと潰れるので、始めの 1 秒だけ。 */
  const TRAIL: [number, number] = [0, 1000];
  let reply = $state.raw<ModelReply | string>();
  $effect(() => {
    const request = { experiment: id, model, part, window: TRAIL };
    void opened.version;
    return later(
      () => ask('model', request),
      value => (reply = value),
    );
  });
</script>

{#if parts.length > 1}
  <div class="flex flex-wrap items-center gap-2 text-sm">
    <span class="text-subtle">まとめたゲート</span>
    {#each parts as name, i (name)}
      <button type="button" aria-pressed={name === part} class={name === part ? 'text-green' : ''} onclick={() => (picked = name)}>{labels[i]}</button>
    {/each}
  </div>
{/if}
{#if typeof reply === 'string'}
  <p class="note">{reply}</p>
{:else if !reply}
  <p class="note">読み込み中</p>
{:else if !reply.learner}
  <p class="note">まだ学習していない。</p>
{:else}
  <Part r={reply.learner} />
{/if}
