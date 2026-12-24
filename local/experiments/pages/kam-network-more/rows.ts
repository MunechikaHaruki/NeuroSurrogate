/** 表と図に並べるモデル。ψ に戻すゲートと、前段の学習の有無。 */
import type { Row } from '../blocks/compare.svelte';

const NONE = '';
const TAUGHT = 'あり';
const FOUR = 'h, n, a, c';
const CA = 'h, n, a, c ／ Ca だけの区画の c, s';
const ALL = 'h, n, a, c, m, s ／ Ca だけの区画の c, s';

export const ROWS: Row[] = [
  { model: 'network', label: '今の形', cells: [FOUR, NONE] },
  { model: 'kam-ms', label: 'KAM に m, s', cells: ['h, n, a, c, m, s', '学ばない'] },
  { model: 'network-m', label: '+ m', cells: ['h, n, a, c, m', NONE] },
  { model: 'network-ca', label: '+ Ca', cells: [CA, NONE] },
  { model: 'network-m-ca', label: '+ m, Ca', cells: ['h, n, a, c, m ／ Ca だけの区画の c, s', NONE] },
  { model: 'network-s', label: '+ s', cells: ['h, n, a, c, s', NONE] },
  { model: 'network-ms', label: '+ m, s', cells: ['h, n, a, c, m, s', NONE] },
  { model: 'network-all', label: '+ m, s, Ca', cells: [ALL, NONE] },
  { model: 'taught', label: '今の形、前段', cells: [FOUR, TAUGHT] },
  { model: 'taught-ca', label: '+ Ca、前段', cells: [CA, TAUGHT] },
  { model: 'taught-m-ca', label: '+ m, Ca、前段', cells: ['h, n, a, c, m ／ Ca だけの区画の c, s', TAUGHT] },
  { model: 'taught-m-ca-s1', label: '+ m, Ca、前段、種 1', cells: ['h, n, a, c, m ／ Ca だけの区画の c, s', TAUGHT] },
  { model: 'taught-m-ca-s2', label: '+ m, Ca、前段、種 2', cells: ['h, n, a, c, m ／ Ca だけの区画の c, s', TAUGHT] },
  { model: 'dendrite-m-ca', label: '+ m, Ca、樹状突起で学習', cells: ['h, n, a, c, m ／ Ca だけの区画の c, s', TAUGHT] },
  { model: 'taught-s', label: '+ s、前段', cells: ['h, n, a, c, s', TAUGHT] },
  { model: 'taught-ms', label: '+ m, s、前段', cells: ['h, n, a, c, m, s', TAUGHT] },
  { model: 'taught-all', label: '+ m, s, Ca、前段', cells: [ALL, TAUGHT] },
  { model: 'network-all-s1', label: '+ m, s, Ca、種 1', cells: [ALL, NONE] },
  { model: 'network-all-s2', label: '+ m, s, Ca、種 2', cells: [ALL, NONE] },
];
