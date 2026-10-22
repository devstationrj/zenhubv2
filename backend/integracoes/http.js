// A unica porta de saida para a internet.
//
// Duas regras moram aqui porque valem para todas as APIs:
//
//  1. Tempo limite. Uma plataforma que nao responde nao pode segurar a tela
//     de Canais para sempre.
//  2. A mensagem de erro NUNCA leva a URL. Meta e YouTube recebem a chave na
//     propria URL (?access_token=..., ?key=...), e a mensagem de erro vai parar
//     no JSON que a tela recebe e no log da rotina diaria.

import { createWriteStream } from "node:fs";
import { unlink } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const LIMITE_MS = 30_000;
const LIMITE_DO_DETALHE = 300;

function detalheDoErro(corpo) {
  if (!corpo || typeof corpo !== "object") return "";
  const erro = corpo.error;
  let texto = "";
  if (typeof erro === "string") {
    // OAuth do Google: { error: "invalid_grant", error_description: "..." }
    texto = [erro, corpo.error_description].filter(Boolean).join(": ");
  } else if (erro && typeof erro === "object") {
    // Meta, YouTube e Google Ads: { error: { message: "..." } }
    texto = erro.message || erro.status || "";
  }
  return String(texto).slice(0, LIMITE_DO_DETALHE);
}

/**
 * Chama uma API que responde JSON.
 * Devolve o corpo ja convertido; levanta Error com mensagem sem segredo.
 */
export async function pedirJson(url, { metodo = "GET", cabecalhos = {}, json, formulario } = {}) {
  const pedido = {
    method: metodo,
    headers: { ...cabecalhos },
    signal: AbortSignal.timeout(LIMITE_MS),
  };
  if (json !== undefined) {
    pedido.body = JSON.stringify(json);
    pedido.headers["Content-Type"] = "application/json";
  } else if (formulario) {
    // URLSearchParams faz o fetch usar application/x-www-form-urlencoded.
    pedido.body = new URLSearchParams(formulario);
  }

  let resposta;
  try {
    resposta = await fetch(url, pedido);
  } catch (erro) {
    throw new Error(
      erro?.name === "TimeoutError"
        ? "a API não respondeu a tempo"
        : "falha de rede ao chamar a API",
    );
  }

  const texto = await resposta.text();
  let corpo = null;
  try {
    corpo = JSON.parse(texto);
  } catch {
    // corpo nao e JSON — tratado abaixo, conforme o status
  }

  if (!resposta.ok) {
    const detalhe = detalheDoErro(corpo);
    throw new Error(detalhe ? `HTTP ${resposta.status}: ${detalhe}` : `HTTP ${resposta.status}`);
  }
  if (corpo === null) {
    throw new Error("a resposta da API não é JSON");
  }
  return corpo;
}

/** Download limitado, sem carregar o arquivo inteiro na RAM ou seguir redirects livres. */
export async function baixarArquivo(url, { destino, limite, cabecalhos = {}, aceitarDestino, tempoMs = 25_000 }) {
  const signal = AbortSignal.timeout(tempoMs);
  let resposta, atual = new URL(url), cabeca = Buffer.alloc(0), tamanho = 0;
  try {
    for (let i = 0; i <= 4; i++) {
      if (!aceitarDestino(atual)) throw new Error("O destino do arquivo não é permitido.");
      resposta = await fetch(atual.href, { redirect: "manual", signal, headers: atual.origin === new URL(url).origin ? cabecalhos : {} });
      if (![301, 302, 303, 307, 308].includes(resposta.status)) break;
      await resposta.body?.cancel();
      if (i === 4 || !resposta.headers.get("location")) throw new Error("Redirecionamento de arquivo inválido.");
      atual = new URL(resposta.headers.get("location"), atual);
    }
    if (!resposta.ok) {
      await resposta.body?.cancel();
      const e = new Error(`HTTP ${resposta.status}`); e.status = resposta.status; throw e;
    }
    if (!resposta.body) throw new Error("O arquivo está vazio.");
    const mime = (resposta.headers.get("content-type") || "").split(";")[0].toLowerCase().trim();
    if (["text/html", "application/xhtml+xml", "application/json", "image/svg+xml"].includes(mime)) {
      await resposta.body.cancel(); throw new Error("O Trello devolveu uma página em vez do arquivo.");
    }
    if (Number(resposta.headers.get("content-length")) > limite) {
      await resposta.body.cancel(); throw new Error("O arquivo excede o tamanho permitido ou o espaço disponível.");
    }
    const conferir = new Transform({ transform(p, _enc, cb) {
      tamanho += p.length;
      if (tamanho > limite) return cb(new Error("O arquivo excede o tamanho permitido ou o espaço disponível."));
      if (cabeca.length < 512) cabeca = Buffer.concat([cabeca, p.subarray(0, 512 - cabeca.length)]);
      cb(null, p);
    } });
    await pipeline(Readable.fromWeb(resposta.body), conferir, createWriteStream(destino, { flags: "wx" }), { signal });
    if (!tamanho) throw new Error("O arquivo está vazio.");
    return { tamanho, cabeca, mime };
  } catch (e) {
    await unlink(destino).catch(() => {});
    // Nunca expor URLs assinadas, cabeçalhos ou mensagens de rede com credenciais.
    if (e.status) throw e;
    if (/^O arquivo|^O destino|^O Trello|^Redirecionamento/.test(e.message)) throw e;
    throw new Error(signal.aborted ? "O download demorou demais. Tente novamente." : "Falha ao baixar ou guardar o arquivo. Tente novamente.");
  }
}
