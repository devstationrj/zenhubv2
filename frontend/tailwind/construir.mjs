// Gera o CSS do Tailwind da Visão geral (frontend/static/css/visao-tailwind.css)
// a partir de frontend/tailwind/visao.css e das classes tw: dos templates dela.
// Roda junto com o React no `npm run build`. Como o pacote do React, o arquivo
// gerado vai para o git: o servidor de produção não precisa do Tailwind.

import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const ENTRADA = path.join(AQUI, "visao.css");
export const SAIDA = path.join(AQUI, "..", "static", "css", "visao-tailwind.css");

// O executável do Tailwind, chamado com o mesmo Node (sem npx, sem shell). O
// pacote não exporta caminho nenhum, então vai pelo "bin" do package.json dele.
const CLI = path.join(AQUI, "..", "..", "node_modules", "@tailwindcss", "cli", "dist", "index.mjs");

/** Gera o CSS em `saida` (o teste gera num arquivo temporário e compara). */
export async function construirTailwind(saida = SAIDA) {
  await promisify(execFile)(process.execPath, [CLI, "-i", ENTRADA, "-o", saida, "--minify"], { cwd: AQUI });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await construirTailwind();
  console.log(`feito: ${path.relative(process.cwd(), SAIDA)}`);
}
