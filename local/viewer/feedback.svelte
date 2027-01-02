<!--
  書き物（スライドと修論）の本文 children の横に、受けた指摘を並べる枠。指摘は置く画面が渡し（../lib/app/feedback.ts）、効く範囲ごとに見出しを付ける。無ければ本文だけを出す。
  初めは閉じ、本文の幅を変えない（スライドの PDF は画面の 1 枚をそのまま撮る）。発表の全画面は本文の中だけなので、指摘は出ない。
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Feedback } from '../lib/app/feedback.ts';

  let { groups, children }: { groups: Feedback[]; children: Snippet } = $props();
  let open = $state(false);
  const countOf = (some: Feedback[]) => some.reduce((sum, g) => sum + g.lines.length, 0);
</script>

{#if groups.length > 0}
  <div class="flex justify-end text-sm">
    <button type="button" aria-expanded={open} onclick={() => (open = !open)}>{open ? '指摘を閉じる' : `指摘 ${countOf(groups)}`}</button>
  </div>
{/if}
<div class={['grid items-start gap-4', open && 'lg:grid-cols-[minmax(0,1fr)_22rem]']}>
  <div class="min-w-0">{@render children()}</div>
  {#if open}
    <aside aria-label="受けた指摘" class="sticky top-0 max-h-screen overflow-y-auto text-sm">
      {#each groups as group, i (i)}
        {#if group.scope !== groups[i - 1]?.scope}
          <h2 class={['mb-1 text-base font-bold', i > 0 && 'mt-6']}>{group.scope} <span class="font-normal text-subtle">{countOf(groups.filter(g => g.scope === group.scope))}</span></h2>
        {/if}
        <details class="border-t border-line py-2">
          <summary class="cursor-pointer font-semibold">{group.title} <span class="font-normal text-subtle">{group.lines.length}</span></summary>
          <ul class="my-2 list-disc pl-5">
            {#each group.lines as line, j (j)}<li class="my-1 [overflow-wrap:anywhere]">{line}</li>{/each}
          </ul>
          <details class="text-xs text-subtle">
            <summary class="cursor-pointer">出典 {group.sources.length}</summary>
            <ul class="mt-1 list-none p-0">
              {#each group.sources as source, j (j)}
                <li class="my-0.5">
                  {#if source.href}<a href={source.href} target="_blank" rel="noreferrer">{source.title}</a>{:else}{source.title}{/if}
                </li>
              {/each}
            </ul>
          </details>
        </details>
      {/each}
    </aside>
  {/if}
</div>
