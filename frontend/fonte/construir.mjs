// Transforma os .jsx desta pasta no JavaScript que o navegador lê
// (frontend/static/js/*-react.js). Rode com `npm run build` depois de mexer
// num .jsx. O arquivo gerado vai para o git: o servidor de produção não
// precisa do React nem do esbuild instalados — só serve o arquivo pronto.

import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SAIDA = path.join(AQUI, "..", "static", "js");

// "base" leva o React inteiro e entra na página antes das ilhas (base.jsx); as outras são
// as ilhas, que leem o React dele em vez de embutir uma cópia cada.
export const PACOTES = ["base", "login", "acoes", "mural", "graficos", "pesquisa"].map((nome) => ({
  fonte: path.join(AQUI, `${nome}.jsx`),
  saida: path.join(SAIDA, `${nome}-react.js`),
  ...(nome === "base" ? { base: true } : {}),
}));

// O que o pacote base expõe em globalThis.__zenReact (as mesmas chaves de base.jsx).
const DO_PACOTE_BASE = /^(react|react-dom|react-dom\/client|react\/jsx-runtime)$/;

/** Nas ilhas, importar o React vira ler do pacote base. Sem ele na página, o erro diz o que falta. */
const reactCompartilhado = {
  name: "react-compartilhado",
  setup(obra) {
    obra.onResolve({ filter: DO_PACOTE_BASE }, (pedido) => ({ path: pedido.path, namespace: "zen-react" }));
    obra.onLoad({ filter: /.*/, namespace: "zen-react" }, (pedido) => ({
      loader: "js",
      contents: `const base = globalThis.__zenReact;
if (!base) throw new Error("base-react.js precisa ser carregado antes das ilhas React.");
module.exports = base[${JSON.stringify(pedido.path)}];`,
    }));
  },
};

// O temporário fica ao lado do destino: rename troca o arquivo pronto de uma vez,
// inclusive quando a saída fica em outro disco. Falha não deixa JavaScript cortado.
async function publicar(arquivos) {
  for (const arquivo of arquivos) {
    await mkdir(path.dirname(arquivo.path), { recursive: true });
    const temporario = `${arquivo.path}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporario, arquivo.contents, { flag: "wx" });
      await rename(temporario, arquivo.path);
    } finally {
      await rm(temporario, { force: true });
    }
  }
}

/** As mesmas opções para gravar o arquivo e para o teste conferir se ele está em dia. */
export async function construir(pacote, { gravar = true } = {}) {
  const resultado = await build({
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
    write: false,
    plugins: pacote.base ? [] : [reactCompartilhado],
  });
  if (gravar) await publicar(resultado.outputFiles);
  return resultado;
}

async function prepararPacotes(pacotes) {
  const resultados = await Promise.allSettled(pacotes.map((pacote) => construir(pacote, { gravar: false })));
  const falha = resultados.find((resultado) => resultado.status === "rejected");
  if (falha) throw falha.reason;
  return resultados.flatMap((resultado) => resultado.value.outputFiles);
}

/** Compila todos antes de publicar: erro em uma ilha preserva os pacotes anteriores. */
export async function construirPacotes(pacotes = PACOTES) {
  await publicar(await prepararPacotes(pacotes));
}

async function construirTudo() {
  // O Tailwind da Visão geral sai no mesmo comando: um `npm run build` só.
  const { construirTailwind, SAIDA: saidaCss } = await import("./tailwind.mjs");
  const temporaria = await mkdtemp(path.join(tmpdir(), "zen-build-"));
  try {
    const saidaTemporaria = path.join(temporaria, "visao-tailwind.css");
    // Independentes, React e Tailwind podem compilar juntos. Nenhum destino muda
    // enquanto houver erro de compilação em qualquer uma das duas etapas.
    const etapas = await Promise.allSettled([
      prepararPacotes(PACOTES),
      construirTailwind(saidaTemporaria),
    ]);
    const falha = etapas.find((etapa) => etapa.status === "rejected");
    if (falha) throw falha.reason;
    const arquivos = etapas[0].value;
    arquivos.push({ path: saidaCss, contents: await readFile(saidaTemporaria) });
    await publicar(arquivos);
    for (const arquivo of arquivos) console.log(`feito: ${path.relative(process.cwd(), arquivo.path)}`);
  } finally {
    await rm(temporaria, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await construirTudo();
}
