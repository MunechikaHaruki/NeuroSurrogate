<!-- スライド kam-on-traub（../kam-on-traub.svx）の、入力の電流の図。Kistler 1997 §3.1 のランダム電流か、KAM を試した準周期の電流をパラメータを変えて作り、
  Traub の単一区画に入れた膜電位をその場で描く。左に電流と膜電位、右に作り方の式と操作欄を置く。計算は隣の inputs.ts。 -->
<script lang="ts">
  import { plot } from '../../../lib/draw/plot.ts';
  import { lineChart } from '../../../lib/draw/charts.ts';
  import { eq } from '../../../lib/draw/tex.ts';
  import { kamCurrent, kistlerCurrent, respond, type Current } from './inputs.ts';

  /** 入れる電流の種類。 */
  let kind = $state<'kistler' | 'kam'>('kistler');
  /** 入力の長さ（ms）。 */
  const DURATION = 500;
  // Kistler のランダム電流
  let kistlerMean = $state(0);
  let sigma = $state(20);
  let interval = $state(2);
  let seed = $state(0);
  // 準周期の電流
  let kamMean = $state(5);
  let amplitude = $state(10);
  let period = $state(80);

  const current = $derived<Current>(kind === 'kistler' ? kistlerCurrent({ mean: kistlerMean, sigma, interval, seed }, DURATION) : kamCurrent({ mean: kamMean, amplitude, period }));
  const result = $derived.by(() => {
    try {
      return respond(current, DURATION);
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  });
  const DOMAIN: [number, number] = [0, DURATION];
</script>

<div class="inputs">
  <div class="plots">
    <div {@attach plot(size => lineChart(size, { traces: [{ label: 'I(t)', points: typeof result === 'string' ? [] : result.current }], xDomain: DOMAIN, xLabel: '時間 (ms)', yLabel: '電流 (µA/cm²)' }))}></div>
    {#if typeof result === 'string'}
      <p class="note">停止：{result}</p>
    {:else}
      <div {@attach plot(size => lineChart(size, { traces: [{ label: `V(t)　発火 ${result.spikes.length} 回`, points: result.voltage }], xDomain: DOMAIN, yDomain: [-100, 60], xLabel: '時間 (ms)', yLabel: '膜電位 (mV)' }))}></div>
    {/if}
  </div>
  <div class="side">
    <label class="control">
      <span>電流</span>
      <select bind:value={kind}>
        <option value="kistler">Kistler のランダム電流</option>
        <option value="kam">準周期の電流</option>
      </select>
    </label>
    {#if kind === 'kistler'}
      {@html eq`I_k = \mu + \sigma\,\xi_k \ \ (t_k = k\Delta),\quad \text{間は線形補間}`}
      <label class="control"><span>平均 μ<output>{`${kistlerMean} µA/cm²`}</output></span><input type="range" bind:value={kistlerMean} min={-10} max={20} step={0.5} /></label>
      <label class="control"><span>標準偏差 σ<output>{`${sigma} µA/cm²`}</output></span><input type="range" bind:value={sigma} min={0} max={40} step={0.5} /></label>
      <label class="control"><span>節の間隔 Δ<output>{`${interval} ms`}</output></span><input type="range" bind:value={interval} min={0.5} max={20} step={0.5} /></label>
      <label class="control"><span>乱数の種<output>{seed}</output></span><input type="range" bind:value={seed} min={0} max={20} step={1} /></label>
    {:else}
      {@html eq`I = I_0 + \tfrac{A}{1.5}\big[\sin\tfrac{2\pi t}{T} + \tfrac12\sin\tfrac{2\pi\sqrt2\,t}{T}\big]`}
      <label class="control"><span>平均 I₀<output>{`${kamMean} µA/cm²`}</output></span><input type="range" bind:value={kamMean} min={-5} max={20} step={0.5} /></label>
      <label class="control"><span>振幅 A<output>{`${amplitude} µA/cm²`}</output></span><input type="range" bind:value={amplitude} min={0} max={20} step={0.5} /></label>
      <label class="control"><span>基本の周期 T<output>{`${period} ms`}</output></span><input type="range" bind:value={period} min={10} max={300} step={5} /></label>
    {/if}
  </div>
</div>

<style>
  .inputs {
    display: grid;
    grid-template-columns: 3fr 2fr;
    column-gap: 1.5em;
    align-items: start;
    font-size: 0.75em;
    --plot-height: 120;
  }
  .plots,
  .side {
    display: flex;
    flex-direction: column;
    gap: 0.4em;
  }
</style>
