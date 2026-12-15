<!--
  論文のまとめが扱う原典の一覧。表紙の題（#）の下に置き、論文ごとに題、著者、掲載先と、原典への口（DOI と、手元にあれば原著 PDF）を並べる。
  書誌の正本は核の ./core.bib（BibTeX。修論と同じもの）と背景の ./background/background.bib で、keys はそのキーの並び（どちらから引いてもよい）。原著 PDF は同じディレクトリの <キー>.pdf（Git の外）で、無ければ口を出さない。
-->
<script lang="ts">
  import { parse } from '@retorquere/bibtex-parser';
  import core from './core.bib?raw';
  import background from './background/background.bib?raw';

  /** 手元にある原著 PDF（./<キー>.pdf）の URL。 */
  const PDFS = import.meta.glob<string>(['./*.pdf', './background/*.pdf'], { eager: true, query: '?url', import: 'default' });

  let { keys }: { keys: string[] } = $props();

  // 題の大文字はそのまま残す（既定では文頭だけ大文字にされる）
  const entries = [core, background].flatMap(source => parse(source, { sentenceCase: false }).entries);

  /** キーの論文の、出す書誌。無ければ null。 */
  function citation(key: string) {
    const fields = entries.find(e => e.key === key)?.fields;
    if (!fields) return null;
    const volume = fields.volume ? ` ${fields.volume}${fields.number ? `(${fields.number})` : ''}` : '';
    const pages = fields.pages ? `, pp. ${fields.pages}` : '';
    return {
      title: fields.title,
      authors: fields.author?.map(a => [a.firstName, a.prefix, a.lastName].filter(Boolean).join(' ')).join(', '),
      venue: fields.journal ? `${fields.journal}${volume}${pages}, ${fields.year}` : String(fields.year ?? ''),
      doi: fields.doi,
      pdf: PDFS[`./${key}.pdf`] ?? PDFS[`./background/${key}.pdf`],
    };
  }
</script>

<div class="refs">
  {#each keys as key (key)}
    {@const c = citation(key)}
    {#if c}
      <div class="ref">
        <span class="title">{c.title}</span>
        <span>{c.authors}</span>
        <span>{c.venue}</span>
        <span class="links">
          {#if c.doi}<a href={`https://doi.org/${c.doi}`} target="_blank" rel="noreferrer">doi:{c.doi}</a>{/if}
          {#if c.pdf}<a href={c.pdf} target="_blank" rel="noreferrer">原著 PDF</a>{/if}
        </span>
      </div>
    {:else}
      <p>core.bib にも background.bib にも {key} が無い。</p>
    {/if}
  {/each}
</div>

<style>
  .refs {
    display: flex;
    flex-direction: column;
    gap: 1em;
    margin-top: 1em;
  }
  .ref {
    display: flex;
    flex-direction: column;
    gap: 0.15em;
    font-size: 0.85em;
  }
  .ref .title {
    font-weight: 600;
  }
  .links {
    display: flex;
    gap: 1.5em;
    justify-content: inherit;
  }
</style>
