// 書き物に受けた指摘の形。人の発言を含み公開しないので repo に置かず、ビューアを置く画面が渡す（viewer/state.svelte.ts の feedback）。

/** 指摘のまとまり 1 つ。title は題、lines は指摘を 1 行 1 つ、sources は出典（href があれば開ける）。 */
export type Feedback = { title: string; lines: string[]; sources: { title: string; href?: string }[] };
