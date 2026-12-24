<!-- 結果の表（口 compare）。行はモデル、列は与えた電流、マスは soma の発火の一致率 Γ。何を並べ、何と呼ぶかは置くページが決める：
  fields は行の見出しの欄（形の式、まとめる組など）、rows は行、groups は列のまとまり。
  マスを押すと、その 1 マスの中身（./cell/cell.svelte）が表のすぐ下に開き、もう一度押すと閉じる。選んだマスは URL の # に `<実験>/<系列>/<選んだモデル|重ねるモデル…>/<掃引の点の番号>` で書く。 -->
<script lang="ts" module>
  /** 行：宣言のモデルの名前、図の凡例にも使う短い名前、見出しの欄（fields の順。HTML で、式は tex`…`）。 */
  export type Row = { model: string; label: string; cells?: string[] };
  /** 列のまとまり。columns は系列と、掃引なら点の番号（省けば 0）と、見出し。note は見出しの下の一言。 */
  export type Group = { label: string; note?: string; columns: { input: string; point?: number; label: string }[] };
</script>

<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import type { CompareReply } from '../../../../shared/api/compare.ts';
  import type { ModelView, OpCounts } from '../../../../shared/api/model.ts';
  import { ask } from '../../../lib/app/api.ts';
  import { hash as readHash, replaceHash } from '../../../lib/app/hash.svelte.ts';
  import { later } from '../../../lib/app/selection.svelte.ts';
  import { untrack } from 'svelte';
  import { experiment } from './context.ts';
  import Cell from './cell/cell.svelte';

  let {
    fields = [],
    rows,
    groups,
    states = false,
    ops = false,
  }: {
    fields?: string[];
    rows: Row[];
    groups: Group[];
    /** 細胞 1 つの状態の数の列を出すか。最初の列の系列の細胞で数える。 */
    states?: boolean;
    /** 1 刻みの演算の回数の列を出すか。 */
    ops?: boolean;
  } = $props();

  const opened = experiment();
  const id = $derived(opened.view.id);

  /** 表の値。読み直す間は前の答えを残す。 */
  let reply = $state.raw<CompareReply | string>();
  $effect(() => {
    const request = { experiment: id, comp: 'soma' };
    void opened.version;
    return later(
      () => ask('compare', request),
      value => (reply = value),
    );
  });
  const columns = $derived(groups.flatMap(g => g.columns.map((c, i) => ({ ...c, point: c.point ?? 0, first: i === 0 }))));
  const labels = $derived(Object.fromEntries(rows.map(r => [r.model, r.label])));
  /** 宣言に無い名前（ページが古い）。 */
  const unknown = $derived([...rows.map(r => r.model).filter(m => !opened.view.models.some(x => x.name === m)), ...columns.map(c => c.input).filter(i => !opened.view.inputs.includes(i))]);

  /** モデルの名前 → 演算の回数と状態の数。1 本ずつ頼み、届いた行から埋める。 */
  let costs = $state<Record<string, ModelView['cost']>>({});
  $effect(() => {
    if (!ops && !states) return;
    const request = { experiment: id, part: null, net: states ? groups[0]?.columns[0]?.input : undefined };
    const models = rows.map(r => r.model);
    let alive = true;
    void (async () => {
      for (const model of models) {
        const cost = await ask('model', { ...request, model }).then(
          found => found.model.cost,
          () => null,
        );
        if (!alive) return;
        costs[model] = cost;
      }
    })();
    return () => {
      alive = false;
    };
  });
  const total = (o: OpCounts) => o.exp + o.div + o.pm + o.mul;
  /** 置き換えた区画 1 つあたりの演算の回数。区画の種類ごとに違うモデルは、区画の数で平均する。 */
  function perComp(cost: ModelView['cost'] | undefined): string {
    if (cost === undefined) return '…';
    if (cost === null || cost.kinds.length === 0) return '—';
    let sum = 0;
    let comps = 0;
    for (const kind of cost.kinds) {
      const n = kind.comps.length;
      sum += n * total(kind.ops);
      comps += n;
    }
    return (sum / comps).toFixed(0);
  }
  /** 元のモデルの費用（どのモデルの答えでも同じ）。 */
  const base = $derived(Object.values(costs).find(c => c));

  /** Γ の色。−1〜1 に固定し、青が 1、白が 0（偶然と同じ）、赤が負。 */
  const color = Plot.scale({ color: { type: 'diverging', scheme: 'RdBu', domain: [-1, 1], pivot: 0, clamp: true } });

  /** # が指すマス（系列と、| でつないだモデル）が、この表のものか。1 ページに表が 2 つ以上あってもよい。 */
  const owns = (input: string, models: string) => rows.some(r => r.model === models.split('|')[0]) && columns.some(c => c.input === input);

  /** 開いているマスと、一緒に重ねるモデル。 */
  let selected = $state.raw<{ input: string; point: number; model: string } | null>(null);
  let overlay = $state.raw<string[]>([]);
  $effect.pre(() => {
    const [name, input, models, point] = readHash().split('/');
    if (name !== id || !input || !models) return;
    untrack(() => {
      if (!owns(input, models)) {
        selected = null;
        return;
      }
      const [model = '', ...others] = models.split('|');
      selected = { input, model, point: Number(point ?? 0) || 0 };
      overlay = others;
    });
  });
  $effect(() => {
    const parts = selected ? [id, selected.input, [selected.model, ...overlay].join('|'), selected.point] : [id];
    untrack(() => {
      // 同じページのほかの表が選んでいるあいだは、消さない
      const [name, input, models] = readHash().split('/');
      if (!selected && name === id && input && models && !owns(input, models)) return;
      replaceHash(parts.join('/'));
    });
  });
  const isSelected = (input: string, point: number, model: string) => selected?.input === input && selected.point === point && selected.model === model;
  function press(input: string, point: number, model: string): void {
    if (isSelected(input, point, model)) {
      selected = null;
      return;
    }
    selected = { input, point, model };
    overlay = overlay.filter(m => m !== model);
  }
  /** 開いているマスの列の見出し。 */
  const heading = $derived.by(() => {
    if (!selected) return '';
    const { input, point } = selected;
    const group = groups.find(g => g.columns.some(c => c.input === input && (c.point ?? 0) === point));
    const column = group?.columns.find(c => c.input === input && (c.point ?? 0) === point);
    return [group?.label, column?.label].filter(Boolean).join('・') || input;
  });
