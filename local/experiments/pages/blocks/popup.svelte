<!-- スライドに重ねて開く窓。スライドの図が context の show（./context.ts）で題と中身を渡し、閉じると元のスライドがそのまま残る。1 つを ../../experiments.svelte がスライドの外に置く（中に置くと、スライドの文字の大きさと表の見た目が掛かる）。 -->
<script lang="ts">
  import type { Popup } from './context.ts';

  let { content, onclose }: { content: Popup; onclose: () => void } = $props();
</script>

<!-- 開いている間の打鍵は、下のスライドをめくらせない。外側（dialog 自身）を押しても閉じる -->
<dialog {@attach node => node.showModal()} {onclose} onkeydown={event => event.stopPropagation()} onclick={event => event.target === event.currentTarget && event.currentTarget.close()}>
  <div class="body">
    <header>
      <h2>{content.title}</h2>
      <button type="button" onclick={onclose}>閉じる</button>
    </header>
    {@render content.body()}
  </div>
</dialog>

<style>
  dialog {
    margin: auto;
    border: 0;
    border-radius: 0.5rem;
    background: var(--svx-paper);
    padding: 0;
    width: min(76rem, 94vw);
    max-width: none;
    max-height: 92vh;
    overflow-y: auto;
    color: var(--svx-ink);
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.4);
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 0 1.5rem 1.5rem;
    min-width: 0;
  }
  header {
    display: flex;
    position: sticky;
    top: 0;
    z-index: 10;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    background: var(--svx-paper);
    padding: 0.75rem 0;
  }
  h2 {
    margin: 0;
    font-weight: 700;
    font-size: 1.125rem;
  }
</style>
