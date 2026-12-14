// Completa a análise de imports do Knip: templates e assets entram por strings
// no Express/Nunjucks. Só lê código; não abre banco, .env ou arquivos enviados.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";
import { ROTAS } from "../backend/web/rotas.js";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pastaTemplates = "frontend/templates/";
const pastaEstatica = "frontend/static/";
const listar = (pasta) => readdirSync(path.join(raiz, pasta), { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile()).map((f) => path.relative(raiz, path.join(f.parentPath, f.name)).split(path.sep).join("/"));
const backend = listar("backend").filter((f) => f.endsWith(".js"));
const templates = listar("frontend/templates").filter((f) => f.endsWith(".html"));
const assets = listar("frontend/static");
const existentes = new Set([...templates, ...assets]);
const fontes = new Map([...backend, ...templates, ...assets.filter(f => f.startsWith("frontend/static/js/") && f.endsWith(".js") && !f.endsWith("-react.js"))].map((f) => [f, readFileSync(path.join(raiz, f), "utf8").replace(/\{#[\s\S]*?#\}/g, "")]));
const referencias = new Map();
const falhas = new Set();
// O Knip também considera testes. Este grafo exige que cada módulo do backend
// tenha um caminho real pelo servidor ou CLI; só compila, sem executar o app.
const comandos = JSON.parse(readFileSync(path.join(raiz, "package.json"), "utf8")).scripts;
const entradas = [...new Set(Object.values(comandos).flatMap(c => [...c.matchAll(/\bnode\s+(?:--watch\s+)?(backend\/[\w/.-]+\.js)\b/g)].map(m => m[1])))];
const grafo = await build({
  absWorkingDir: raiz, entryPoints: entradas,
  bundle: true, packages: "external", platform: "node", format: "esm",
  write: false, outdir: path.join(os.tmpdir(), "central-auditoria-grafo"),
  metafile: true, treeShaking: false, logLevel: "silent",
});
const executaveis = backend.filter((f) => Object.hasOwn(grafo.metafile.inputs, f));
for (const arquivo of backend) if (!executaveis.includes(arquivo)) falhas.add(`${arquivo}: sem caminho de execução pelo servidor ou CLI`);
const apontar = (origem, destino) => {
  if (!existentes.has(destino)) falhas.add(`${origem}: recurso ausente ${destino}`);
  if (!referencias.has(origem)) referencias.set(origem, new Set());
  referencias.get(origem).add(destino);
};

for (const [arquivo, texto] of fontes) {
  if (arquivo.startsWith("frontend/static/")) {
    // Módulos ES do navegador podem importar outros recursos locais.
    // Seguir apenas dependências literais; o grafo continua exigindo uma
    // entrada alcançável pelo servidor, não basta um módulo referenciar outro.
    if (arquivo.endsWith(".js")) {
      for (const m of texto.matchAll(/\b(?:import|export)\s+(?:(?:[^;\n]*?)\s+from\s+)?["'](\.{1,2}\/[^"'\s]+)["']/g)) {
        const alvo = m[1].split(/[?#]/)[0];
        apontar(arquivo, path.posix.normalize(path.posix.join(path.posix.dirname(arquivo), alvo)));
      }
      for (const m of texto.matchAll(/\bimport\s*\(\s*["'](\.{1,2}\/[^"'\s]+)["']\s*\)/g)) {
        const alvo = m[1].split(/[?#]/)[0];
        apontar(arquivo, path.posix.normalize(path.posix.join(path.posix.dirname(arquivo), alvo)));
      }
    }
    continue;
  }
  // Includes/imports/extends literais e caminhos de páginas/blocos nas visões.
  for (const m of texto.matchAll(/["']((?:(?:paginas|parciais)\/)?[\w-]+\.html)["']/g)) apontar(arquivo, pastaTemplates + m[1]);
  for (const m of texto.matchAll(/estatico\(\s*['"]([^'"]+)['"]\s*\)/g)) apontar(arquivo, pastaEstatica + m[1]);
  // Caminhos estáticos literais no HTML (incluindo bibliotecas vendorizadas).
  if (arquivo.endsWith(".html")) for (const m of texto.matchAll(/(?:src|href)=["\']\/static\/([^"\'?#]+)["\']/g)) apontar(arquivo, pastaEstatica + m[1]);
  // Um arquivo estatico servido por caminho pelo backend (res.sendFile(path.join(pastaEstatica, "js", "sw.js"))).
  for (const m of texto.matchAll(/sendFile\(\s*path\.join\(\s*[\w.]*pastaEstatica\s*,\s*((?:['"][^'"]+['"]\s*,?\s*)+)\)/g)) apontar(arquivo, pastaEstatica + m[1].match(/['"]([^'"]+)['"]/g).map((x) => x.slice(1, -1)).join("/"));
  for (const m of texto.matchAll(/\burl\(\s*['"]([\w]+)['"]/g)) {
    if (!Object.hasOwn(ROTAS, m[1])) falhas.add(`${arquivo}: rota desconhecida ${m[1]}`);
  }
}

// O PDF.js carrega seus mapas, fontes e WASM dinamicamente, conforme o PDF.
const importador = "frontend/static/js/meet-importar.js";
const prefixo = pastaEstatica + "vendor/meet-presentations/";
const codigoImportador = fontes.get(importador) || "";
for (const nome of ["pdf.mjs", "pdf.worker.mjs", "jszip.min.js"]) {
  if (codigoImportador.includes('VENDOR+"' + nome + '"')) apontar(importador, prefixo + nome);
}
for (const dir of ["cmaps", "standard_fonts", "wasm"]) {
  if (!codigoImportador.includes('VENDOR+"' + dir + '/"')) continue;
  const itens = assets.filter(f => f.startsWith(prefixo + dir + "/"));
  if (!itens.length) falhas.add(importador + ": diretório PDF.js ausente " + dir);
  for (const item of itens) apontar(importador, item);
}

// O manifesto do aplicativo aponta os ícones por "src": "/static/...".
for (const arquivo of assets.filter((f) => f.endsWith(".webmanifest"))) {
  for (const m of readFileSync(path.join(raiz, arquivo), "utf8").matchAll(/"src"\s*:\s*"\/static\/([^"]+)"/g)) apontar(arquivo, pastaEstatica + m[1]);
}

// O caso atual usa estatico(); imports/URLs locais em CSS também são seguidos.
for (const arquivo of assets.filter((f) => f.endsWith(".css"))) {
  const texto = readFileSync(path.join(raiz, arquivo), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of texto.matchAll(/(?:url\(\s*["']?|@import\s+["'])([^\s"')]+)(?:["']?\s*\)|["'])/g)) {
    const alvo = m[1].split(/[?#]/)[0];
    if (/^(?:[a-z]+:|\/\/|#)/i.test(m[1])) continue;
    const destino = alvo.startsWith("/static/") ? pastaEstatica + alvo.slice(8)
      : path.posix.normalize(path.posix.join(path.posix.dirname(arquivo), alvo));
    apontar(arquivo, destino);
  }
}

// Percorrer a partir do backend também detecta grupos de templates órfãos
// que continuam incluindo uns aos outros, sem nenhuma tela que os carregue.
const usados = new Set(executaveis);
const pendentes = [...executaveis];
for (let i = 0; i < pendentes.length; i++) {
  for (const destino of referencias.get(pendentes[i]) ?? []) if (!usados.has(destino)) {
    usados.add(destino); pendentes.push(destino);
  }
}
for (const arquivo of [...templates, ...assets]) if (!usados.has(arquivo)) falhas.add(`${arquivo}: sem caminho de uso a partir do backend`);

if (falhas.size) {
  for (const falha of falhas) console.error(falha);
  process.exitCode = 1;
} else {
  console.log(`Recursos conectados: ${backend.length} módulos de backend, ${templates.length} templates e ${assets.length} arquivos estáticos; rotas literais válidas.`);
}
