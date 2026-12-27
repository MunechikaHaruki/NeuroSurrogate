<!-- 19 区画の細胞への、変わる電流での Γ の表。 -->
<script lang="ts">
  import Gammas from '../../blocks/gammas.svelte';
  import { MODELS, VARIED } from './columns.ts';
</script>

<Gammas rows={MODELS} columns={VARIED} />
