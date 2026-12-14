import test from "node:test";
import assert from "node:assert/strict";
import {renderWikiMarkdown} from "../frontend/static/js/wiki-markdown.js";
test("WikiZen: Markdown seguro, tabelas, código, listas e links",()=>{
 const html=renderWikiMarkdown("# Título\n\n**bold** *itálico* ~~riscado~~\n\n- [x] Feito\n\n1. Item\n\n> Citação\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n\x60\x60\x60\n<script>alert(1)</script>\n\x60\x60\x60\n\n[ok](https://example.com/)\n[bad](javascript:alert%281%29)\n<img src=x onerror=alert(1)>");
 for(const expected of ["<h1>Título</h1>","<strong>bold</strong>","<em>itálico</em>","<del>riscado</del>","☑ Feito","<ol>","<blockquote>","<table>","<pre><code>","href=\"https://example.com/\"","&lt;script&gt;","&lt;img"])assert.ok(html.includes(expected),expected);
 assert.doesNotMatch(html,/<script|<img|href="javascript:/i);
});
