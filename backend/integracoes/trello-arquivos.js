// Cópia dos anexos do Trello para a pasta de mídias do Zen Plus.
//
// Quem chama é `dominio/midias-trello.js`, um arquivo por vez. O endereço de download
// é montado aqui a partir dos IDs do JSON exportado — nunca a partir de uma URL do JSON —,
// e só se aceita resposta vinda dos hosts do Trello ou do S3 dele. As credenciais seguem
// apenas no host inicial (regra de `baixarArquivo`, em `http.js`).

import { randomUUID } from "node:crypto";
import { mkdir, rename, statfs, unlink } from "node:fs/promises";
import path from "node:path";
import { tipoDoAnexo } from "../arquivos.js";
import { baixarArquivo } from "./http.js";

// ---------------------------------------------------------------------------
// Limites e formatos
// ---------------------------------------------------------------------------

const LIMITE_ARQUIVO_TRELLO = 250 * 1024 * 1024; // 250 MB por arquivo
const RESERVA_DISCO = 64 * 1024 * 1024;          // nunca encher o disco além deste piso

const API_TRELLO = "https://api.trello.com/1";

const HOSTS_DO_TRELLO = [
  "api.trello.com",
  "trello.com",
  "attachments.trello.com",
  "trello-attachments.s3.amazonaws.com",
];
const S3_REGIONAL_DO_TRELLO = /^trello-attachments\.s3[.-][a-z]{2}-[a-z]+-\d\.amazonaws\.com$/;

const ID_TRELLO = /^[a-f\d]{24}$/i;                 // ObjectId do Trello: 24 hexadecimais
const CREDENCIAL_TRELLO = /^[a-zA-Z0-9_-]{16,256}$/; // chave de API e token de leitura
const PARECE_PAGINA = /^\s*<(?:!doctype|html|script|svg|\?xml)\b/i;

// ---------------------------------------------------------------------------
// Validações
// ---------------------------------------------------------------------------

/** É um ID de cartão, anexo ou quadro no formato do Trello? */
export const idTrello = (v) => typeof v === "string" && ID_TRELLO.test(v);

/** Chave de API e token de leitura informados pelo dono têm o formato esperado? */
function credenciaisValidas(key, token) {
  return CREDENCIAL_TRELLO.test(key || "") && CREDENCIAL_TRELLO.test(token || "");
}

/**
 * Só se baixa de HTTPS, sem usuário/senha na URL, na porta padrão e num host do
 * Trello ou do S3 dele. `baixarArquivo` confere isto a cada redirecionamento.
 */
export function destinoDoTrello(u) {
  if (u.protocol !== "https:" || u.username || u.password) return false;
  if (u.port && u.port !== "443") return false;
  return HOSTS_DO_TRELLO.includes(u.hostname) || S3_REGIONAL_DO_TRELLO.test(u.hostname);
}

// ---------------------------------------------------------------------------
// Apoio
// ---------------------------------------------------------------------------

function erro(mensagem, status) {
  const e = new Error(mensagem);
  if (status) e.status = status;
  return e;
}

/** `trello/AAAA/MM`, relativo à pasta de mídias. */
function pastaDoMes(agora = new Date()) {
  const [ano, mes] = agora.toISOString().slice(0, 7).split("-");
  return `trello/${ano}/${mes}`;
}

/** Endereço canônico de download na API, montado só com IDs já validados. */
function urlDoAnexo(anexo, nome) {
  return `${API_TRELLO}/cards/${anexo.origem_cartao}/attachments/${anexo.origem_anexo}/download/${encodeURIComponent(nome)}`;
}

/** Quanto pode ocupar este arquivo: o limite fixo ou o que sobra no disco, o menor. */
async function limiteDisponivel(diretorio) {
  const disco = await statfs(diretorio);
  return Math.min(LIMITE_ARQUIVO_TRELLO, disco.bavail * disco.bsize - RESERVA_DISCO);
}

/** O tipo lido dos primeiros bytes precisa bater com o que o servidor declarou. */
function tipoCoerente(tipo, mime) {
  if (tipo.erro) return false;
  if (mime.startsWith("image/") && tipo.tipo !== "imagem") return false;
  if (mime.startsWith("video/") && tipo.tipo !== "video") return false;
  return true;
}

// ---------------------------------------------------------------------------
// Cópia
// ---------------------------------------------------------------------------

/**
 * Baixa um anexo do Trello em fluxo para `pastaMidia`.
 *
 * `anexo` vem de `core_cartaolink` (`origem_cartao`, `origem_anexo`, `nome`, `nome_download`).
 * Devolve `{ arquivo, tipo, tamanho }`, com `arquivo` relativo à pasta de mídias.
 * Em qualquer falha o arquivo parcial é apagado e o erro sobe sem URL nem credencial.
 * Um erro com `status` 401/403/429 faz a fila do navegador parar.
 */
export async function copiarAnexoTrello(anexo, { pastaMidia, key, token }) {
  if (!idTrello(anexo.origem_cartao) || !idTrello(anexo.origem_anexo)) {
    throw erro("O JSON não identifica este arquivo do Trello.");
  }
  if (!credenciaisValidas(key, token)) {
    throw erro("Informe uma chave de API e um token de leitura válidos do Trello.", 401);
  }

  const pasta = pastaDoMes();
  const diretorio = path.join(pastaMidia, pasta);
  await mkdir(diretorio, { recursive: true });

  const limite = await limiteDisponivel(diretorio);
  if (limite <= 0) throw erro("Não há espaço disponível para guardar o arquivo.");

  const nome = anexo.nome_download || anexo.nome || "arquivo";
  const temporario = path.join(diretorio, `${randomUUID()}.parte`);
  try {
    const { cabeca, tamanho, mime } = await baixarArquivo(urlDoAnexo(anexo, nome), {
      destino: temporario,
      limite,
      aceitarDestino: destinoDoTrello,
      cabecalhos: { Authorization: `OAuth oauth_consumer_key="${key}", oauth_token="${token}"` },
    });

    if (PARECE_PAGINA.test(cabeca.toString("utf8"))) {
      throw erro("O Trello não devolveu um arquivo de mídia válido.");
    }
    const tipo = tipoDoAnexo(cabeca, nome);
    if (!tipoCoerente(tipo, mime)) {
      throw erro("Formato não suportado. O link original foi preservado.");
    }

    const arquivo = `${pasta}/${randomUUID()}.${tipo.ext}`;
    await rename(temporario, path.join(pastaMidia, arquivo));
    return { arquivo, tipo: tipo.tipo, tamanho };
  } finally {
    // Depois do `rename` o temporário já não existe; só sobra algo quando houve falha.
    await unlink(temporario).catch(() => {});
  }
}