</script>

{#if typeof reply === 'string'}
  <p class="note">読めなかった：{reply}</p>
{:else}
  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th rowspan="2" class="label"></th>
          {#each fields as field (field)}<th rowspan="2">{field}</th>{/each}
          {#if states}<th rowspan="2" class="number">1 細胞の状態<small>元は {base?.states?.original ?? '…'} 個</small></th>{/if}
          {#if ops}<th rowspan="2" class="number">1 区画の演算<small>元は {base ? total(base.original) : '…'} 回</small></th>{/if}
          {#each groups as g (g.label)}<th colspan={g.columns.length} class="group first"
              >{g.label}{#if g.note}<small>{g.note}</small>{/if}</th
            >{/each}
        </tr>
        <tr>
          {#each columns as c, i (i)}<th class={['value', c.first && 'first']} title={c.input}>{c.label}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as row (row.model)}
          <tr>
            <th scope="row" class="label" title={row.model}>{row.label}</th>
            {#each fields as field, i (field)}<td>{@html row.cells?.[i] ?? ''}</td>{/each}
            {#if states}<td class="number">{costs[row.model] === undefined ? '…' : (costs[row.model]?.states?.replaced ?? '—')}</td>{/if}
            {#if ops}
              {@const found = costs[row.model]}
              <td class="number" title={found ? found.kinds.map(k => `${k.comps.join('・')}：exp ${k.ops.exp}、割り算 ${k.ops.div}、足し引き ${k.ops.pm}、掛け算 ${k.ops.mul}`).join('\n') : ''}>{perComp(found)}</td>
            {/if}
            {#each columns as c, i (i)}
              {@const cell = reply?.series.find(s => s.input === c.input)?.cells[row.model]?.[c.point]}
              <td class={['cell', c.first && 'first']}>
                {#if cell}
                  {@const g = cell.gamma}
                  <button type="button" aria-pressed={isSelected(c.input, c.point, row.model)} class:strong={g !== null && g >= opened.measures.gammaLine} class:light={g !== null && Math.abs(g) > 0.6} style:background={g === null ? undefined : color.apply(g)} title={g === null && !cell.diverged ? 'どちらも発火しないか、元のモデルが発散したので決まらない' : ''} onclick={() => press(c.input, c.point, row.model)}>{cell.diverged ? '発散' : g === null ? '—' : g.toFixed(2).replace('-0.00', '0.00')}</button>
                {/if}
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <p class="caption">soma の発火の時刻の一致率 Γ（±{opened.measures.coincidenceWindow} ms。1 で完全に一致、0 で偶然と同じ）。空のマスは、まだ回していない。マスを押すと、波形と、ずれた理由が開く。</p>
  {#if unknown.length > 0}<p class="note">宣言に無い名前：{unknown.join('、')}</p>{/if}
  {#if selected}
    {@const s = selected}
    <section class="opened" aria-label="選んだマスの中身">
      <div class="head">
        <h4>{labels[s.model] ?? s.model} <span>×</span> {heading}</h4>
        <button type="button" onclick={() => (selected = null)}>閉じる</button>
      </div>
      <Cell input={s.input} point={s.point} model={s.model} {overlay} {labels} onOverlay={models => (overlay = models)} />
    </section>
  {/if}
{/if}

<style>
  .scroll {
    overflow-x: auto;
  }
  table {
    border-collapse: collapse;
    font-size: 0.8125rem;
    line-height: 1.25rem;
  }
  th,
  td {
    padding: 0.25rem 0.75rem 0.25rem 0;
    text-align: left;
    vertical-align: middle;
  }
  thead th {
    vertical-align: bottom;
    color: var(--svx-subtle);
    font-weight: 500;
    font-size: 0.75rem;
    line-height: 1.125rem;
  }
  small {
    display: block;
    font-weight: 400;
    font-size: 0.6875rem;
  }
  thead .group {
    color: var(--svx-ink);
    font-weight: 600;
  }
  .group,
  .value {
    padding: 0.25rem 0.375rem;
    text-align: center;
  }
  .label {
    min-width: 7rem;
    font-weight: 600;
  }
  /* 欄の式は途中で折らない */
  tbody td {
    white-space: nowrap;
  }
  .number {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .first {
    border-left: 1px solid var(--svx-line);
  }
  tbody tr {
    border-top: 1px solid var(--svx-line);
  }
  .cell {
    padding: 2px 1px;
  }
  .cell button {
    display: block;
    box-shadow: none;
    border: 0;
    border-radius: 0.25rem;
    background: #eef0ea;
    padding: 0.4375rem 0.25rem;
    width: 100%;
    min-width: 3.5rem;
    color: var(--svx-ink);
    font-size: 0.8125rem;
    line-height: 1rem;
    font-variant-numeric: tabular-nums;
  }
  .cell .strong {
    font-weight: 700;
  }
  .cell .light {
    color: white;
  }
  .cell button:hover {
    outline: 1px solid var(--svx-neutral);
  }
  .cell button[aria-pressed='true'] {
    outline: 2px solid var(--svx-ink);
    outline-offset: 1px;
  }
  .caption {
    margin: 0;
    color: var(--svx-subtle);
    font-size: 0.8125rem;
  }
  .opened {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    border-left: 3px solid var(--svx-green);
    padding-left: 1rem;
    min-width: 0;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }
  h4 {
    margin: 0;
    font-weight: 700;
  }
  h4 span {
    color: var(--svx-neutral);
  }
</style>
