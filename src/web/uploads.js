// Leitura do corpo do pedido (formulario comum ou com arquivo) e guarda das artes.
//
// A arte da demanda e o unico upload do painel. Regras:
//   - so imagem, conferida pelos primeiros bytes do arquivo (o nome e o tipo
//     que o navegador manda nao provam nada);
//   - SVG fica de fora de proposito: pode carregar script;
//   - ate 8 MB;
//   - o arquivo so vai para o disco depois de o formulario inteiro ser aceito.
//
// Onde ficam: media/, fora do git. Nao da para recriar a partir do codigo — e
// a pasta que precisa de backup proprio.

import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import busboy from "busboy";
import express from "express";

export const TAMANHO_MAXIMO_DA_ARTE = 8 * 1024 * 1024;
const CAMPO_DO_ARQUIVO = "imagem";

const ASSINATURAS = [
  { ext: "png", confere: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: "jpg", confere: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "gif", confere: (b) => b.length > 6 && ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString("latin1")) },
  {
    ext: "webp",
    confere: (b) => b.length > 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  },
];

/** { ext } se o conteudo e mesmo uma imagem aceita; { erro } se nao. */
export function conferirImagem(buffer) {
  if (!buffer?.length) return { erro: "O arquivo enviado está vazio." };
  const achada = ASSINATURAS.find((a) => a.confere(buffer));
  return achada ? { ext: achada.ext } : { erro: "Envie uma imagem PNG, JPEG, GIF ou WebP." };
}

/** Grava a arte em media/demandas/AAAA/MM/<id>.<ext> e devolve o caminho relativo. */
export async function guardarImagem(pastaMidia, buffer, ext, agora = new Date()) {
  const ano = agora.getUTCFullYear();
  const mes = String(agora.getUTCMonth() + 1).padStart(2, "0");
  const relativo = `demandas/${ano}/${mes}/${randomUUID()}.${ext}`;
  const destino = path.join(pastaMidia, relativo);
  await mkdir(path.dirname(destino), { recursive: true });
  await writeFile(destino, buffer, { flag: "wx" });
  return relativo;
}

/** Apaga uma arte. Nunca sai de media/, e falha em silencio (o arquivo ja pode nem existir). */
export async function apagarImagem(pastaMidia, relativo) {
  if (!relativo) return;
  const raiz = path.resolve(pastaMidia);
  const alvo = path.resolve(raiz, relativo);
  if (!alvo.startsWith(raiz + path.sep)) return;
  try {
    await unlink(alvo);
  } catch {
    /* nada a apagar */
  }
}

// ------------------------------------------------------------ leitura do corpo

function lerMultipart(req, res, next) {
  const corpo = Object.create(null);
  let arquivo = null;
  let recusado = null;

  let leitor;
  try {
    leitor = busboy({
      headers: req.headers,
      limits: { fileSize: TAMANHO_MAXIMO_DA_ARTE, files: 1, fields: 60, fieldSize: 256 * 1024, parts: 70 },
    });
  } catch {
    return res.status(400).type("text/plain").send("Formulario ilegivel.");
  }

  leitor.on("field", (nome, valor) => {
    corpo[nome] = valor;
  });

  leitor.on("file", (nome, fluxo, info) => {
    if (nome !== CAMPO_DO_ARQUIVO) return fluxo.resume(); // so a arte e aceita
    const pedacos = [];
    fluxo.on("data", (p) => pedacos.push(p));
    fluxo.on("limit", () => {
      recusado = `A imagem passa de ${TAMANHO_MAXIMO_DA_ARTE / 1024 / 1024} MB.`;
    });
    fluxo.on("end", () => {
      const buffer = Buffer.concat(pedacos);
      // Navegador manda parte vazia quando nenhum arquivo foi escolhido.
      if (buffer.length > 0 && !recusado) arquivo = { nome: info.filename, buffer };
    });
  });

  leitor.on("error", () => {
    if (!res.headersSent) res.status(400).type("text/plain").send("Formulario ilegivel.");
  });
  leitor.on("close", () => {
    req.body = corpo;
    req.arquivo = arquivo;
    req.arquivoRecusado = recusado;
    next();
  });
  req.pipe(leitor);
}

/** Middleware unico para POST: urlencoded ou multipart, sempre deixando req.body preenchido. */
export function lerCorpo() {
  const urlencoded = express.urlencoded({ extended: false, limit: "256kb", parameterLimit: 200 });
  return (req, res, next) => {
    req.arquivo = null;
    req.arquivoRecusado = null;
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      req.body = Object.create(null);
      return next();
    }
    const tipo = String(req.headers["content-type"] ?? "");
    if (tipo.startsWith("multipart/form-data")) return lerMultipart(req, res, next);
    urlencoded(req, res, (erro) => {
      req.body ??= Object.create(null);
      next(erro);
    });
  };
}
