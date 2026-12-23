<!-- 実験 kam-network のページ。KAM の 2 つの仮定（速さと戻し方）を小さなネットワークで直す形の Γ と、Traub 1991 の図 8・9 の条件の膜電位（描くのは lib/draw/traces.svelte）。
  定常電流の Γ は、周期がわずかにずれるだけで 0 に落ちるので表に入れず、発火の様式を膜電位で見る。 -->
<script lang="ts">
  import Traces from '../../lib/draw/traces.svelte';
  import { SERIES } from '../../lib/draw/palette.ts';
  import { eq, tex } from '../../lib/draw/tex.ts';
  import Compare, { type Group, type Row } from './blocks/compare.svelte';
  import Page from './blocks/page.svelte';

  const network = (regate: boolean, teacher: string, seed: number) => `kam-network(regate=${regate},teacher=${teacher},seed=${seed})`;
  const BEST = network(true, 'mixed25k', 0);
  const SPEED = '速さ';
  const BOTH = '速さと戻し方';
  /** 欄は、学ぶもの、学習電流、状態の数。 */
  const ROWS: Row[] = [
    { model: 'kam-cells', label: 'KAM', cells: ['学ばない', '', '110'] },
    { model: 'kam(grouping=h+n_a+c)', label: 'KAM、ψ を 2 本', cells: ['学ばない', '', '115'] },
    { model: 'kam-closure-cells(anchor=true)', label: 'KAM + 補正', cells: ['足す項', '4 つの値', '110'] },
    { model: network(false, 'mixed25k', 0), label: 'KAM + NN（速さだけ）', cells: [SPEED, '種類を混ぜる', '110'] },
    { model: network(true, 'train9k', 0), label: 'KAM + NN（4 つの値で学習）', cells: [BOTH, '4 つの値', '110'] },
    { model: BEST, label: 'KAM + NN', cells: [BOTH, '種類を混ぜる', '110'] },
    { model: network(true, 'mixed25k', 1), label: 'KAM + NN、種 1', cells: [BOTH, '種類を混ぜる', '110'] },
    { model: network(true, 'mixed25k', 2), label: 'KAM + NN、種 2', cells: [BOTH, '種類を混ぜる', '110'] },
  ];
  const SEEDS = 'traub19NaDR-kistler-seed(mean=15,sigma=20,seed=1+2+3)';
  const GROUPS: Group[] = [
    {
      label: 'スライドの電流',
      columns: [
        { input: 'traub19NaDR-kistler(mean=15,sigma=20)', label: '揺らぐ' },
        { input: 'traub19NaDR-quasi-at(mean=15,amplitude=15)', label: '準周期' },
      ],
    },
    {
      label: '揺らぐ電流の別の種',
      columns: [
        { input: SEEDS, point: 0, label: '1' },
        { input: SEEDS, point: 1, label: '2' },
        { input: SEEDS, point: 2, label: '3' },
      ],
    },
    {
      label: 'ほかの種類',
      columns: [
        { input: 'traub19NaDR-synapse', label: 'シナプス' },
        { input: 'traub19NaDR-chirp', label: 'チャープ' },
        { input: 'traub19NaDR-pulse', label: '矩形' },
        { input: 'traub19NaDRc14-kistler(mean=60,sigma=60)', label: '樹状突起' },
      ],
    },
  ];
  const STEADY = 'traub19NaDR-steady(duration=2000,value=3.01+9.04+15.06)';
  const CONDITIONS = [
    { input: STEADY, point: 0, label: '細胞体へ 0.1 nA' },
    { input: STEADY, point: 1, label: '細胞体へ 0.3 nA' },
    { input: STEADY, point: 2, label: '細胞体へ 0.5 nA' },
    { input: 'traub19NaDRc14-steady(duration=2000,value=68.56)', point: 0, label: '樹状突起へ 1.5 nA' },
  ];
  const LINES = [
    { model: null, label: '元のモデル', color: SERIES[0] },
    { model: 'kam-cells', label: 'KAM', color: SERIES[1] },
    { model: 'kam-closure-cells(anchor=true)', label: 'KAM + 補正', color: SERIES[2] },
    { model: BEST, label: 'KAM + NN', color: SERIES[4] },
  ];
</script>

<Page question="KAM の速さと戻し方を小さなネットワークで直すと、今の補正より元の発火に近づくか">
  <Compare fields={['学ぶもの', '学習電流', '1 細胞の状態']} rows={ROWS} groups={GROUPS} />

  <h3>直す 2 つの仮定</h3>
  <table>
    <thead><tr><th></th><th>KAM の仮定</th><th>KAM + NN</th></tr></thead>
    <tbody>
      <tr>
        <td>速さ</td>
        <td>{@html tex`\psi`} は、まとめたゲートの速さの重み付き平均で動く</td>
        <td>{@html tex`\dot\psi = (\text{KAM})\; e^{N_0(\psi, V)}`}</td>
      </tr>
      <tr>
        <td>戻し方</td>
        <td>どのゲートも同じ {@html tex`\psi`} での定常値にいる：{@html tex`x_i = \bar x_i(\psi)`}</td>
        <td>{@html tex`x_i = \bar x_i\!\left(V + (\psi - V)\, e^{N_i(\psi, V)}\right)`}</td>
      </tr>
    </tbody>
  </table>
  <ul>
    <li>{@html tex`N`} は {@html tex`(\psi, V)`} を受ける、幅 8 の tanh 2 段のネットワーク。{@html tex`N = 0`}（KAM と同じ）から学ぶ。重みは soma と樹状突起で別。</li>
    <li>倍率は指数なので必ず正。{@html tex`\psi`} は必ず {@html tex`V`} へ向かい、落ち着く先も KAM と同じ。</li>
    <li>状態は増えない。比べる相手の「{@html tex`\psi`} を 2 本」は、学習せずに {@html tex`h, n`} と {@html tex`a, c`} を分けたもので、状態が 5 個増える。</li>
  </ul>
  <p>今の補正は速さに項を足す形で、戻し方は直さない：</p>
  {@html eq`\dot\psi = (\text{KAM}) + (\psi - V)\sum_k \xi_k\,\theta_k(\psi, V)`}

  <h3>一定の電流での発火の様式</h3>
  <Traces experiment="kam-network" conditions={CONDITIONS} rows={LINES} />
  <p class="caption">一定の電流を 2 s 入れ続けたときの soma の膜電位（<a href="https://doi.org/10.1152/jn.1991.66.2.635">Traub 1991</a> の図 8・9 の条件）。周期が少し違うだけで Γ は 0 へ落ちるので、表には入れず波形で見る。</p>

  <h3>学習電流</h3>
  <p>「4 つの値」は、20 ms ごとに 4 つの値から選び直す 9 s（スライドの補正と同じ）。「種類を混ぜる」は、続く長さと強さを混ぜた 25 s。どちらも 19 区画の soma へ入れ、窓ごとに走らせた膜電位を元に合わせる。窓は 20 ms から 200 ms まで段々に延ばす。</p>
</Page>
