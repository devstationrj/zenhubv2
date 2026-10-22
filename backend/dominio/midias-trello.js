import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { copiarAnexoTrello, idTrello } from "../integracoes/trello-arquivos.js";
import { agoraParaBanco } from "./tempo.js";
import { criarGravacoesDosQuadros } from "./quadros.js";

const limpo = (s, max = 200) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max);
const nomeArquivo = (s) => limpo(s, 500).split(/[/\\]/).pop() || "anexo";

/** Só uploads identificados no Trello são baixados. Drive e outros links continuam referências. */
export function dadosDoAnexoTrello(cartao, anexo) {
  let u;
  try { u = new URL(anexo.url); } catch { /* permanece como link */ }
  const caminho = u && ["trello.com", "api.trello.com"].includes(u.hostname) && /^\/1\/cards\/([a-f\d]{24})\/attachments\/([a-f\d]{24})\/download\//i.exec(u.pathname);
  const cartaoId = cartao.id;
  const anexoId = anexo.id || (caminho && caminho[2]);
  const upload = anexo.isUpload !== false && (anexo.isUpload === true || (caminho && caminho[1] === cartaoId));
  let arquivo = anexo.fileName;
  if (!arquivo && caminho) { try { arquivo = decodeURIComponent(u.pathname.split("/").pop()); } catch { /* usa nome */ } }
  return {
    origem_cartao: limpo(cartaoId, 100), origem_anexo: limpo(anexoId, 100),
    nome_download: nomeArquivo(arquivo || anexo.name),
    capa: Number((cartao.cover?.idAttachment || cartao.idAttachmentCover) === anexoId && Boolean(anexoId)),
    estado: upload && idTrello(cartaoId) && idTrello(anexoId) ? "pendente" : "link",
  };
}

/** Recupera a identificação das importações antigas pelo original e URL do cartão, sem recriá-los. */
export async function prepararMidiasAntigas(banco, quadroId, usuarioId) {
  const links = await banco.consultar(`SELECT a.*, c.origem_url FROM core_cartaolink a JOIN core_cartao c ON c.id = a.cartao_id
    JOIN core_lista l ON l.id = c.lista_id WHERE l.quadro_id = ? AND a.origem_cartao = '' AND c.origem_url <> ''`, [quadroId]);
  if (!links.length) return;
  const original = await banco.um("SELECT conteudo FROM core_importacaotrello WHERE quadro_id = ? AND usuario_id = ?", [quadroId, usuarioId]);
  if (!original) return;
  let b; try { b = JSON.parse(original.conteudo.replace(/^\uFEFF/, "")); } catch { return; }
  await banco.transacao(async (tx) => {
    for (const l of links) {
      const candidatos = (b.cards || []).filter((c) => l.origem_url && [c.url, c.shortUrl].includes(l.origem_url));
      if (candidatos.length !== 1) continue;
      const c = candidatos[0], anexos = (c.attachments || []).filter((a) => a.url === l.url);
      if (anexos.length !== 1) continue;
      const d = dadosDoAnexoTrello(c, anexos[0]);
      await tx.executar("UPDATE core_cartaolink SET origem_cartao = ?, origem_anexo = ?, nome_download = ?, capa = ?, estado = ? WHERE id = ? AND origem_cartao = ''", [d.origem_cartao, d.origem_anexo, d.nome_download, d.capa, d.estado, l.id]);
    }
  });
}

export async function midiasDoQuadro(banco, quadroId) {
  return banco.consultar(`SELECT a.id, a.nome, a.estado, a.erro, a.tipo, a.tamanho, a.capa, a.cartao_id, c.titulo,
    a.tentativa_em FROM core_cartaolink a JOIN core_cartao c ON c.id = a.cartao_id
    JOIN core_lista l ON l.id = c.lista_id WHERE l.quadro_id = ? ORDER BY a.id`, [quadroId]);
}

/** Imagens usam a galeria existente; vídeos/documentos têm sua própria remoção. */
export async function removerMidiaTrello(banco, cartaoId, anexoId) {
  return banco.transacao(async (tx) => {
    const a = await tx.um("SELECT arquivo FROM core_cartaolink WHERE id = ? AND cartao_id = ? AND estado = 'pronto' AND tipo <> 'imagem'", [anexoId, cartaoId]);
    if (!a) return null;
    await tx.executar("UPDATE core_cartaolink SET estado = 'removido', arquivo = '' WHERE id = ?", [anexoId]);
    return a.arquivo;
  });
}

