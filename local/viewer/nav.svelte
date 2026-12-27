<!-- ビューアの左の目次。置く画面の左列（.sidebar）の中に、節として並べる。押すと URL の # が変わり、本文は ../viewer.svelte が描く。 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { POLL, type Item, type Viewer } from './state.svelte.ts';

  let { viewer }: { viewer: Viewer } = $props();

  /** まとまりごとに分けた行。まとまりの順は行の順のまま。 */
  function groupsOf(items: Item[]): { group: string; items: Item[] }[] {
    return [...new Set(items.map(item => item.group))].map(group => ({ group, items: items.filter(item => item.group === group) }));
  }

  // 目次は、本文を開いていなくても一度は読む
  onMount(() => void viewer.read());
</script>

{#if viewer.error}<p class="text-xs leading-7 text-subtle" aria-live="polite">停止：{viewer.error}</p>{/if}
{#if viewer.nav?.running}<p class="text-xs leading-7 text-subtle" aria-live="polite">計算中 {viewer.nav.running} 件。{POLL / 1000} 秒ごとに読み直す。</p>{/if}
{#snippet row(item: Item)}
  {@const on = viewer.active && item.name === viewer.opened}
  <li class={item.group ? 'ml-3 border-l border-line pl-1' : ''}>
    <a href={`#${item.name}`} title={item.description || undefined} class={['block rounded-md px-2 py-1 font-mono text-[13px] leading-6', on ? 'bg-green/10 font-semibold text-green' : 'text-ink hover:bg-line/40']}
      ><span class="flex items-baseline justify-between gap-2"
        ><span class="min-w-0 truncate">{item.title ?? item.name}</span>{#if item.time ?? item.slides}<small class="shrink-0 font-sans text-[11px] font-normal text-subtle">{item.time ?? 'スライド'}</small>{/if}</span
      >
      {#if item.progress}
        <!-- 置き場ごとの進み。幅は run の数によらず等しく、途中のものは計算が回っているあいだ流れる -->
        <span class="progress" title={item.progress.map(p => `${p.place} ${p.done}/${p.total}`).join('  ')}>
          {#each item.progress as p (p.place)}
            <span class={[p.done < p.total && viewer.nav?.running && 'running']}><span style:width={`${(100 * p.done) / p.total}%`}></span></span>
          {/each}
        </span>
      {/if}</a
    >
  </li>
{/snippet}

{#each viewer.layers as layer (layer.title)}
  <section>
    <h3>{layer.title} <small class="font-normal text-neutral">{layer.note}</small></h3>
    {#each groupsOf(layer.items) as { group, items } (group)}
      {#if group && layer.fold}
        <!-- 中のものを開いているあいだは広げておく -->
        <details open={viewer.active && items.some(item => item.name === viewer.opened)}>
          <summary class="mt-1.5 cursor-pointer px-2 text-xs text-subtle">{group}</summary>
          <ol class="flex flex-col gap-0.5 text-sm">{#each items as item (item.name)}{@render row(item)}{/each}</ol>
        </details>
      {:else}
        {#if group}<p class="mt-1.5 px-2 font-mono text-xs text-subtle">{group}</p>{/if}
        <ol class="flex flex-col gap-0.5 text-sm">{#each items as item (item.name)}{@render row(item)}{/each}</ol>
      {/if}
    {/each}
  </section>
{/each}

<style>
  .progress {
    display: flex;
    gap: 3px;
    padding-block: 3px 4px;
  }
  .progress > span {
    flex: 1;
    border-radius: 2px;
    background: var(--svx-line);
    height: 3px;
    overflow: hidden;
  }
  .progress > span > span {
    display: block;
    transition: width 0.6s ease-out;
    border-radius: 2px;
    background: var(--svx-green);
    height: 100%;
  }
  .running {
    animation: running 1.6s ease-in-out infinite;
  }
  @keyframes running {
    50% {
      opacity: 0.4;
    }
  }
</style>
