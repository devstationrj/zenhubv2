// Transforma os .jsx desta pasta no JavaScript que o navegador lê
// (frontend/static/js/*-react.js). Rode com `npm run build` depois de mexer
// num .jsx. O arquivo gerado vai para o git: o servidor de produção não
// precisa do React nem do esbuild instalados — só serve o arquivo pronto.

import path from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SAIDA = path.join(AQUI, "..", "static", "js");

export const PACOTES = [
  { fonte: path.join(AQUI, "login.jsx"), saida: path.join(SAIDA, "login-react.js") },
  { fonte: path.join(AQUI, "acoes.jsx"), saida: path.join(SAIDA, "acoes-react.js") },
  { fonte: path.join(AQUI, "mural.jsx"), saida: path.join(SAIDA, "mural-react.js") },
];

/** As mesmas opções para gravar o arquivo e para o teste conferir se ele está em dia. */
export function construir(pacote, { gravar = true } = {}) {
  return build({
    entryPoints: [pacote.fonte],
    outfile: pacote.saida,
    bundle: true,
    minify: true,
    format: "iife",
    target: "es2020",
    jsx: "automatic",
    charset: "utf8",
    legalComments: "none",
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "silent",
    write: gravar,
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const pacote of PACOTES) {
    await construir(pacote);
    console.log(`feito: ${path.relative(process.cwd(), pacote.saida)}`);
  }
  // O Tailwind da Visão geral sai no mesmo comando: um `npm run build` só.
  const { construirTailwind, SAIDA } = await import("../tailwind/construir.mjs");
  await construirTailwind();
  console.log(`feito: ${path.relative(process.cwd(), SAIDA)}`);
}
