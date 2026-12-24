<!-- スライド traub-model（../traub-model.svx）の区画のスライドに置く、錐体細胞の形の図。図の名前 name を受け、その図（操作欄と 3D）を描く。slide なら 3D と等価円柱への置き換えのスライダーとキャプション caption だけを置き、置き換えた後は区画の番号を出す。形の計算は shape.ts。 -->
<script lang="ts">
  import { Canvas, T } from '@threlte/core';
  import { HTML, OrbitControls } from '@threlte/extras';
  import * as THREE from 'three';
  import { PALETTE } from 'svx-kit/palette';
  import { clamp, equivalentCylinders, pyramidalCell, type Part } from './shape.ts';

  /** 描く図の名前と、スライドに置くか。 */
  let { name, slide = false, caption = '' }: { name: string; slide?: boolean; caption?: string } = $props();

  type Focus = Part | 'all';
  type Description = { name: string; origin: string; role: string };

  /** 各部分の出どころと役割。Dayan & Abbott §1.1・図1.1A。 */
  const PARTS: Record<Part, Description> = {
    soma: { name: '細胞体（soma）', origin: '三角錐の形をした本体。皮質では直径 10〜50 µm。', role: '樹状突起から集まった電流を受け、スパイクを作って軸索へ渡す。' },
    apical: { name: '尖端樹状突起（apical dendrite）', origin: '錐の先（apex）から出る太い 1 本。途中で斜めの枝を出し、遠くの先端で房のように分かれる。', role: 'シナプス入力を受け取る。' },
    basal: { name: '基底樹状突起（basal dendrite）', origin: '錐の底（base）の側から、下向きの円錐の中へ広がる細めの枝の束。', role: 'シナプス入力を受け取る。尖端と役割は同じで、違うのは出る場所と形。' },
    axon: { name: '軸索（axon）', origin: '錐の底の中央から出る 1 本。途中で側枝（collateral）を出す。', role: '出力（スパイク）をほかの細胞へ運ぶ。' },
  };
  /** 部分ごとの色。 */
  const COLORS: Record<Part, string> = { soma: PALETTE.ink, apical: PALETTE.green, basal: PALETTE.rust, axon: PALETTE.blue };
  const PULSE = PALETTE.amber;
  const options: { value: Focus; label: string }[] = [
    { value: 'all', label: 'すべて' },
    { value: 'soma', label: '細胞体' },
    { value: 'apical', label: '尖端樹状突起' },
    { value: 'basal', label: '基底樹状突起' },
    { value: 'axon', label: '軸索' },
  ];

  // ---- 形：枝ごとに滑らかな曲線と管を作る ----
  type Tube = { part: Part; curve: THREE.CatmullRomCurve3; geometry: THREE.TubeGeometry };
  const tubes: Tube[] = [];
  for (const branch of pyramidalCell()) {
    const vectors: THREE.Vector3[] = [];
    for (const p of branch.points) vectors.push(new THREE.Vector3(p.x, p.y, p.z));
    const curve = new THREE.CatmullRomCurve3(vectors);
    tubes.push({ part: branch.part, curve, geometry: new THREE.TubeGeometry(curve, 32, branch.radius * 1.4, 10, false) });
  }

  // ---- 状態 ----
  let focus = $state<Focus>('all');
  let morph = $state(0);
  let basalCount = $state(8);
  let apicalCount = $state(10);
  const compartments = $derived(equivalentCylinders(basalCount, apicalCount));
  let playing = $state(true);
  let clock = $state(0);

  /** 信号の 1 周期（s）。樹状突起を内向きに 0–1.2 s、細胞体で 1.2–1.6 s、軸索を外向きに 1.6–3.0 s。 */
  const PERIOD = 3;
  const phase = $derived(clock % PERIOD);

  $effect(() => {
    if (!playing) return;
    let id = 0;
    let previous = performance.now();
    function frame(now: number) {
      clock += (now - previous) / 1000;
      previous = now;
      id = requestAnimationFrame(frame);
    }
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  });

  /** 選んだ部分は濃く、ほかは薄く描く。置き換えの割合 morph で木を消していく。 */
  function treeOpacity(part: Part): number {
    const emphasis = focus === 'all' || focus === part ? 1 : 0.15;
    return emphasis * (1 - morph);
  }
  function cylinderOpacity(part: Part): number {
    const emphasis = focus === 'all' || focus === part ? 1 : 0.2;
    return emphasis * morph;
  }

  /** 信号の位置。樹状突起は先端 (u=1) から根元 (u=0) へ、軸索は根元から先端へ動く。 */
  function pulseAt(tube: Tube): THREE.Vector3 | null {
    if (tube.part === 'axon') {
      if (phase < 1.6) return null;
      return tube.curve.getPointAt(clamp((phase - 1.6) / 1.4));
    }
    if (phase >= 1.2) return null;
    return tube.curve.getPointAt(clamp(1 - phase / 1.2));
  }
  const pulses = $derived.by(() => {
    const found: { key: number; position: THREE.Vector3 }[] = [];
    if (morph > 0.5) return found;
    for (let i = 0; i < tubes.length; i++) {
      const position = pulseAt(tubes[i]);
      if (position) found.push({ key: i, position });
    }
    return found;
  });
  const somaGlow = $derived(phase >= 1.2 && phase < 1.6 ? 0.9 : 0);

  /** 名前の札。tree は木の形のとき、そうでなければ区画の列のときに出す。 */
  const LABELS: { text: string; at: [number, number, number]; tree: boolean }[] = [
    { text: '尖端樹状突起', at: [1.5, 15.5, 0], tree: true },
    { text: '基底樹状突起', at: [6, -4, 2], tree: true },
    { text: '軸索', at: [1.5, -16, 0], tree: true },
    { text: '細胞体', at: [-4.2, 0.3, 0], tree: true },
    { text: '区画 19', at: [3.2, 13, 0], tree: false },
    { text: '尖端側 10〜19', at: [5.2, 7.4, 0], tree: false },
    { text: '区画 9 細胞体', at: [4.6, 0, 0], tree: false },
    { text: '基底側 1〜8', at: [4.6, -5.8, 0], tree: false },
    { text: '区画 1', at: [3, -9.8, 0], tree: false },
  ];

  const reading = $derived(morph >= 0.5 ? '置き換え後：枝分かれの形は、二本の円柱の太さと長さと、区画の数だけに縮む。' : focus === 'all' ? (phase < 1.2 ? '入力：シナプス入力が樹状突起の先から細胞体へ集まる。' : phase < 1.6 ? '細胞体：集まった電流で膜電位が上がり、スパイクが出る。' : '出力：スパイクが軸索を通ってほかの細胞へ運ばれる。') : `${PARTS[focus].name}：${PARTS[focus].origin}${PARTS[focus].role}`);
