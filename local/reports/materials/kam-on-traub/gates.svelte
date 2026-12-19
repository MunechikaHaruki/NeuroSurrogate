<!-- soma の静止電位での、各ゲートの KAM の条件に関わる性質の表（計算は compartments.ts の gateProperties）。 -->
<script lang="ts">
  import { gateProperties } from './compartments.ts';

  /** ゲートが何をするか（どの電流を開くか閉じるか）。 */
  const roles: Record<string, string> = {
    m: 'Na 開',
    h: 'Na 閉',
    n: 'K(DR) 開',
    a: 'K(A) 開',
    b: 'K(A) 閉',
    s: 'Ca 開',
    r: 'Ca 閉',
    c: 'K(C) 開',
    q: 'K(AHP) 開',
  };

  /** 効きの符号を、脱分極したときに膜電位をどちらへ動かすかで書く。 */
  function effect(sign: number): string {
    if (sign > 0) return '下';
    if (sign < 0) return '上';
    return '0';
  }

  const rows = gateProperties();
</script>

<table>
  <thead>
    <tr>
      <th>ゲート</th>
      {#each rows as row (row.gate)}
        <th>{row.gate}</th>
      {/each}
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>役割</td>
      {#each rows as row (row.gate)}
        <td class="role">{roles[row.gate]}</td>
      {/each}
    </tr>
    <tr>
      <td>① 逆に解ける</td>
      {#each rows as row (row.gate)}
        <td>{row.invertible ? '○' : '×'}</td>
      {/each}
    </tr>
    <tr>
      <td>② 効き</td>
      {#each rows as row (row.gate)}
        <td>{row.gate === 'q' ? '下' : effect(row.sign)}</td>
      {/each}
    </tr>
    <tr>
      <td>③ 速さ k</td>
      {#each rows as row (row.gate)}
        <td>{row.speed === null ? '—' : row.speed < 0.1 ? row.speed.toFixed(3) : row.speed.toFixed(2)}</td>
      {/each}
    </tr>
  </tbody>
</table>
<p class="note">① の ×：r は −60 mV 以下で 1 に張り付く、q は Ca 濃度 χ で決まる</p>

<style>
  .role {
    font-size: 0.8em;
  }
  .note {
    font-size: 0.6em;
    margin: 0.3em 0 0;
  }
</style>
