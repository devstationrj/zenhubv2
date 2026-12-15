// Leitura do corpo do pedido (formulario comum ou com arquivo) e guarda das artes.
//
// Imagens de capa e fotos sao conferidas pelos primeiros bytes (o nome e o tipo
//     que o navegador manda nao provam nada);
//   - SVG fica de fora de proposito: pode carregar script;
//   - ate 8 MB cada, ate 10 por envio;
// Galerias e chat tambem recebem videos em fluxo, ate 40 MB, sem guardar o
// arquivo inteiro na memoria. As galerias so aceitam imagens e videos.
//
// Onde ficam: media/, fora do git. Nao da para recriar a partir do codigo — e
// a pasta que precisa de backup proprio.

import { randomUUID } from "node:crypto";
import { AsyncResource } from "node:async_hooks";
import { createWriteStream } from "node:fs";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

import { tipoDoAnexo } from "../arquivos.js";
export { conferirImagem } from "../arquivos.js";

import busboy from "busboy";
import express from "express";
import { LIMITE_JSON_TRELLO } from "../dominio/importacao-trello.js";

export const TAMANHO_MAXIMO_DA_ARTE = 8 * 1024 * 1024;
export const IMAGENS_POR_ENVIO = 10;
export const TAMANHO_MAXIMO_DO_VIDEO = 40 * 1024 * 1024;
// "imagem" e a arte do cartao e do item da agenda; "foto", a da pessoa da equipe;
// "capa", a do projeto, do arquivo e do influenciador (sem ela aqui o campo era ignorado
// em silencio, por isso a capa "nao pegava" — corrigido em 22/10/2026).
const CAMPOS_DE_ARQUIVO = ["imagem", "foto", "capa"];
// "arquivo" e o documento anexado na aba Arquivos (05/11/2026): PDF, planilha, apresentacao...
const CAMPO_DE_DOCUMENTO = "arquivo";
const TAMANHO_MAXIMO_DO_DOCUMENTO = 25 * 1024 * 1024;
/**
 * O teto de um envio inteiro na memoria (revisao de seguranca de 11/11/2026): um documento
 * de 25 MB e algumas imagens cabem; antes, dez arquivos de 25 MB (250 MB) eram guardados
 * antes de qualquer checagem, e o Render Starter tem 512 MB.
 */
const TETO_DO_ENVIO_NA_MEMORIA = 40 * 1024 * 1024;
// Quanto pode estar na memoria ao mesmo tempo, somando os envios em andamento (revisao de
// 15/12/2026): 200 MB no total cabem na instancia de 512 MB; por conta, dois envios do
// tamanho maximo. Envio leve (formulario sem arquivo, que o painel tambem manda como
// multipart) nunca e recusado por isto.
const ORCAMENTO_NA_MEMORIA = 200 * 1024 * 1024;
const ORCAMENTO_NA_MEMORIA_POR_CONTA = 2 * TETO_DO_ENVIO_NA_MEMORIA;
const ENVIO_LEVE = 1024 * 1024;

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

