<!-- ビューアの左の目次。置く画面の左列（.sidebar）の中に、節として並べる。押すと URL の # が変わり、本文は ../viewer.svelte が描く。 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { POLL, type Viewer } from './state.svelte.ts';

  let { viewer }: { viewer: Viewer } = $props();

  // 目次は、本文を開いていなくても一度は読む
  onMount(() => void viewer.read());
</script>

{#if viewer.error}<p class="text-xs leading-7 text-subtle" aria-live="polite">停止：{viewer.error}</p>{/if}
{#if viewer.nav && viewer.active}<p class="text-xs leading-7 text-subtle">計算中 {viewer.nav.running} 件、run {viewer.nav.runs} 本。{POLL / 1000} 秒ごとに読み直す。</p>{/if}
{#each viewer.layers as layer (layer.title)}
  <section>
    <h3>{layer.title} <small class="font-normal text-neutral">{layer.note}</small></h3>
    <ol class="flex flex-col gap-0.5 text-sm">
      {#each layer.items as item, k (item.name)}
        {@const on = viewer.active && item.name === viewer.opened}
        {#if item.group && item.group !== layer.items[k - 1]?.group}
          <li class="mt-1.5 px-2 font-mono text-xs text-subtle">{item.group}/</li>
        {/if}
        <li class={item.group ? 'ml-3 border-l border-line pl-1' : ''}>
          <a href={`#${item.name}`} title={item.description || undefined} class={['block rounded-md px-2 py-1 font-mono leading-6', on ? 'bg-green/10 font-semibold text-green' : 'text-ink hover:bg-line/40']}
            >{item.name}{#if item.note}<small class="-mx-2 block overflow-hidden px-0.5 font-sans text-[9px] leading-4 font-normal tracking-tighter text-ellipsis whitespace-nowrap text-subtle">{item.note}</small>{/if}</a
          >
        </li>
      {/each}
    </ol>
  </section>
{/each}
