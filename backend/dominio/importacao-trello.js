import { randomUUID } from "node:crypto";
import { etiquetasParaBanco } from "./cartoes.js";
import * as repo from "./repositorio.js";
import { agoraParaBanco, instanteParaBanco } from "./tempo.js";
import { dadosDoAnexoTrello } from "./midias-trello.js";

export const LIMITE_JSON_TRELLO = 10 * 1024 * 1024;
const lista = (v) => Array.isArray(v) ? v : [];
const texto = (v, max = 200) => String(v ?? "").replace(/\0/g, "").slice(0, max);
const cor = (v) => ({ green: "verde", yellow: "amarelo", orange: "laranja", red: "rosa", purple: "roxo", blue: "azul", sky: "ciano", lime: "verde", pink: "rosa", black: "cinza" })[String(v ?? "").split("_")[0]] || "azul";
const ordenar = (a) => [...a].sort((x, y) => (Number(x.pos) || 0) - (Number(y.pos) || 0));
const dataValida = (s) => typeof s === "string" && Number.isFinite(Date.parse(s)) ? new Date(s) : null;
export function linkSeguro(v) {
  try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password ? u.href : ""; } catch { return ""; }
}

/** Uma exportacao completa por quadro; o original sempre fica preservado. */
export function analisarExportacao(conteudo) {
  if (Buffer.byteLength(conteudo, "utf8") > LIMITE_JSON_TRELLO) throw new Error("O JSON passa de 10 MB. Exporte um quadro por arquivo.");
  let b;
  try { b = JSON.parse(conteudo.replace(/^\uFEFF/, "")); } catch { throw new Error("O arquivo não é um JSON válido do Trello."); }
  if (!b || typeof b !== "object" || !/^[\w-]{1,100}$/.test(b.id ?? "") || typeof b.name !== "string" || !Array.isArray(b.lists) || !Array.isArray(b.cards)) throw new Error("Envie a exportação JSON completa de um quadro, com listas e cartões.");
  if (b.lists.length > 500 || b.cards.length > 5000) throw new Error("O quadro excede o limite de 500 listas ou 5.000 cartões por importação.");
  const objeto = (v) => v && typeof v === "object" && !Array.isArray(v);
  for (const chave of ["members", "customFields", "labels", "checklists", "actions"]) {
    if (b[chave] !== undefined && (!Array.isArray(b[chave]) || b[chave].some((v) => !objeto(v)))) throw new Error(`O JSON tem dados inválidos em ${chave}. Exporte o quadro novamente.`);
  }
  const listasIds = new Set();
  for (const l of b.lists) {
    if (!l || typeof l.id !== "string" || !l.id || listasIds.has(l.id)) throw new Error("O JSON tem listas sem identificação ou repetidas.");
    listasIds.add(l.id);
  }
  const cartoesIds = new Set();
  for (const c of b.cards) {
    if (!c || typeof c.id !== "string" || !c.id || cartoesIds.has(c.id) || !listasIds.has(c.idList)) throw new Error("O JSON está incompleto: há cartões repetidos ou sem a lista correspondente.");
    for (const chave of ["labels", "attachments", "customFieldItems"]) if (c[chave] !== undefined && (!Array.isArray(c[chave]) || c[chave].some((v) => !objeto(v)))) throw new Error(`O JSON tem dados inválidos em ${chave} de um cartão.`);
    cartoesIds.add(c.id);
  }
  for (const c of lista(b.checklists)) if (!Array.isArray(c.checkItems) || c.checkItems.some((v) => !objeto(v))) throw new Error("O JSON tem itens de checklist inválidos.");
  const itens = lista(b.checklists).reduce((n, c) => n + lista(c.checkItems).length, 0);
  if (itens > 25000 || lista(b.actions).length > 50000) throw new Error("O quadro excede o limite de itens ou atividades desta importação.");
  return {
    quadro: b,
    resumo: { nome: texto(b.name, 80), listas: b.lists.length, cartoes: b.cards.length, arquivados: b.cards.filter((c) => c.closed).length, checklists: lista(b.checklists).length, itens, comentarios: lista(b.actions).filter((a) => a.type === "commentCard").length, anexos: b.cards.reduce((n, c) => n + lista(c.attachments).length, 0), membros: lista(b.members).length },
  };
}

export async function prepararImportacao(banco, usuarioId, conteudo) {
  const analise = analisarExportacao(conteudo);
  const agora = agoraParaBanco();
  await banco.executar("DELETE FROM core_previatrello WHERE expira_em < ? OR usuario_id = ?", [agora, usuarioId]);
  const token = randomUUID();
  await banco.inserir("core_previatrello", { id: token, usuario_id: usuarioId, conteudo, expira_em: instanteParaBanco(new Date(Date.now() + 30 * 60 * 1000)) }, { retorno: null });
  const existente = await banco.um("SELECT quadro_id FROM core_importacaotrello WHERE usuario_id = ? AND origem_id = ?", [usuarioId, analise.quadro.id]);
  return { ...analise.resumo, token, existente: existente?.quadro_id ?? null };
}