/** Uma transferência por pedido: evita timeout do proxy e permite pausar/retomar sem duplicação. */
export async function importarUmaMidia(banco, hub, usuarioId, quadroId, anexoId, opcoes) {
  const tentativa = randomUUID(), instante = new Date().toISOString();
  const anexo = await banco.transacao(async (tx) => {
    const a = await tx.um(`SELECT a.* FROM core_cartaolink a JOIN core_cartao c ON c.id = a.cartao_id JOIN core_lista l ON l.id = c.lista_id
      JOIN core_quadro q ON q.id = l.quadro_id JOIN core_importacaotrello i ON i.quadro_id = q.id
      WHERE a.id = ? AND q.id = ? AND q.dono_id = ? AND i.usuario_id = ?`, [anexoId, quadroId, usuarioId, usuarioId]);
    if (!a) return null;
    if (["pronto", "link", "removido"].includes(a.estado)) return { ...a, ignorar: true };
    const reserva = await tx.executar(`UPDATE core_cartaolink SET estado = 'baixando', tentativa = ?, tentativa_em = ?, erro = ''
      WHERE id = ? AND (estado IN ('pendente', 'erro') OR (estado = 'baixando' AND tentativa_em < ?))`,
    [tentativa, instante, a.id, new Date(Date.now() - 60_000).toISOString()]);
    return reserva.alterados ? a : { ...a, ocupado: true };
  });
  if (!anexo) return { inexistente: true };
  if (anexo.ignorar) return { ok: true, estado: anexo.estado };
  if (anexo.ocupado) return { ocupado: true };
  let arquivo = null;
  try {
    arquivo = await copiarAnexoTrello(anexo, opcoes);
    const salvo = await banco.transacao(async (tx) => {
      // O cartão pode ter sido apagado ou o quadro transferido durante o download.
      const atual = await tx.um(`SELECT a.id FROM core_cartaolink a JOIN core_cartao c ON c.id = a.cartao_id JOIN core_lista l ON l.id = c.lista_id
        JOIN core_quadro q ON q.id = l.quadro_id WHERE a.id = ? AND a.tentativa = ? AND q.id = ? AND q.dono_id = ?`, [anexo.id, tentativa, quadroId, usuarioId]);
      if (!atual) return false;
      if (arquivo.tipo === "imagem") {
        await tx.inserir("core_anexocartao", { cartao_id: anexo.cartao_id, arquivo: arquivo.arquivo, nome: nomeArquivo(anexo.nome).slice(0, 160), usuario_id: usuarioId, criado_em: agoraParaBanco() });
        if (anexo.capa) await tx.executar("UPDATE core_cartao SET imagem = ? WHERE id = ? AND imagem = ''", [arquivo.arquivo, anexo.cartao_id]);
      }
      await tx.executar("UPDATE core_cartaolink SET arquivo = ?, tipo = ?, tamanho = ?, estado = 'pronto', erro = '', tentativa = '' WHERE id = ? AND tentativa = ?", [arquivo.arquivo, arquivo.tipo, arquivo.tamanho, anexo.id, tentativa]);
      return true;
    });
    if (!salvo) {
      await unlink(path.join(opcoes.pastaMidia, arquivo.arquivo)).catch(() => {});
      return { inexistente: true };
    }
  } catch (e) {
    if (arquivo) await unlink(path.join(opcoes.pastaMidia, arquivo.arquivo)).catch(() => {});
    const erro = [401, 403].includes(e.status) ? "O Trello recusou o acesso. Confira a chave, o token e a permissão no quadro."
      : e.status === 404 ? "Arquivo não encontrado no Trello. O link original foi preservado."
      : e.status === 429 ? "O Trello limitou os pedidos. Aguarde e tente novamente."
      : /^(O arquivo|O destino|O Trello|Redirecionamento|Formato|Não há espaço|Falha ao baixar)/.test(e.message) ? e.message
      : "Não foi possível guardar o arquivo. Tente novamente.";
    await banco.executar("UPDATE core_cartaolink SET estado = 'erro', erro = ?, tentativa = '' WHERE id = ? AND tentativa = ?", [erro, anexo.id, tentativa]);
    return { ok: false, erro, autorizacao: [401, 403].includes(e.status), limite: e.status === 429 };
  }
  await criarGravacoesDosQuadros({ banco, hub }).avisar(quadroId, { cartaoId: anexo.cartao_id });
  return { ok: true, estado: "pronto" };
}
