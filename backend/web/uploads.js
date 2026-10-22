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
import { createWriteStream } from "node:fs";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import busboy from "busboy";
import express from "express";
import { LIMITE_JSON_TRELLO } from "../dominio/importacao-trello.js";

export const TAMANHO_MAXIMO_DA_ARTE = 8 * 1024 * 1024;
export const IMAGENS_POR_ENVIO = 10;
// "imagem" e a arte do cartao e do item da agenda; "foto", a da pessoa da equipe;
// "capa", a do projeto, do arquivo e do influenciador (sem ela aqui o campo era ignorado
// em silencio, por isso a capa "nao pegava" — corrigido em 22/10/2026).
const CAMPOS_DE_ARQUIVO = ["imagem", "foto", "capa"];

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

// ------------------------------------------------- anexos do chat (em fluxo)
//
// O chat aceita foto, video e arquivo, e um video nao cabe na memoria de um
// servidor pequeno (o Starter do Render tem 512 MB): aqui o arquivo vai direto
// para o disco, pedaco a pedaco, e so os primeiros bytes ficam na memoria para
// descobrir o que e. Limites por tipo; o excedente e cortado e apagado.
//
// So comeca a gravar depois de ver o token de CSRF (campo _csrf, que o
// formulario manda antes dos arquivos, ou o cabecalho): sem isso, um link
// malicioso aberto por quem esta logado encheria o disco.

