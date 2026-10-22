import { randomUUID } from "node:crypto";
import { mkdir, rename, statfs, unlink } from "node:fs/promises";
import path from "node:path";
import { tipoDoAnexo } from "../arquivos.js";
import { baixarArquivo } from "./http.js";

export const LIMITE_ARQUIVO_TRELLO = 250 * 1024 * 1024;
const RESERVA_DISCO = 64 * 1024 * 1024;
export const idTrello = (v) => typeof v === "string" && /^[a-f\d]{24}$/i.test(v);

export function destinoDoTrello(u) {
  return u.protocol === "https:" && !u.username && !u.password && (!u.port || u.port === "443") && (
    ["api.trello.com", "trello.com", "attachments.trello.com", "trello-attachments.s3.amazonaws.com"].includes(u.hostname) ||
    /^trello-attachments\.s3[.-][a-z]{2}-[a-z]+-\d\.amazonaws\.com$/.test(u.hostname)
  );
}

export async function copiarAnexoTrello(anexo, { pastaMidia, key, token }) {
  if (!idTrello(anexo.origem_cartao) || !idTrello(anexo.origem_anexo)) throw new Error("O JSON não identifica este arquivo do Trello.");
  if (!/^[a-zA-Z0-9_-]{16,256}$/.test(key || "") || !/^[a-zA-Z0-9_-]{16,256}$/.test(token || "")) {
    const e = new Error("Informe uma chave de API e um token de leitura válidos do Trello."); e.status = 401; throw e;
  }
  const pasta = `trello/${new Date().toISOString().slice(0, 7).replace("-", "/")}`;
  const diretorio = path.join(pastaMidia, pasta);
  await mkdir(diretorio, { recursive: true });
  const disco = await statfs(diretorio);
  const limite = Math.min(LIMITE_ARQUIVO_TRELLO, disco.bavail * disco.bsize - RESERVA_DISCO);
  if (limite <= 0) throw new Error("Não há espaço disponível para guardar o arquivo.");
  const temporario = path.join(diretorio, `${randomUUID()}.parte`);
  try {
    const nome = anexo.nome_download || anexo.nome;
    const url = `https://api.trello.com/1/cards/${anexo.origem_cartao}/attachments/${anexo.origem_anexo}/download/${encodeURIComponent(nome)}`;
    const { cabeca, tamanho, mime } = await baixarArquivo(url, {
      destino: temporario, limite, aceitarDestino: destinoDoTrello,
      cabecalhos: { Authorization: `OAuth oauth_consumer_key="${key}", oauth_token="${token}"` },
    });
    if (/^\s*<(?:!doctype|html|script|svg|\?xml)\b/i.test(cabeca.toString("utf8"))) throw new Error("O Trello não devolveu um arquivo de mídia válido.");
    const tipo = tipoDoAnexo(cabeca, nome);
    if (tipo.erro || (mime.startsWith("image/") && tipo.tipo !== "imagem") || (mime.startsWith("video/") && tipo.tipo !== "video")) throw new Error("Formato não suportado. O link original foi preservado.");
    const arquivo = `${pasta}/${randomUUID()}.${tipo.ext}`;
    await rename(temporario, path.join(pastaMidia, arquivo));
    return { arquivo, tipo: tipo.tipo, tamanho };
  } finally { await unlink(temporario).catch(() => {}); }
}
