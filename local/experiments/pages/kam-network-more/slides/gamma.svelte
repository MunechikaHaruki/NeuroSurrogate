<!-- まとめるゲートを増やしたときの、変わる電流での Γ の表。 -->
<script lang="ts">
  import Gammas, { type Column, type Model } from '../../blocks/gammas.svelte';

  const ROWS: Model[] = [
    { model: 'network', label: '今の形' },
    { model: 'network-m-ca', label: '+ m, Ca' },
    { model: 'taught', label: '今の形、前段' },
    { model: 'taught-m-ca', label: '+ m, Ca、前段' },
    { model: 'taught-m-ca-s1', label: '+ m, Ca、前段 種 1' },
    { model: 'taught-m-ca-s2', label: '+ m, Ca、前段 種 2' },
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

<Gammas rows={ROWS} columns={COLUMNS} name="19cqw" pad="0.6cqw" mean />