export const LIMITES_DO_CHAT = { imagem: 8 * 1024 * 1024, video: 40 * 1024 * 1024, arquivo: 20 * 1024 * 1024 };
export const ANEXOS_POR_ENVIO = 5;
const MAIOR_LIMITE = Math.max(...Object.values(LIMITES_DO_CHAT));
// Extensoes aceitas como "arquivo" (pelo nome, ja que nao tem assinatura confiavel). Nada que o navegador execute.
const EXTENSOES_DE_ARQUIVO = new Set(["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "csv", "txt", "zip", "rar", "mp3", "wav", "m4a", "psd", "ai", "srt", "key", "numbers", "pages", "odt", "ods"]);

/** Descobre o tipo pelos primeiros bytes (e, para arquivo, pela extensao do nome). */
export function tipoDoAnexo(cabeca, nome) {
  const img = conferirImagem(cabeca);
  if (!img.erro) return { tipo: "imagem", ext: img.ext };
  const b = cabeca;
  const ftyp = b.length > 12 && b.subarray(4, 8).toString("latin1") === "ftyp";
  if (ftyp) {
    const marca = b.subarray(8, 12).toString("latin1");
    return { tipo: "video", ext: /^qt/.test(marca) ? "mov" : "mp4" };
  }
  if (b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { tipo: "video", ext: "webm" };
  const ext = String(nome ?? "").split(".").pop().toLowerCase();
  if (b.length > 4 && b.subarray(0, 4).toString("latin1") === "%PDF") return { tipo: "arquivo", ext: "pdf" };
  if (EXTENSOES_DE_ARQUIVO.has(ext)) return { tipo: "arquivo", ext };
  return { erro: "Esse tipo de arquivo não entra no chat. Mande foto, vídeo (MP4, MOV, WebM), PDF, documento, planilha, apresentação ou ZIP." };
}

export function lerAnexosParaODisco(pastaMidia) {
  return async function lerAnexos(req, res, next) {
    const corpo = Object.create(null);
    const anexos = [];
    let recusa = null;
    let confirmado = false; // o token de CSRF ja chegou e bate?
    const pendentes = [];
    const esperado = req.sessao?.csrf ?? null;
    const confere = (token) => Boolean(esperado && token && String(token) === esperado);
    if (confere(req.headers["x-csrf-token"])) confirmado = true;

    let leitor;
    try {
      leitor = busboy({ headers: req.headers, limits: { fileSize: MAIOR_LIMITE, files: ANEXOS_POR_ENVIO, fields: 20, fieldSize: 64 * 1024, parts: 30 } });
    } catch {
      return res.status(400).type("text/plain").send("Formulário ilegível.");
    }

    leitor.on("field", (nome, valor) => {
      corpo[nome] = valor;
      if (nome === "_csrf" && confere(valor)) confirmado = true;
    });

    leitor.on("file", (campo, fluxo, info) => {
      if (campo !== "arquivo" || !confirmado) return fluxo.resume();
      const nome = nomeParaMostrar(info.filename);
      const agora = new Date();
      const pasta = path.join(pastaMidia, "chat", String(agora.getUTCFullYear()), String(agora.getUTCMonth() + 1).padStart(2, "0"));
      const temp = path.join(pasta, `${randomUUID()}.parte`);
      let tipo = null;
      let cabeca = Buffer.alloc(0);
      let tamanho = 0;
      let escrita = null;
      let erro = null;
      let aberto = null;

      const garantir = () => {
        if (!aberto) aberto = mkdir(pasta, { recursive: true }).then(() => { escrita = createWriteStream(temp, { flags: "wx" }); return escrita; });
        return aberto;
      };

      const tarefa = new Promise((resolver) => {
        const fechar = () => {
          const fim = () => resolver({ temp, nome, tipo, tamanho, erro });
          if (escrita) escrita.end(fim);
          else fim();
        };
        fluxo.on("data", (pedaco) => {
          if (erro) return;
          if (!tipo) {
            cabeca = Buffer.concat([cabeca, pedaco]);
            if (cabeca.length < 16 && !fluxo.readableEnded) return;
            const r = tipoDoAnexo(cabeca, nome);
            if (r.erro) { erro = r.erro; return fluxo.resume(); }
            tipo = r;
            pedaco = cabeca;
          }
          tamanho += pedaco.length;
          if (tamanho > LIMITES_DO_CHAT[tipo.tipo]) {
            erro = `${tipo.tipo === "video" ? "O vídeo" : tipo.tipo === "imagem" ? "A imagem" : "O arquivo"} passa de ${LIMITES_DO_CHAT[tipo.tipo] / 1024 / 1024} MB.`;
            return fluxo.resume();
          }
          fluxo.pause();
          garantir().then((w) => { w.write(pedaco, () => fluxo.resume()); }).catch(() => { erro = "Não deu para guardar o arquivo."; fluxo.resume(); });
        });
        fluxo.on("limit", () => { erro ??= "O arquivo é grande demais."; });
        fluxo.on("end", () => {
          // Arquivo menor que 16 bytes nunca decidiu o tipo.
          if (!tipo && !erro) {
            const r = cabeca.length ? tipoDoAnexo(cabeca, nome) : { erro: "O arquivo enviado está vazio." };
            if (r.erro) erro = r.erro;
          }
          if (aberto) aberto.then(fechar, fechar);
          else fechar();
        });
        fluxo.on("error", () => { erro ??= "Falha ao receber o arquivo."; fechar(); });
      });
      pendentes.push(tarefa);
    });
    leitor.on("filesLimit", () => { recusa ??= `Envie no máximo ${ANEXOS_POR_ENVIO} arquivos por vez.`; });
    leitor.on("error", () => { if (!res.headersSent) res.status(400).type("text/plain").send("Formulário ilegível."); });

    leitor.on("close", async () => {
      const prontos = await Promise.all(pendentes);
      for (const p of prontos) {
        if (p.erro || !p.tipo || recusa) {
          recusa ??= p.erro;
          await unlink(p.temp).catch(() => {});
          continue;
        }
        const definitivo = p.temp.replace(/\.parte$/, `.${p.tipo.ext}`);
        try {
          await rename(p.temp, definitivo);
          anexos.push({ arquivo: path.relative(pastaMidia, definitivo).split(path.sep).join("/"), nome: p.nome, tipo: p.tipo.tipo, tamanho: p.tamanho });
        } catch {
          recusa ??= "Não deu para guardar o arquivo.";
          await unlink(p.temp).catch(() => {});
        }
      }
      // Recusou um, recusa o envio inteiro (como nas artes): nada fica pela metade.
      if (recusa) for (const a of anexos) await unlink(path.join(pastaMidia, a.arquivo)).catch(() => {});
      req.body = corpo;
      req.anexos = recusa ? [] : anexos;
      req.anexoRecusado = recusa;
      req.arquivos = [];
      req.arquivo = null;
      req.arquivoRecusado = null;
      req.motivoDaRecusa = null;
      next();
    });
    req.pipe(leitor);
  };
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
function lerImportacaoTrello(req, res, next) {
  req.body = Object.create(null);
  req.importacaoTrello = null;
  req.erroImportacao = "";
  let confirmado = Boolean(req.headers["x-csrf-token"] && req.headers["x-csrf-token"] === req.sessao?.csrf);
  let leitor;
  try { leitor = busboy({ headers: req.headers, limits: { fileSize: LIMITE_JSON_TRELLO, files: 1, fields: 5, fieldSize: 2000, parts: 7 } }); }
  catch { return res.status(400).type("text/plain").send("Formulário ilegível."); }
  leitor.on("field", (nome, valor) => { req.body[nome] = valor; if (nome === "_csrf" && valor === req.sessao?.csrf) confirmado = true; });
  leitor.on("file", (campo, fluxo, info) => {
    if (!confirmado || campo !== "trello") return fluxo.resume();
    if (!/\.json$/i.test(info.filename)) { req.erroImportacao = "Selecione um arquivo .json exportado do Trello."; return fluxo.resume(); }
    const partes = [];
    fluxo.on("limit", () => { req.erroImportacao = "O JSON passa de 10 MB. Exporte um quadro por arquivo."; });
    fluxo.on("data", (parte) => partes.push(parte));
    fluxo.on("end", () => { if (!fluxo.truncated) req.importacaoTrello = Buffer.concat(partes).toString("utf8"); });
  });
  leitor.on("filesLimit", () => { req.erroImportacao = "Envie um JSON de quadro por vez."; });
  leitor.on("error", () => res.status(400).type("text/plain").send("Arquivo ilegível."));
  leitor.on("finish", () => { if (!res.headersSent) next(); });
  req.pipe(leitor);
}

export function lerCorpo({ pastaMidia } = {}) {
  const anexosDoChat = pastaMidia ? lerAnexosParaODisco(pastaMidia) : null;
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
      // Os anexos do chat vao em fluxo para o disco (foto, video, arquivo), nao para a memoria.
      if (anexosDoChat && /^\/chat\/\d+\/anexar\/$/.test(req.path)) return anexosDoChat(req, res, next);
      if (req.path === "/demandas/importar/trello/") return lerImportacaoTrello(req, res, next);
      return lerMultipart(req, res, next);
    }
    urlencoded(req, res, (erro) => {
      req.body ??= Object.create(null);
      next(erro);
    });
  };
}