export async function confirmarImportacao(banco, hub, usuarioId, token) {
  const resultado = await banco.transacao(async (tx) => {
    const pendente = await tx.um("SELECT * FROM core_previatrello WHERE id = ? AND usuario_id = ? AND expira_em >= ?", [String(token), usuarioId, agoraParaBanco()]);
    if (!pendente) throw new Error("A prévia expirou ou pertence a outra conta. Envie o JSON novamente.");
    const { quadro: b } = analisarExportacao(pendente.conteudo);
    const existente = await tx.um("SELECT quadro_id FROM core_importacaotrello WHERE usuario_id = ? AND origem_id = ?", [usuarioId, b.id]);
    if (existente) {
      await tx.executar("DELETE FROM core_previatrello WHERE id = ?", [token]);
      return { quadroId: existente.quadro_id, jaImportado: true };
    }
    const quadroId = await repo.inserir(tx, "quadro", { nome: texto(b.name, 80), descricao: texto(b.desc, 2000), cor: cor(b.prefs?.background), dono: usuarioId });
    const listas = new Map();
    for (const [posicao, l] of ordenar(b.lists).entries()) listas.set(l.id, await repo.inserir(tx, "lista", { quadro: quadroId, nome: texto(l.name, 60), cor: "cinza", posicao, arquivada: Boolean(l.closed) }));
    const cartoes = new Map();
    const membros = new Map(lista(b.members).map((m) => [m.id, texto(m.fullName || m.username)]));
    const campos = new Map(lista(b.customFields).map((f) => [f.id, f]));
    for (const [posicao, c] of ordenar(b.cards).entries()) {
      const etiquetas = lista(c.labels).length ? lista(c.labels) : lista(c.idLabels).map((id) => lista(b.labels).find((e) => e.id === id)).filter(Boolean);
      const extras = { membros: lista(c.idMembers).map((id) => membros.get(id)).filter(Boolean), inicio: c.start ?? null, campos: lista(c.customFieldItems).map((i) => {
        const f = campos.get(i.idCustomField);
        return { nome: texto(f?.name || "Campo personalizado"), valor: texto(i.value?.text ?? i.value?.number ?? i.value?.date ?? i.value?.checked ?? lista(f?.options).find((o) => o.id === i.idValue)?.value?.text ?? "", 2000) };
      }) };
      const cartaoId = await repo.inserir(tx, "cartao", {
        lista: listas.get(c.idList), titulo: texto(c.name || "Sem título"), texto: texto(c.desc, 200000),
        tipo: /^#{1,3}\s/.test(c.name ?? "") && !c.desc && !lista(c.attachments).length ? "separador" : "demanda",
        prioridade: "media", cor: cor(c.cover?.color), concluida: Boolean(c.dueComplete),
        arquivado: Boolean(c.closed), prazo: dataValida(c.due)?.toISOString().slice(0, 10) ?? null,
        etiquetas: etiquetasParaBanco(etiquetas.map((e) => ({ nome: e.name || e.color || "Etiqueta", cor: cor(e.color) }))),
        posicao, criado_por: usuarioId, origem_url: linkSeguro(c.url || c.shortUrl), extras_trello: JSON.stringify(extras),
      });
      cartoes.set(c.id, cartaoId);
      const criacao = /^[a-f\d]{24}$/i.test(c.id) ? new Date(parseInt(c.id.slice(0, 8), 16) * 1000) : null;
      if (criacao && Number.isFinite(criacao.getTime())) await tx.executar("UPDATE core_cartao SET criado_em = ? WHERE id = ?", [instanteParaBanco(criacao), cartaoId]);
      const anexosVistos = new Set();
      for (const a of lista(c.attachments)) {
        const url = linkSeguro(a.url);
        const identificacao = a.id || url;
        if (url && !anexosVistos.has(identificacao)) await tx.inserir("core_cartaolink", { cartao_id: cartaoId, nome: texto(a.name || "Anexo do Trello"), url, ...dadosDoAnexoTrello(c, a) });
        anexosVistos.add(identificacao);
      }
    }
    for (const [grupoPosicao, cl] of ordenar(lista(b.checklists)).entries()) {
      const cartaoId = cartoes.get(cl.idCard) ?? cartoes.get(b.cards.find((c) => lista(c.idChecklists).includes(cl.id))?.id);
      if (!cartaoId) continue;
      for (const [posicao, i] of ordenar(lista(cl.checkItems)).entries()) await tx.inserir("core_cartaoitem", { cartao_id: cartaoId, grupo: texto(cl.name || "Checklist"), texto: texto(i.name, 10000), feito: i.state === "complete" ? 1 : 0, posicao: grupoPosicao * 10000 + posicao });
    }
    for (const a of [...lista(b.actions)].sort((x, y) => String(x.date).localeCompare(String(y.date)))) {
      const cartaoId = cartoes.get(a.data?.card?.id);
      if (!cartaoId) continue;
      const autor = texto(a.memberCreator?.fullName || a.memberCreator?.username || "Pessoa no Trello");
      const criado_em = dataValida(a.date) ? instanteParaBanco(dataValida(a.date)) : agoraParaBanco();
      if (a.type === "commentCard" && typeof a.data?.text === "string") await tx.inserir("core_cartaocomentario", { cartao_id: cartaoId, usuario_id: null, autor_externo: autor, texto: texto(a.data.text, 100000), criado_em });
      else await tx.inserir("core_cartaoatividade", { cartao_id: cartaoId, usuario_id: null, texto: `Trello · ${autor}: ${texto(a.type, 100)}`, criado_em });
    }
    await tx.inserir("core_importacaotrello", { usuario_id: usuarioId, quadro_id: quadroId, origem_id: b.id, conteudo: pendente.conteudo, criado_em: agoraParaBanco() });
    await tx.executar("DELETE FROM core_previatrello WHERE id = ?", [token]);
    return { quadroId, jaImportado: false };
  });
  hub.publicar(`meus-quadros:${usuarioId}`);
  return resultado;
}