const LIMITES_DO_CHAT = { imagem: 8 * 1024 * 1024, video: 40 * 1024 * 1024, arquivo: 20 * 1024 * 1024 };
const ANEXOS_POR_ENVIO = 5;
const MAIOR_LIMITE = Math.max(...Object.values(LIMITES_DO_CHAT));
function lerAnexosParaODisco(pastaMidia) {
  return async function lerAnexos(req, res, next) {
    const corpo = Object.create(null);
    const anexos = [];
    let recusa = null;
    let confirmado = false; // o token de CSRF ja chegou e bate?
    let abortado = false; // a conexao caiu antes de o envio terminar
    const pendentes = [];
    const esperado = req.sessao?.csrf ?? null;
    const confere = (token) => Boolean(esperado && token && String(token) === esperado);
    if (confere(req.headers["x-csrf-token"])) confirmado = true;

    let leitor;
    try {
      leitor = busboy({ headers: req.headers, defParamCharset: "utf8", limits: { fileSize: MAIOR_LIMITE, files: ANEXOS_POR_ENVIO, fields: 20, fieldSize: 64 * 1024, parts: 30 } });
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
        fluxo.on("error", () => {
          erro ??= "Falha ao receber o arquivo.";
          if (aberto) aberto.then(fechar, fechar);
          else fechar();
        });
      });
      pendentes.push(tarefa);
    });
    leitor.on("filesLimit", () => { recusa ??= `Envie no máximo ${ANEXOS_POR_ENVIO} arquivos por vez.`; });
    leitor.on("error", () => { if (!abortado && !res.headersSent) res.status(400).type("text/plain").send("Formulário ilegível."); });
    // Quem fecha a aba no meio do envio: sem isto o leitor nunca termina, o .parte fica no
    // disco e o arquivo aberto. O erro chega a cada fluxo, que fecha e apaga o seu pedaco.
    req.once("close", () => {
      if (req.complete || leitor.destroyed) return;
      abortado = true;
      leitor.destroy(new Error("envio interrompido"));
    });

    leitor.on("close", async () => {
      const prontos = await Promise.all(pendentes);
      if (abortado) recusa ??= "O envio foi interrompido.";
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
      if (abortado) return;
      // O arquivo so fica no disco se virar mensagem: a rota marca "consumido" em cada anexo
      // gravado. Conversa que nao existe ou nao e da conta, grupo encerrado, legenda longa
      // demais, CSRF recusado: o que sobrou e apagado quando a resposta sai.
      const guardados = recusa ? [] : anexos;
      req.limparAnexos = async () => {
        if (req.anexosEmGravacao) return;
        const sobras = guardados.filter((a) => !a.consumido && !a.apagado);
        for (const a of sobras) a.apagado = true;
        await Promise.all(sobras.map((a) => unlink(path.join(pastaMidia, a.arquivo)).catch(() => {})));
      };
      res.once("finish", req.limparAnexos);
      res.once("close", req.limparAnexos);
      req.body = corpo;
      req.anexos = guardados;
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

// Galerias de cartões e agenda aceitam vídeos sem manter o arquivo na memória.
// A mesma tabela de anexos conserva os caminhos; só imagens podem ser capa.
function lerMidiasParaODisco(pastaMidia, pasta) {
  return (req, res, next) => {
    const corpo = Object.create(null);
    const pendentes = [];
    let motivo = null;
    let confirmado = Boolean(req.sessao?.csrf && req.headers["x-csrf-token"] === req.sessao.csrf);
    let leitor;
    try {
      leitor = busboy({ headers: req.headers, defParamCharset: "utf8", limits: {
        fileSize: TAMANHO_MAXIMO_DO_VIDEO, files: IMAGENS_POR_ENVIO,
        fields: 20, fieldSize: 2000, parts: 32,
      } });
    } catch {
      return res.status(400).type("text/plain").send("Formulário ilegível.");
    }
    leitor.on("field", (nome, valor) => {
      corpo[nome] = valor;
      if (nome === "_csrf" && req.sessao?.csrf && valor === req.sessao.csrf) confirmado = true;
    });
    leitor.on("file", (campo, fluxo, info) => {
      if (campo !== "imagem" || !confirmado || !info.filename) return fluxo.resume();
      const agora = new Date();
      const diretorio = path.join(pastaMidia, pasta, String(agora.getUTCFullYear()), String(agora.getUTCMonth() + 1).padStart(2, "0"));
      const temporario = path.join(diretorio, `${randomUUID()}.parte`);
      const nome = nomeParaMostrar(info.filename);
      let tamanho = 0;
      let tipo = null;
      let cabeca = Buffer.alloc(0);
      let recusa = null;
      const conferir = () => {
        tipo = tipoDoAnexo(cabeca, nome);
        if (!["imagem", "video"].includes(tipo.tipo)) recusa = "formato";
      };
      const limitar = (pedaco) => {
        tamanho += pedaco.length;
        if (tamanho > (tipo.tipo === "video" ? TAMANHO_MAXIMO_DO_VIDEO : TAMANHO_MAXIMO_DA_ARTE)) recusa = "grande";
        return recusa ? null : pedaco;
      };
      const filtro = new Transform({
        transform(pedaco, _codificacao, continuar) {
          if (recusa) return continuar();
          if (!tipo) {
            cabeca = Buffer.concat([cabeca, pedaco]);
            if (cabeca.length < 16) return continuar();
            conferir();
            pedaco = cabeca;
            cabeca = Buffer.alloc(0);
          }
          continuar(null, limitar(pedaco));
        },
        flush(continuar) {
          if (!tipo) {
            conferir();
            if (!recusa && cabeca.length) this.push(limitar(cabeca));
          }
          continuar();
        },
      });
      fluxo.on("limit", () => { recusa = "grande"; });
      pendentes.push((async () => {
        try {
          await mkdir(diretorio, { recursive: true });
          await pipeline(fluxo, filtro, createWriteStream(temporario, { flags: "wx" }));
          if (recusa || !tipo || !tamanho) return { temporario, motivo: recusa || "formato" };
          const definitivo = temporario.replace(/\.parte$/, `.${tipo.ext}`);
          await rename(temporario, definitivo);
          return { temporario: definitivo, anexo: {
            arquivo: path.relative(pastaMidia, definitivo).split(path.sep).join("/"),
            nome, tipo: tipo.tipo, tamanho,
          } };
        } catch {
          return { temporario, motivo: "falha" };
        }
      })());
    });
    leitor.on("filesLimit", () => { motivo = "muitas"; });
    leitor.on("fieldsLimit", () => { motivo = "formato"; });
    leitor.on("partsLimit", () => { motivo = "muitas"; });
    leitor.on("error", () => { motivo = "formato"; });
    req.once("aborted", () => leitor.destroy());
    leitor.on("close", async () => {
      const prontos = await Promise.all(pendentes);
      motivo ??= prontos.find((p) => p.motivo)?.motivo ?? null;
      req.body = corpo;
      req.anexos = motivo || req.aborted ? [] : prontos.map((p) => p.anexo);
      req.motivoDaRecusa = motivo;
      // A rota só assume os arquivos depois da transação. CSRF, permissão,
      // registro removido e outros erros também recolhem os uploads provisórios.
      const limpar = async () => {
        if (!req.midiasConsumidas && !req.midiasEmGravacao) await Promise.all(prontos.map((p) => unlink(p.temporario).catch(() => {})));
      };
      if (motivo || req.aborted || res.destroyed) await limpar();
      if (req.aborted || res.destroyed) return;
      res.once("finish", limpar);
      res.once("close", limpar);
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
      defParamCharset: "utf8", // o nome do arquivo vem em UTF-8 ("relatório.pdf")
      limits: { fileSize: TAMANHO_MAXIMO_DO_DOCUMENTO, files: IMAGENS_POR_ENVIO, fields: 60, fieldSize: 256 * 1024, parts: 80 },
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

  const documentos = [];
  let documentoRecusado = null;
  let emMemoria = 0;
  let viuDocumento = false;
  leitor.on("file", (nome, fluxo, info) => {
    const ehDocumento = nome === CAMPO_DE_DOCUMENTO;
    if (!CAMPOS_DE_ARQUIVO.includes(nome) && !ehDocumento) return fluxo.resume(); // so imagem (e o documento) e aceita
    // Um documento por envio: o segundo nem e lido.
    if (ehDocumento && viuDocumento) return fluxo.resume();
    if (ehDocumento) viuDocumento = true;
    const pedacos = [];
    let grande = false;
    let tamanho = 0;
    // Passou do teto, joga fora na hora: o resto do arquivo e lido e descartado, sem
    // ficar na memoria esperando a recusa.
    const descartar = (mensagem) => {
      grande = true;
      emMemoria -= pedacos.reduce((soma, p) => soma + p.length, 0);
      pedacos.length = 0;
      if (ehDocumento) documentoRecusado ??= mensagem;
      else { recusado ??= mensagem; motivo ??= "grande"; }
    };
    fluxo.on("data", (p) => {
      tamanho += p.length;
      if (grande) return;
      if (!ehDocumento && tamanho > TAMANHO_MAXIMO_DA_ARTE) return descartar(`A imagem passa de ${TAMANHO_MAXIMO_DA_ARTE / 1024 / 1024} MB.`);
      if (emMemoria + p.length > TETO_DO_ENVIO_NA_MEMORIA) return descartar(`O envio passa de ${TETO_DO_ENVIO_NA_MEMORIA / 1024 / 1024} MB. Mande menos arquivos de uma vez.`);
      pedacos.push(p);
      emMemoria += p.length;
    });
    fluxo.on("limit", () => {
      grande = true;
      if (ehDocumento) documentoRecusado ??= `O arquivo passa de ${TAMANHO_MAXIMO_DO_DOCUMENTO / 1024 / 1024} MB.`;
      else { recusado ??= `A imagem passa de ${TAMANHO_MAXIMO_DA_ARTE / 1024 / 1024} MB.`; motivo ??= "grande"; }
    });
    fluxo.on("end", () => {
      if (ehDocumento && tamanho > TAMANHO_MAXIMO_DO_DOCUMENTO) { grande = true; documentoRecusado ??= `O arquivo passa de ${TAMANHO_MAXIMO_DO_DOCUMENTO / 1024 / 1024} MB.`; }
      // A imagem tem o proprio teto (o busboy so conhece o maior, o do documento).
      if (!ehDocumento && tamanho > TAMANHO_MAXIMO_DA_ARTE) { grande = true; recusado ??= `A imagem passa de ${TAMANHO_MAXIMO_DA_ARTE / 1024 / 1024} MB.`; motivo ??= "grande"; }
      const buffer = Buffer.concat(pedacos);
      // Navegador manda parte vazia quando nenhum arquivo foi escolhido.
      if (buffer.length > 0 && !grande) (ehDocumento ? documentos : arquivos).push({ nome: info.filename, buffer });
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
    req.documento = documentoRecusado ? null : (documentos[0] ?? null);
    req.documentoRecusado = documentoRecusado;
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
  try { leitor = busboy({ headers: req.headers, defParamCharset: "utf8", limits: { fileSize: LIMITE_JSON_TRELLO, files: 1, fields: 5, fieldSize: 2000, parts: 7 } }); }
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
  // Long whiteboard strokes and editable archives; only authenticated internal meeting actions.
  const meetingBody = express.urlencoded({ extended: false, limit: "2mb", parameterLimit: 10 });
  // Imagens de alta fidelidade: JSON evita a expansão adicional do URLSearchParams.
  const presenterBody = express.json({ limit: "6mb", inflate: false });
  let presenterReads = 0;
  let naMemoria = 0;
  const naMemoriaPorConta = new Map();
  return (req, res, next) => {
    // Busboy pode concluir fora do contexto assíncrono da sessão. Preserva o
    // autor para notificações e histórico também nos formulários com arquivo.
    const continuar = AsyncResource.bind(next);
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
      // O corpo com arquivo vai para a memoria (ate 40 MB por envio). Ler isso para
      // quem nem entrou deixaria qualquer um encher a memoria do servidor: o
      // token de CSRF so e conferido depois, porque vem dentro do corpo.
      if (!req.usuario) {
        res.set("Connection", "close");
        return res.status(403).renderizar("paginas/403.html", {
          titulo: "Envio não confirmado",
          mensagem: "Sua sessão expirou. Entre de novo e repita o envio.",
        });
      }
      // Os anexos do chat vao em fluxo para o disco (foto, video, arquivo), nao para a memoria.
      if (anexosDoChat && /^\/chat\/\d+\/anexar\/$/.test(req.path)) return anexosDoChat(req, res, continuar);
      if (pastaMidia && /^\/demandas\/cartoes\/\d+\/imagens\/$/.test(req.path)) return lerMidiasParaODisco(pastaMidia, "quadros")(req, res, continuar);
      if (pastaMidia && /^\/agenda\/\d+\/imagens\/$/.test(req.path)) return lerMidiasParaODisco(pastaMidia, "agenda")(req, res, continuar);
      if (req.path === "/demandas/importar/trello/") return lerImportacaoTrello(req, res, continuar);
      // Daqui para baixo o envio fica inteiro na memoria ate a resposta sair, em qualquer
      // rota: sem teto, uma conta com varios envios de 40 MB ao mesmo tempo esgota a
      // memoria da instancia. Cada envio pesa o tamanho que declara (sem declarar, o
      // maximo); o pesado que nao cabe no orcamento e recusado sem ler o corpo.
      const conta = req.usuario.id;
      const daConta = naMemoriaPorConta.get(conta) ?? 0;
      const declarado = Number(req.headers["content-length"]);
      const peso = Number.isFinite(declarado) && declarado >= 0 ? Math.min(declarado, TETO_DO_ENVIO_NA_MEMORIA) : TETO_DO_ENVIO_NA_MEMORIA;
      if (peso > ENVIO_LEVE && (naMemoria + peso > ORCAMENTO_NA_MEMORIA || daConta + peso > ORCAMENTO_NA_MEMORIA_POR_CONTA)) {
        res.set("Connection", "close");
        res.set("Retry-After", "5");
        return res.status(429).renderizar("paginas/403.html", {
          titulo: "Muitos envios ao mesmo tempo",
          mensagem: "Aguarde o envio anterior terminar e tente de novo.",
        });
      }
      naMemoria += peso;
      naMemoriaPorConta.set(conta, daConta + peso);
      let solto = false;
      const soltar = () => {
        if (solto) return;
        solto = true;
        naMemoria -= peso;
        const resta = (naMemoriaPorConta.get(conta) ?? peso) - peso;
        if (resta > 0) naMemoriaPorConta.set(conta, resta);
        else naMemoriaPorConta.delete(conta);
      };
      res.once("finish", soltar);
      res.once("close", soltar);
      return lerMultipart(req, res, continuar);
    }
    const meetingAction = req.method === "POST" && /^\/chat\/reunioes\/[0-9a-f-]{36}\/acao\/$/.test(req.path) && Boolean(req.usuario && req.sessao?.csrf && req.headers["x-csrf-token"] === req.sessao.csrf);
    if (meetingAction && req.is("application/json")) {
      if (presenterReads >= 4) return res.status(429).json({erro:"Servidor ocupado. Tente publicar a página novamente."});
      presenterReads++;
      let released=false;
      const release=()=>{if(!released){released=true;presenterReads--;}};
      res.once("finish",release);res.once("close",release);
      return presenterBody(req,res,erro=>{
        if(erro)return res.status(erro.status===413?413:400).json({erro:"Página inválida ou acima do limite de transmissão."});
        const d=req.body;
        if(!d||!["apresentar_pagina","presenter_entregar_pagina"].includes(d.acao)||typeof d.dados!=="string"||typeof d.instancia!=="string")return res.status(400).json({erro:"Ação de apresentação inválida."});
        continuar();
      });
    }
    (meetingAction ? meetingBody : urlencoded)(req, res, (erro) => {
      req.body ??= Object.create(null);
      continuar(erro);
    });
  };
}
