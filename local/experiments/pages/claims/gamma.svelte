<!-- 発火の時刻の一致率 Γ の表。横に切れないよう、変わる電流と一定の電流で 2 つに分ける。 -->
<script lang="ts">
  import Compare, { type Group, type Row } from '../blocks/compare.svelte';

  const KAM = 'kam';
  const CORRECTED = 'corrected';
  const SEEDS = 'kistler-seeds';
  const SOMA_STEADY = 'steady';
  const DENDRITE_STEADY = 'dendrite';
  const ROWS: Row[] = [
    { model: KAM, label: 'KAM' },
    { model: CORRECTED, label: 'KAM + 補正' },
    { model: 'network', label: 'KAM + NN' },
  ];
  const VARIED: Group[] = [
    {
      label: '19 区画、変わる電流',
      columns: [
        { input: 'kistler', label: 'ランダム' },
        { input: SEEDS, point: 0, label: '種 1' },
        { input: SEEDS, point: 1, label: '種 2' },
        { input: SEEDS, point: 2, label: '種 3' },
        { input: 'quasi', label: '準周期' },
        { input: 'synapse', label: 'シナプス' },
        { input: 'chirp', label: 'チャープ' },
        { input: 'pulse', label: '矩形' },
        { input: 'dendrite-kistler', label: '樹状突起へ' },
      ],
    },
  ];
  const STEADY: Group[] = [
    {
      label: '19 区画、一定の電流',
      columns: [
        { input: SOMA_STEADY, point: 0, label: '0.1 nA' },
        { input: SOMA_STEADY, point: 1, label: '0.3 nA' },
        { input: SOMA_STEADY, point: 2, label: '0.5 nA' },
        { input: DENDRITE_STEADY, label: '樹状突起' },
      ],
    },
  ];
</script>

<Compare rows={ROWS} groups={VARIED} states ops />
<Compare rows={ROWS} groups={STEADY} />
