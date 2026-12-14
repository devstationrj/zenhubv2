import test from "node:test";
import assert from "node:assert/strict";
import {renderWikiMarkdown} from "../frontend/static/js/wiki-markdown.js";
test("WikiZen: Markdown seguro, tabelas, código, listas e links",()=>{
 const html=renderWikiMarkdown("# Título\n\n**bold** *itálico* ~~riscado~~\n\n- [x] Feito\n\n1. Item\n\n> Citação\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n\x60\x60\x60\n<script>alert(1)</script>\n\x60\x60\x60\n\n[ok](https://example.com/)\n[bad](javascript:alert%281%29)\n<img src=x onerror=alert(1)>");
 for(const expected of ["<h1>Título</h1>","<strong>bold</strong>","<em>itálico</em>","<del>riscado</del>","☑ Feito","<ol>","<blockquote>","<table>",'<pre tabindex="0" role="region" aria-label="Bloco de código com rolagem"><code>',"href=\"https://example.com/\"","&lt;script&gt;","&lt;img"])assert.ok(html.includes(expected),expected);
 assert.doesNotMatch(html,/<script|<img|href="javascript:/i);
 assert.match(html,/class="wiki-table-scroll" role="region" aria-label="Tabela do artigo com rolagem horizontal" tabindex="0"/);
 assert.match(html,/<th scope="col">A<\/th>/);
});

test("índice usa IDs previsíveis e não inclui código cercado; links internos estritos",()=>{
 const indice=[],html=renderWikiMarkdown("## Seção <x>\n\n## Seção <x>\n\n\x60\x60\x60\n# não entra\n\x60\x60\x60\n\n[Artigo](/conhecimento/42/)\n[Inseguro](//example.com/)",{indice});
 assert.deepEqual(indice.map(x=>x.id),["wiki-secao-1","wiki-secao-2"]);
 assert.match(html,/id="wiki-secao-1"/);assert.match(html,/href="\/conhecimento\/42\/"/);assert.doesNotMatch(html,/href="\/\/|<x>/);
});
