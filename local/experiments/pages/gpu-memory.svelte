<!-- 実験 gpu-memory のページ。1 細胞あたりの VRAM の実測が主役で、
  並列数ごとの図、1 ステップの書き込みの表（ncu.csv と cuobjdump.txt の元の列は、開いたときだけ読む）、畳んだツールの出力の目録（押したファイルの中身を API から読んで新しいタブで開く）を置く。発火の一致は見ない（入力は 100 ms の一定の電流 1 本）。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { BenchReply } from '../../../shared/api/bench.ts';
  import { ask } from '../../lib/app/api.ts';
  import Card from '../../lib/draw/Card.svelte';
  import { SERIES } from '../../lib/draw/palette.ts';
  import { axis, plot, PLOT_BASE, type Size } from '../../lib/draw/plot.ts';
  import { eq, tex } from '../../lib/draw/tex.ts';
  import { experiment as current } from './blocks/context.ts';
  import Page from './blocks/page.svelte';

  const LABELS: Record<string, string> = {
    'kam(grouping=h+n+c)': 'KAM',
    'pca-sindy(net=traub19soma,teacher=train9k,grouping=h+n+c)': 'PCA + SINDy',
  };
  /** モデルの呼び名。元のモデルは null。 */
  const nameOf = (model: string | null) => (model === null ? '元のモデル' : (LABELS[model] ?? model));
  const opened = current();
  const experiment = $derived(opened.view.id);

  let reply = $state<BenchReply | null>(null);
  let error = $state('');
  /** ツールの出力を見るモデル。選ぶ前は最初のもの。 */
  let chosenModel = $state<string | null>(null);
  const models = $derived(reply?.benches ?? []);
  const shown = $derived(models.find(b => b.model === chosenModel) ?? models[0]);

  /** ncu.csv と cuobjdump.txt の元の列も読むか。1 ステップの書き込みの表の「元の列」を開いたときだけ。 */
  let detail = $state(false);
  $effect(() => {
    const body = { experiment, detail };
    void opened.version;
    let stale = false;
    // 読み直しの間も前の答えを出しておく（空にするとカードが作り直され、開いた説明が閉じる）
    error = '';
    ask('bench', body)
      .then(result => {
        if (!stale) reply = result;
      })
      .catch(e => {
        if (!stale) error = `GPU の実測を読めない：${e instanceof Error ? e.message : String(e)}`;
      });
    return () => {
      stale = true;
    };
  });

  /** ファイル 1 つの中身を API から読み、新しいタブで開く（JSON と CSV もブラウザがそのまま見せる文字にする）。タブは押したその場で開けておく（待ってから開くとブラウザが止める）。 */
  async function open(bench: string, path: string): Promise<void> {
    const tab = window.open('', '_blank');
    try {
      const result = await ask('bench', { experiment, open: { bench, path } });
      const text = result.opened?.text ?? `${path} が無い`;
      const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      if (tab) tab.location.href = url;
    } catch (e) {
      tab?.close();
      error = `ファイルを読めない：${e instanceof Error ? e.message : String(e)}`;
    }
  }

  /** 実測 1 本のファイルの目録を、ファイルの名前 × 細胞の数の表にする（パスは `<細胞の数>/<ファイルの名前>`）。 */
  function gridOf(files: { path: string; bytes: number }[]): { cells: string[]; names: string[]; sizes: Record<string, number> } {
    const cells: string[] = [];
    const names: string[] = [];
    const sizes: Record<string, number> = {};
    for (const file of files) {
      const [count, name] = file.path.split('/');
      if (!cells.includes(count)) cells.push(count);
      if (!names.includes(name)) names.push(name);
      sizes[file.path] = file.bytes;
    }
    return { cells, names, sizes };
  }

  /** 1 細胞あたりの VRAM の内訳の名前。 */
  const STATE = '持ち越す状態';
  const KERNEL = 'カーネルのコードと定数';
  /** 1 細胞あたりの VRAM の棒の段。モデルごと、測った細胞の数ごと（値は API が割ったもの）。 */
  const bars = $derived.by(() => {
    const all: { cells: number; model: string; part: string; bytes: number }[] = [];
    for (const b of models)
      for (const row of b.summary) {
        if (!row.perCell) continue;
        const model = nameOf(b.model);
        all.push({ cells: row.cells, model, part: STATE, bytes: row.perCell.state });
        all.push({ cells: row.cells, model, part: KERNEL, bytes: row.perCell.kernel });
      }
    return all;
  });

  /** 測った細胞の数ごとに横へ並べ、その中にモデルの棒を立て、持ち越す状態とカーネルを積む。棒の上の数はその和。 */
  function costChart({ width, height }: Size): Element {
    const order = models.map(b => nameOf(b.model));
    return Plot.plot({
      ...PLOT_BASE,
      width: Math.max(280, width),
      height,
      marginTop: 50,
      marginBottom: 50,
      fx: { axis: 'bottom', ...axis('並列数（細胞）'), tickFormat: (n: number) => n.toLocaleString() },
      x: { axis: 'top', domain: order, label: null, tickSize: 0 },
      y: { ...axis('1 細胞あたりの VRAM (B)'), grid: true, insetTop: 18 },
      color: { domain: [STATE, KERNEL], range: [SERIES[0], SERIES[1]], legend: true },
      marks: [Plot.barY(bars, { fx: 'cells', x: 'model', y: 'bytes', fill: 'part', order: [STATE, KERNEL], tip: true }), Plot.text(bars, Plot.groupX({ y: 'sum', text: (v: number[]) => `${Math.round(v.reduce((sum, n) => sum + n, 0)).toLocaleString()} B` }, { fx: 'cells', x: 'model', y: 'bytes', text: 'bytes', dy: -7, fontSize: 11 })), Plot.ruleY([0])],
    });
  }

  /** バイト数を B・KiB・MiB の文字にする。 */
  function bytes(value: number | null): string {
    if (value === null) return '—';
    if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MiB`;
    if (value >= 1024) return `${(value / 1024).toFixed(1)} KiB`;
    return `${value.toFixed(0)} B`;
  }

  /** 中身の大きさの文字。 */
  function size(bytes: number): string {
    return bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
  }
</script>

<Page question="縮約で、1 細胞あたりの VRAM はどれだけ減るか">
{#if error}
  <p class="note" aria-live="polite">停止：{error}</p>
{:else if !reply}
  <p class="note">読んでいる。</p>
{/if}
{#if reply && bars.length > 0}
  <Card kicker="実測" title="並列数と 1 細胞あたりの VRAM">
    <div {@attach plot(costChart)}></div>
    {#snippet info()}
      <p>棒は、細胞ごとに持つ量と、全細胞で 1 つを共有する量を細胞の数で割ったものを積んだもの。細胞ごとに持つ量（持ち越す状態）は、下の表の書き込み量（1 刻みに VRAM へ書き戻す量）を細胞の数で割ったもの。共有する量は、下の表のカーネルのコードと定数の和を細胞の数で割ったもの。</p>
      <p>縮約で持ち越す状態が減ると下の段が下がり、カーネルが大きくなると上の段が上がる。上の段は細胞の数で割るので、並列数が増えるほど薄くなる。</p>
    {/snippet}
  </Card>
{/if}

{#if reply && models.length > 0}
  <Card kicker="実測" title="1 ステップの VRAM への書き込み" moreLabel="ncu.csv と cuobjdump.txt の計算に使う列" subtitle="ncu が測った、1 ステップで VRAM へ書き込んだ量">
    <table>
      <thead>
        <tr><th>モデル</th><th>細胞</th><th>書き込み量</th><th>レジスタスピル</th><th>カーネルのコード</th><th>カーネルの定数</th></tr>
      </thead>
      <tbody>
        {#each models as b (b.name)}
          {#each b.summary as row (row.cells)}
            <tr>
              <td><span class="font-mono">{nameOf(b.model)}</span></td>
              <td>{row.cells.toLocaleString()}</td>
              <td>{bytes(row.storeBytes)}</td>
              <td>{bytes(row.spillBytes)}</td>
              <td>{bytes(row.codeBytes)}</td>
              <td>{bytes(row.constBytes)}</td>
            </tr>
          {:else}
            <tr><td><span class="font-mono">{nameOf(b.model)}</span></td><td colspan="5">まだ回していない。</td></tr>
          {/each}
        {/each}
      </tbody>
    </table>
    {#snippet more()}
      {#if !detail}
        <button type="button" class="rounded-md border border-line px-3 py-1 text-sm hover:bg-line/40" onclick={() => (detail = true)}>元の列を読む</button>
      {/if}
      {#each models as b (b.name)}
        {#each b.summary as row (row.cells)}
          {#if row.ncu}
            <h3 class="font-mono">{nameOf(b.model)}・{row.cells.toLocaleString()} 細胞・ncu.csv</h3>
            <table>
              <thead><tr><th>Kernel Name</th><th>Metric Name</th><th>Metric Value</th></tr></thead>
              <tbody>
                {#each row.ncu as line, i (i)}
                  <tr><td><span class="font-mono">{line.kernel}</span></td><td><span class="font-mono">{line.metric}</span></td><td>{line.value.toLocaleString()}</td></tr>
                {/each}
              </tbody>
            </table>
          {/if}
          {#if row.sections}
            <h3 class="font-mono">{nameOf(b.model)}・{row.cells.toLocaleString()} 細胞・cuobjdump.txt</h3>
            <table>
              <thead><tr><th>Name</th><th>Size</th></tr></thead>
              <tbody>
                {#each row.sections as section (section.name)}
                  <tr><td><span class="font-mono">{section.name}</span></td><td>{section.bytes.toLocaleString()}</td></tr>
                {/each}
              </tbody>
            </table>
          {/if}
        {/each}
      {/each}
    {/snippet}
    {#snippet info()}
      <p>元データは、下の「ツールの出力そのもの」の各細胞の数の <code>ncu.csv</code>。ncu は途中の 1 ステップを、区画ごとのカーネル（Kernel Name が step_comp00 など）に分けて、1 行に 1 つの指標で書いている。</p>
      <p>書き込み量は、Metric Name が <code>l1tex__t_bytes_pipe_lsu_mem_global_op_st.sum</code> の行の Metric Value を全カーネルで足したもの。レジスタスピルは、<code>l1tex__t_bytes_pipe_lsu_mem_local_op_st.sum</code>（書き）と <code>l1tex__t_bytes_pipe_lsu_mem_local_op_ld.sum</code>（読み）の行を同じように足したもの。区画が 1 つなら足さずにそのまま。</p>
      <p>カーネルのコードと定数は、細胞の数ごとの <code>cuobjdump.txt</code> のセクションの表（Sections: の下）の、Name が <code>.text.step_comp…</code>（機械語）と <code>.nv.constant2.step_comp…</code>（コードに埋め込んだ定数）の行の Size（16 進）を全カーネルで足したもの。cuobjdump.txt と <code>ptxas.txt</code> は、XLA が書いた 1 刻みのカーネルの PTX を同じ版の ptxas でコンパイルし直したもの。モデルの係数はここに入り、細胞の数によらず全細胞で 1 つを共有する。</p>
      <p>持ち越す状態は毎ステップ書き戻すので、書き込み量がステップをまたいで持つ量にあたる。レジスタスピルは、レジスタに収まらず VRAM（local メモリ）へ逃げた量。</p>
    {/snippet}
  </Card>
{/if}

{#if reply && models.length > 0}
  <details>
    <summary class="cursor-pointer text-sm text-subtle">ツールの出力そのもの</summary>
    <Card kicker="生データ" title="GPU の実測のファイル" subtitle="細胞の数ごとの、ツールが書いたファイル">
    <div class="not-prose flex flex-wrap items-center gap-2">
      <span class="text-sm text-subtle">モデル</span>
      {#each models as b (b.name)}
        <button type="button" class={['rounded-md border px-3 py-1 font-mono text-sm', b.name === shown?.name ? 'border-green bg-green/10 text-green' : 'border-line hover:bg-line/40']} onclick={() => (chosenModel = b.model)}
          >{nameOf(b.model)}{#if b.run.state !== 'done'}<small class="ml-1 text-subtle">{b.run.state}</small>{/if}</button
        >
      {/each}
    </div>
    {#if shown}
      {@const b = shown}
      {@const grid = gridOf(b.files)}
      <p class="note">run <span class="font-mono">{b.run.run}</span></p>
      {#if grid.names.length === 0}
        <p class="note">まだ回していない。</p>
      {:else}
        <table>
          <thead>
            <tr
              ><th>ファイル</th>{#each grid.cells as count (count)}<th>{Number(count).toLocaleString()} 細胞</th>{/each}</tr
            >
          </thead>
          <tbody>
            {#each grid.names as name (name)}
              <tr>
                <td><span class="font-mono">{name}</span></td>
                {#each grid.cells as count (count)}
                  {@const path = `${count}/${name}`}
                  <td
                    >{#if grid.sizes[path] !== undefined}<button type="button" class="text-green underline" onclick={() => open(b.name, path)}>開く</button> <small class="text-subtle">{size(grid.sizes[path])}</small>{:else}—{/if}</td
                  >
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    {/if}
    </Card>
  </details>
{/if}

  <h3>1 細胞あたりの VRAM の中身</h3>
  {@html eq`\frac{\text{VRAM}}{\text{細胞}} = \underbrace{8\,\text{B} \times (\text{持ち越す状態の数})}_{\text{縮約で減る}} + \underbrace{\frac{\text{カーネルのコード} + \text{定数}}{N}}_{\text{全細胞で 1 つを共有}}`}
  <ul>
    <li>縮約で減るのは 1 つ目だけ。5 区画で {@html tex`h, n, c`} を 1 本にまとめ、状態は 1 細胞 121 個から 111 個になる。</li>
    <li>カーネルは縮約の式の分だけ大きくなるが、並べる細胞の数 {@html tex`N`} で割るので、並列数が増えると消える。</li>
    <li>式の途中の値がレジスタに収まらないと、VRAM へ溢れる（レジスタスピル）。溢れていないことを表で確かめる。</li>
  </ul>

  <h3>測り方</h3>
  <p>1 スレッドが 1 区画を持つ GPU のカーネルで、19 区画の細胞を並べて回す。どのモデルも、その区画に無いチャネルのゲートは持ち越さない。測るのは 1 刻みに VRAM へ書く量で、速さは見ない。</p>
</Page>
