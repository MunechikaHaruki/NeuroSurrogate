// マスの中の図と見出しに出す名前。API の群の名前（h+n+c）と、まとめた変数の名前（h+n+c.z1）を、ページの言葉（h, n, c と、ψ か z）にする。

/** まとめるゲートの並び。名前の並びか、群の名前（h+n+c）から。 */
export function gatesText(group: string | string[]): string {
  const gates = typeof group === 'string' ? group.split('+') : group;
  return gates.map(g => g.toLowerCase()).join(', ');
}

/** 当てる区画。多ければ数だけ、限らなければ空。 */
export function compsText(comps: string[] | null): string {
  if (comps === null) return '';
  return comps.length > 4 ? `${comps.length} 区画` : comps.join('・');
}

/** まとめた変数の名前（h+n+c.z1）の、まとめるゲートと記号。KAM の 1 本は等価電位なので ψ、ほかは z。同じ群に 2 本以上あるときだけ番号を残す。 */
export function variableOf(name: string, all: string[], kam: boolean): { gates: string; symbol: string } {
  const at = name.lastIndexOf('.');
  const group = name.slice(0, at);
  const several = all.filter(other => other.startsWith(`${group}.`)).length > 1;
  return { gates: gatesText(group), symbol: kam ? 'ψ' : several ? name.slice(at + 1) : 'z' };
}
