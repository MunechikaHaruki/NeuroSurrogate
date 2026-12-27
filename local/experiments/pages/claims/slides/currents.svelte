<!-- 学習に使った電流と、試験に使った電流の波形。縦軸は入れる区画ごとにそろえる。値は API の inputs から読む。 -->
<script lang="ts">
  import * as Plot from '@observablehq/plot';
  import { PALETTE } from 'svx-kit/palette';
  import type { InputsReply } from '../../../../../shared/api/inputs.ts';
  import { ask } from '../../../../lib/app/api.ts';
  import { fitted, type Size } from '../../../../lib/draw/plot.ts';
  import { experiment } from '../../blocks/context.ts';

  type Tile = { input: string; label: string; dendrite?: boolean; source?: { text: string; doi: string } };
  const TRAUB = { text: 'Traub 1991', doi: '10.1152/jn.1991.66.2.635' };
  const KISTLER = { text: 'Kistler 1997', doi: '10.1162/neco.1997.9.5.1015' };
  const TESTS: Tile[] = [
    { input: 'steady', label: '一定（3 段階）', source: TRAUB },
    { input: 'kistler', label: 'ランダム', source: KISTLER },
    { input: 'quasi', label: '準周期', source: { text: 'Kepler 1992', doi: '10.1007/BF00197717' } },
    { input: 'synapse', label: 'シナプス' },
    { input: 'chirp', label: 'チャープ' },
    { input: 'pulse', label: '矩形' },
    { input: 'dendrite', label: '樹状突起へ一定', dendrite: true, source: TRAUB },
    { input: 'dendrite-kistler', label: '樹状突起へランダム', dendrite: true, source: KISTLER },
  ];
  /** 描く時間の範囲 [ms]。 */
  const WINDOW: [number, number] = [0, 2000];

  const opened = experiment();
  /** 学習の電流の系列。学習するモデルはどれも同じ。 */
  const training = opened.view.models.find(m => m.train !== null)!.train!;
  const tiles: Tile[] = [{ input: training, label: '学習' }, ...TESTS];

  let replies = $state.raw<InputsReply[] | string>();
  $effect(() => {
    Promise.all(tiles.map(t => ask('inputs', { experiment: opened.view.id, input: t.input, comp: 'soma', models: [], window: WINDOW }))).then(
      all => (replies = all),
      e => (replies = String(e)),
    );
  });

  /** 同じ区画へ入れる電流を全部含む縦軸の範囲。 */
  function extent(all: InputsReply[], dendrite: boolean): [number, number] {
    const values = tiles.flatMap((t, i) => (Boolean(t.dendrite) === dendrite ? all[i]!.points.flatMap(p => p.current.map(q => q.y)) : []));
    return [Math.min(0, ...values), Math.max(...values)];
  }

  function chart({ width, height }: Size, reply: InputsReply, domain: [number, number], color: string): Element {
    return Plot.plot({
      width,
      height,
      marginLeft: 36,
      marginRight: 4,
      marginTop: 5,
      marginBottom: 5,
      style: { background: 'transparent', fontFamily: 'inherit', fontSize: '11px' },
      x: { domain: WINDOW, axis: null },
      y: { domain, ticks: 3, tickSize: 3, label: null },
      marks: [Plot.ruleY([0], { stroke: PALETTE.neutral, strokeOpacity: 0.4 }), reply.points.map(p => Plot.line(p.current, { x: 'x', y: 'y', stroke: color, strokeWidth: 1.1, clip: true }))],
    });
  }
</script>

{#if typeof replies === 'string'}
  <p>（図を読めない：{replies}）</p>
{:else if replies}
  {@const all = replies}
  <div class="grid">
    {#each tiles as tile, i (tile.input)}
      <div class={{ training: i === 0 }}>
        <div class="head">
          <b>{tile.label}</b>
          {#if tile.source}<a href={`https://doi.org/${tile.source.doi}`} target="_blank" rel="noreferrer">{tile.source.text}</a>{/if}
        </div>
        <div {@attach fitted(size => chart(size, all[i]!, extent(all, Boolean(tile.dendrite)), i === 0 ? PALETTE.rust : PALETTE.green), 270, 78)}></div>
      </div>
    {/each}
  </div>
{:else}
  <p>（図を読んでいる）</p>
{/if}

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.4cqw 2cqw;
    font-size: 1.9cqw;
  }
  .head {
    display: flex;
    justify-content: space-between;
    white-space: nowrap;
  }
  .training b {
    color: var(--svx-rust);
  }
</style>