</script>

{#snippet pyramidalCellFigure()}
  {#if !slide}
    <label class="control">
      <span>強調する部分</span>
      <select bind:value={focus}>
        {#each options as option (option.value)}
          <option value={option.value}>{option.label}</option>
        {/each}
      </select>
    </label>
  {/if}
  <label class="control">
    <span>等価円柱への置き換え<output>{`${Math.round(morph * 100)}%`}</output></span>
    <input type="range" bind:value={morph} min={0} max={1} step={0.01} aria-valuetext={`${Math.round(morph * 100)}%`} />
  </label>
  {#if !slide}
    <label class="control">
      <span>基底側の区画数<output>{basalCount}</output></span>
      <input type="range" bind:value={basalCount} min={1} max={16} step={1} />
    </label>
    <label class="control">
      <span>尖端側の区画数<output>{apicalCount}</output></span>
      <input type="range" bind:value={apicalCount} min={1} max={20} step={1} />
    </label>
    <button type="button" onclick={() => (playing = !playing)}>{playing ? '信号を止める' : '信号を流す'}</button>
  {/if}
  <div class={['w-full overflow-hidden rounded-md border border-line bg-white', slide ? 'stage' : 'h-[32rem]']}>
    <Canvas>
      <T.PerspectiveCamera makeDefault position={slide ? [34, 1, 48] : [28, 3, 40]} fov={42}>
        <OrbitControls enableDamping autoRotate={playing} autoRotateSpeed={0.8} target={[0, 1.5, 0]} />
      </T.PerspectiveCamera>
      <T.AmbientLight intensity={0.8} />
      <T.DirectionalLight position={[10, 20, 12]} intensity={1.6} />
      <T.DirectionalLight position={[-12, -6, -10]} intensity={0.5} />

      {#each tubes as tube, i (i)}
        <T.Mesh geometry={tube.geometry}>
          <T.MeshStandardMaterial color={COLORS[tube.part]} roughness={0.55} transparent opacity={treeOpacity(tube.part)} depthWrite={treeOpacity(tube.part) > 0.5} />
        </T.Mesh>
      {/each}
      <T.Mesh position={[0, 0, 0]}>
        <T.ConeGeometry args={[1.25, 2.8, 32]} />
        <T.MeshStandardMaterial color={COLORS.soma} emissive={PULSE} emissiveIntensity={somaGlow} roughness={0.5} transparent opacity={treeOpacity('soma')} />
      </T.Mesh>

      {#each pulses as pulse (pulse.key)}
        <T.Mesh position={[pulse.position.x, pulse.position.y, pulse.position.z]}>
          <T.SphereGeometry args={[0.38, 16, 16]} />
          <T.MeshBasicMaterial color={PULSE} />
        </T.Mesh>
      {/each}

      {#each compartments as c, i (i)}
        <T.Mesh position={[c.center.x, c.center.y, c.center.z]}>
          <T.CylinderGeometry args={[c.radius, c.radius, c.length, 32]} />
          <T.MeshStandardMaterial color={COLORS[c.part]} roughness={0.5} transparent opacity={cylinderOpacity(c.part)} depthWrite={cylinderOpacity(c.part) > 0.5} />
        </T.Mesh>
      {/each}

      {#each LABELS as label (label.text)}
        <HTML position={label.at}><span class="label" style:opacity={label.tree ? 1 - morph : morph}>{label.text}</span></HTML>
      {/each}
    </Canvas>
  </div>
  {#if slide && caption}<p class="caption">{caption}</p>{/if}
  {#if !slide}
    <p class="calculation">区画の列：1–{basalCount} 基底側、{basalCount + 1} 細胞体、{basalCount + 2}–{basalCount + 1 + apicalCount} 尖端側（全 {basalCount + 1 + apicalCount} 区画）</p>
    <p class="reading" aria-live="polite">{reading}</p>
    <p class="note">ドラッグで回し、ホイールで拡大できる。形は Dayan & Abbott 図1.1A の配置を真似た模式で、実測の形態ではない。</p>
  {/if}
{/snippet}

<div class={{ 'on-slide': slide }}>
  {#if name === 'pyramidalCell'}{@render pyramidalCellFigure()}{/if}
</div>

<style>
  .on-slide {
    display: flex;
    flex-direction: column;
    gap: 0.6cqw;
    font-size: 2.1cqw;
    line-height: 1.3;
  }
  .on-slide .control,
  .on-slide .control :global(*) {
    margin: 0;
    font-size: 2.1cqw;
  }
  .stage {
    height: 28cqw;
  }
  .label {
    pointer-events: none;
    white-space: nowrap;
    border-radius: 0.25rem;
    background: rgb(255 255 255 / 0.8);
    padding: 0.1em 0.4em;
    font-size: 0.75rem;
  }
  .on-slide .label {
    font-size: 2.1cqw;
  }
  .caption {
    margin: 0;
    text-align: center;
  }
</style>
