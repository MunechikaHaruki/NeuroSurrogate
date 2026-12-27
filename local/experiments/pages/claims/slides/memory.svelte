<!-- 3 つの形の、1 細胞あたりの VRAM。 -->
<script lang="ts">
  import Vram from '../../blocks/vram.svelte';
  import { LINES } from './columns.ts';
</script>

<Vram rows={LINES} />
