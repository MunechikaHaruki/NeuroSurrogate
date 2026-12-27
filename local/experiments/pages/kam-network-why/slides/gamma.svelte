<!-- NN が直す所ごとの、変わる電流での Γ の表。乱数は学習の種。 -->
<script lang="ts">
  import Gammas, { type Column, type Model } from '../../blocks/gammas.svelte';

  const ROWS: Model[] = [
    { model: 'kam', label: 'KAM' },
    { model: 'network-speed', label: '速さだけ 乱数 0' },
    { model: 'network-speed-s1', label: '速さだけ 乱数 1' },
    { model: 'network-speed-s2', label: '速さだけ 乱数 2' },
    { model: 'network', label: '速さと戻し方 乱数 0' },
    { model: 'network-s1', label: '速さと戻し方 乱数 1' },
    { model: 'network-s2', label: '速さと戻し方 乱数 2' },
  ];
  const COLUMNS: Column[] = [
    { input: 'kistler', point: 0, label: 'ランダム' },
    { input: 'kistler-seeds', point: 0, label: '種 1' },
    { input: 'kistler-seeds', point: 1, label: '種 2' },
    { input: 'kistler-seeds', point: 2, label: '種 3' },
    { input: 'quasi', point: 0, label: '準周期' },
    { input: 'synapse', point: 0, label: 'シナプス' },
    { input: 'chirp', point: 0, label: 'チャープ' },
    { input: 'pulse', point: 0, label: '矩形' },
    { input: 'dendrite-kistler', point: 0, label: '樹状突起' },
  ];
</script>

<Gammas rows={ROWS} columns={COLUMNS} name="21cqw" pad="0.3cqw" mean />
