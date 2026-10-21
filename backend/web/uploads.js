// Leitura do corpo do pedido (formulario comum ou com arquivo) e guarda das artes.
//
// As imagens (do cartao dos quadros, do item da agenda e a foto da pessoa da equipe) sao o
// unico upload do painel. Regras:
//   - so imagem, conferida pelos primeiros bytes do arquivo (o nome e o tipo
//     que o navegador manda nao provam nada);
//   - SVG fica de fora de proposito: pode carregar script;
//   - ate 8 MB cada, ate 10 por envio;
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
export const IMAGENS_POR_ENVIO = 10;
// "imagem" e a arte do cartao e do item da agenda; "foto", a da pessoa da equipe.
const CAMPOS_DE_ARQUIVO = ["imagem", "foto"];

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

/** Grava a arte em media/<pasta>/AAAA/MM/<id>.<ext> e devolve o caminho relativo. */
export async function guardarImagem(pastaMidia, buffer, ext, agora = new Date(), pasta = "quadros") {
  const ano = agora.getUTCFullYear();
  const mes = String(agora.getUTCMonth() + 1).padStart(2, "0");
  const relativo = `${pasta}/${ano}/${mes}/${randomUUID()}.${ext}`;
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

/** O nome do arquivo so para mostrar na tela: sem pasta, sem caractere de controle, curto. */
export function nomeParaMostrar(nome) {
  const limpo = String(nome ?? "").split(/[/\\]/).pop().replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (limpo || "imagem").slice(0, 160);
}

// ------------------------------------------------------------ leitura do corpo

function lerMultipart(req, res, next) {
  const corpo = Object.create(null);
  const arquivos = [];
  let recusado = null;
  let motivo = null; // "grande" | "muitas": para quem so precisa do codigo

  let leitor;
  try {
    leitor = busboy({
      headers: req.headers,
      limits: { fileSize: TAMANHO_MAXIMO_DA_ARTE, files: IMAGENS_POR_ENVIO, fields: 60, fieldSize: 256 * 1024, parts: 80 },
    });
  } catch {
    return res.status(400).type("text/plain").send("Formulário ilegível.");
  }

  // Campo repetido (as caixas de "membros" de uma equipe) vira lista, como no
  // formulario urlencoded.
  leitor.on("field", (nome, valor) => {
    if (!(nome in corpo)) corpo[nome] = valor;
    else corpo[nome] = [].concat(corpo[nome], valor);
  });

  leitor.on("file", (nome, fluxo, info) => {
    if (!CAMPOS_DE_ARQUIVO.includes(nome)) return fluxo.resume(); // so imagem e aceita
    const pedacos = [];
    let grande = false;
    fluxo.on("data", (p) => pedacos.push(p));
    fluxo.on("limit", () => {
      grande = true;
      recusado ??= `A imagem passa de ${TAMANHO_MAXIMO_DA_ARTE / 1024 / 1024} MB.`;
      motivo ??= "grande";
    });
    fluxo.on("end", () => {
      const buffer = Buffer.concat(pedacos);
      // Navegador manda parte vazia quando nenhum arquivo foi escolhido.
      if (buffer.length > 0 && !grande) arquivos.push({ nome: info.filename, buffer });
    });
  });
  leitor.on("filesLimit", () => {
    recusado ??= `Envie no máximo ${IMAGENS_POR_ENVIO} imagens por vez.`;
    motivo ??= "muitas";
  });

  leitor.on("error", () => {
    if (!res.headersSent) res.status(400).type("text/plain").send("Formulário ilegível.");
  });
  leitor.on("close", () => {
    req.body = corpo;
    req.arquivos = recusado ? [] : arquivos;
    req.arquivo = req.arquivos[0] ?? null;
    req.arquivoRecusado = recusado;
    req.motivoDaRecusa = motivo;
    next();
  });
  req.pipe(leitor);
}

/** Middleware unico para POST: urlencoded ou multipart, sempre deixando req.body preenchido. */
export function lerCorpo() {
  const urlencoded = express.urlencoded({ extended: false, limit: "256kb", parameterLimit: 200 });
  return (req, res, next) => {
    req.arquivo = null;
    req.arquivos = [];
    req.arquivoRecusado = null;
    req.motivoDaRecusa = null;
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      req.body = Object.create(null);
      return next();
    }
    const tipo = String(req.headers["content-type"] ?? "");
    if (tipo.startsWith("multipart/form-data")) {
      // O corpo com arquivo vai para a memoria (ate 10 x 8 MB). Ler isso para
      // quem nem entrou deixaria qualquer um encher a memoria do servidor: o
      // token de CSRF so e conferido depois, porque vem dentro do corpo.
      if (!req.usuario) {
        res.set("Connection", "close");
        return res.status(403).renderizar("erros/403.html", {
          titulo: "Envio não confirmado",
          mensagem: "Sua sessão expirou. Entre de novo e repita o envio.",
        });
      }
      return lerMultipart(req, res, next);
    }
    urlencoded(req, res, (erro) => {
      req.body ??= Object.create(null);
      next(erro);
    });
  };
}
