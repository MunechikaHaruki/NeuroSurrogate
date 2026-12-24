/** 発火の塊（バースト）の数え方。 */

/** 塊の中の発火の間隔の上限 (ms)。 */
export const BURST_GAP = 20;

export type Bursts = { spikes: number; bursts: number; perBurst: number };

/** 発火の時刻を、間隔が BURST_GAP 未満で続くまとまりに分け、2 発以上のものを塊と数える。 */
export function countBursts(times: number[]): Bursts {
  let bursts = 0;
  let inBursts = 0;
  let size = 0;
  function close() {
    if (size < 2) return;
    bursts += 1;
    inBursts += size;
  }
  for (let i = 0; i < times.length; i++) {
    if (i > 0 && times[i]! - times[i - 1]! >= BURST_GAP) {
      close();
      size = 0;
    }
    size += 1;
  }
  close();
  return { spikes: times.length, bursts, perBurst: bursts > 0 ? inBursts / bursts : 0 };
}
