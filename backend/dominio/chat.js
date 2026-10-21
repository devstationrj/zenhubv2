// O Chat (22/10/2026): conversa entre as pessoas do painel, em tempo real.
//
// Tres tipos de conversa (core_conversa.tipo):
//   geral    uma so, de toda a empresa (nasce na migracao 0013);
//   equipe   uma por equipe, criada na primeira vez que alguem da equipe abre o chat;
//   direta   entre duas contas (os membros ficam em core_conversamembro).
// Quem entra: na geral, qualquer conta logada; na de equipe, os membros da
// equipe e quem administra; na direta, so os dois. Quem nao entra recebe 404
// (nem a existencia vaza), como nos quadros. O que cada pessoa ja leu fica em
// core_conversamembro.lido_em (na geral e nas de equipe a linha nasce ao abrir).

import { randomUUID } from "node:crypto";

import { autorAtual } from "./autor.js";
import { equipesDaPessoa, iniciaisDe } from "./equipes.js";
import { podeAdministrar } from "./permissoes.js";
import { nomeDaConta } from "./quadros.js";
import { agoraParaBanco } from "./tempo.js";

export const ASSUNTO_LISTA = "chat";
export const assuntoDa = (conversaId) => `conversa:${conversaId}`;
export const ehAssuntoDeConversa = (assunto) => /^conversa:\d+$/.test(assunto);

const MAX_TEXTO = 2000;

// ---------------------------------------------------------------- acesso

/** As equipes cujas conversas esta conta ve: null = todas (administra). */
async function equipesDe(banco, usuario) {
  if (podeAdministrar(usuario)) return null;
  const pessoa = usuario?.responsavel?.id;
  return pessoa ? (await equipesDaPessoa(banco, pessoa)).map((e) => e.id) : [];
}

/** A conversa, se esta conta entra nela; senao null. */
export async function acessoAConversa(banco, usuario, id) {
  const c = await banco.um("SELECT c.*, q.nome AS equipe, q.cor AS equipe_cor FROM core_conversa c LEFT JOIN core_equipe q ON q.id = c.equipe_id WHERE c.id = ?", [id]);
  if (!c || !usuario) return null;
  if (c.tipo === "geral") return c;
  if (c.tipo === "equipe") {
    const minhas = await equipesDe(banco, usuario);
    return minhas === null || minhas.includes(c.equipe_id) ? c : null;
  }
  const membro = await banco.um("SELECT id FROM core_conversamembro WHERE conversa_id = ? AND usuario_id = ?", [id, usuario.id]);
  return membro ? c : null;
}

/** O assunto de tempo real "conversa:<id>" e desta conta? */
export async function podeAcompanhar(banco, usuario, assunto) {
  const id = Number(assunto.split(":")[1]);
  return Number.isInteger(id) && id > 0 && Boolean(await acessoAConversa(banco, usuario, id));
}

// ---------------------------------------------------------------- leitura

/** Garante a conversa de cada equipe desta conta (nasce na primeira abertura). */
async function garantirConversasDasEquipes(banco, usuario) {
  const minhas = await equipesDe(banco, usuario);
  const equipes = await banco.consultar(
    minhas === null ? "SELECT id, nome FROM core_equipe" : `SELECT id, nome FROM core_equipe WHERE id IN (${minhas.length ? minhas.map(() => "?").join(",") : "0"})`,
    minhas ?? [],
  );
  for (const e of equipes) {
    const ja = await banco.um("SELECT id FROM core_conversa WHERE equipe_id = ?", [e.id]);
    if (!ja) await banco.inserir("core_conversa", { tipo: "equipe", nome: e.nome, equipe_id: e.id, atualizado_em: agoraParaBanco() }, { retorno: null });
  }
}

/**
 * As conversas desta conta, com a ultima mensagem e quantas nao lidas: a geral,
 * as das equipes dela e as diretas. Na ordem: geral, equipes, diretas pela
 * mensagem mais recente.
 */
export async function conversasDaConta(banco, usuario) {
  await garantirConversasDasEquipes(banco, usuario);
  const minhas = await equipesDe(banco, usuario);
  const filtroEquipe = minhas === null ? "c.tipo = 'equipe'" : `(c.tipo = 'equipe' AND c.equipe_id IN (${minhas.length ? minhas.map(() => "?").join(",") : "0"}))`;
  // Em passos simples, sem subconsulta correlacionada (o pg-mem nao a entende):
  // as conversas, depois a ultima mensagem de cada uma, depois as nao lidas.
  const conversas = await banco.consultar(
    `SELECT c.*, q.cor AS equipe_cor, m.lido_em
       FROM core_conversa c
       LEFT JOIN core_equipe q ON q.id = c.equipe_id
       LEFT JOIN core_conversamembro m ON m.conversa_id = c.id AND m.usuario_id = ?
      WHERE c.tipo = 'geral' OR ${filtroEquipe} OR (c.tipo = 'direta' AND m.id IS NOT NULL)
      ORDER BY CASE c.tipo WHEN 'geral' THEN 0 WHEN 'equipe' THEN 1 ELSE 2 END, c.atualizado_em DESC, c.id`,
    [usuario.id, ...(minhas ?? [])],
  );
  const ids = conversas.map((c) => c.id);
  const marcas = ids.length ? ids.map(() => "?").join(",") : "0";
  const ultimasIds = (await banco.consultar(`SELECT conversa_id, MAX(id) AS id FROM core_mensagem WHERE conversa_id IN (${marcas}) GROUP BY conversa_id`, ids)).map((l) => l.id);
  const ultimas = ultimasIds.length
    ? await banco.consultar(`SELECT id, conversa_id, texto, criado_em, usuario_id FROM core_mensagem WHERE id IN (${ultimasIds.map(() => "?").join(",")})`, ultimasIds)
    : [];
  const naoLidas = await banco.consultar(
    `SELECT x.conversa_id, COUNT(*) AS n FROM core_mensagem x
       LEFT JOIN core_conversamembro m ON m.conversa_id = x.conversa_id AND m.usuario_id = ?
      WHERE x.conversa_id IN (${marcas}) AND x.usuario_id <> ? AND (m.lido_em IS NULL OR x.criado_em > m.lido_em)
      GROUP BY x.conversa_id`,
    [usuario.id, ...ids, usuario.id],
  );
  const linhas = conversas.map((c) => {
    const ult = ultimas.find((u) => u.conversa_id === c.id);
    return {
      ...c,
      ultima_texto: ult?.texto ?? null, ultima_em: ult?.criado_em ?? null, ultima_de: ult?.usuario_id ?? null,
      nao_lidas: Number(naoLidas.find((n) => n.conversa_id === c.id)?.n ?? 0),
    };
  });
  // Na direta, o nome da conversa e o nome da outra pessoa.
  const diretas = linhas.filter((c) => c.tipo === "direta").map((c) => c.id);
  const outros = diretas.length
    ? await banco.consultar(
      `SELECT m.conversa_id, u.id, u.username, u.first_name, u.last_name, r.nome AS pessoa, r.foto
         FROM core_conversamembro m JOIN auth_user u ON u.id = m.usuario_id
         LEFT JOIN core_responsavel r ON r.usuario_id = u.id
        WHERE m.conversa_id IN (${diretas.map(() => "?").join(",")}) AND m.usuario_id <> ?`,
      [...diretas, usuario.id],
    )
    : [];
  return linhas.map((c) => {
    const outro = c.tipo === "direta" ? outros.find((o) => o.conversa_id === c.id) : null;
    const nome = outro ? nomeDaConta(outro) : c.nome;
    return {
      ...c,
      nome,
      iniciais: iniciaisDe(nome),
      foto: outro?.foto ?? "",
      outro_id: outro?.id ?? null,
      nao_lidas: Number(c.nao_lidas ?? 0),
      ultima: c.ultima_texto ? { texto: String(c.ultima_texto).replace(/\s+/g, " ").slice(0, 80), em: c.ultima_em, minha: c.ultima_de === usuario.id } : null,
    };
  });
}

/** As contas com quem esta pode conversar a dois (ativas, menos ela mesma). */
export async function contasParaConversar(banco, usuario) {
  const linhas = await banco.consultar(
    `SELECT u.id, u.username, u.first_name, u.last_name, r.nome AS pessoa, r.foto
       FROM auth_user u LEFT JOIN core_responsavel r ON r.usuario_id = u.id
      WHERE u.is_active = 1 AND u.id <> ? ORDER BY COALESCE(r.nome, u.username)`,
    [usuario.id],
  );
  return linhas.map((l) => ({ id: l.id, nome: nomeDaConta(l), iniciais: iniciaisDe(nomeDaConta(l)), foto: l.foto ?? "" }));
}

/** As mensagens de uma conversa (as ultimas `limite`), com quem mandou. */
export async function mensagens(banco, conversaId, usuario, { limite = 200 } = {}) {
  const linhas = await banco.consultar(
    `SELECT * FROM (
       SELECT m.*, u.username, u.first_name, u.last_name, r.nome AS pessoa, r.foto
         FROM core_mensagem m LEFT JOIN auth_user u ON u.id = m.usuario_id
         LEFT JOIN core_responsavel r ON r.usuario_id = m.usuario_id
        WHERE m.conversa_id = ? ORDER BY m.id DESC LIMIT ${Number(limite)}) ultimas ORDER BY id`,
    [conversaId],
  );
  return linhas.map((m) => {
    const nome = nomeDaConta(m) || "alguém";
    return { id: m.id, texto: m.texto, criado_em: m.criado_em, autor: nome, iniciais: iniciaisDe(nome), foto: m.foto ?? "", minha: m.usuario_id === usuario.id };
  });
}

// --------------------------------------------------------------- gravacao

export function criarGravacoesDoChat({ banco, hub }) {
  return {
    /** Abre (ou acha) a conversa a dois entre esta conta e outra. Devolve o id, ou null. */
    async abrirDireta(usuario, outraId) {
      if (!outraId || outraId === usuario.id) return null;
      const outra = await banco.um("SELECT id FROM auth_user WHERE id = ? AND is_active = 1", [outraId]);
      if (!outra) return null;
      const existente = await banco.um(
        `SELECT a.conversa_id AS id FROM core_conversamembro a
           JOIN core_conversamembro b ON b.conversa_id = a.conversa_id AND b.usuario_id = ?
           JOIN core_conversa c ON c.id = a.conversa_id AND c.tipo = 'direta'
          WHERE a.usuario_id = ?`,
        [outraId, usuario.id],
      );
      if (existente) return existente.id;
      return banco.transacao(async (tx) => {
        const id = await tx.inserir("core_conversa", { tipo: "direta", nome: "", equipe_id: null, atualizado_em: agoraParaBanco() });
        for (const u of [usuario.id, outraId]) await tx.inserir("core_conversamembro", { conversa_id: id, usuario_id: u, lido_em: null }, { retorno: null });
        return id;
      });
    },

    /** Esta conta leu a conversa ate agora. */
    async marcarLida(usuario, conversaId) {
      const agora = agoraParaBanco();
      const r = await banco.executar("UPDATE core_conversamembro SET lido_em = ? WHERE conversa_id = ? AND usuario_id = ?", [agora, conversaId, usuario.id]);
      if (!r.alterados) await banco.inserir("core_conversamembro", { conversa_id: conversaId, usuario_id: usuario.id, lido_em: agora }, { retorno: null });
    },

    /** Manda uma mensagem. Devolve o id, ou null se o texto nao serve. */
    async enviar(usuario, conversa, textoBruto) {
      const texto = String(textoBruto ?? "").replace(/\r\n?/g, "\n").trim();
      if (!texto || [...texto].length > MAX_TEXTO) return null;
      const agora = agoraParaBanco();
      const id = await banco.inserir("core_mensagem", { conversa_id: conversa.id, usuario_id: usuario.id, texto, criado_em: agora });
      await banco.executar("UPDATE core_conversa SET atualizado_em = ? WHERE id = ?", [agora, conversa.id]);
      await this.marcarLida(usuario, conversa.id);
      const autor = autorAtual() ?? usuario;
      const curto = texto.length > 70 ? `${texto.slice(0, 69)}…` : texto;
      hub.publicar(assuntoDa(conversa.id), { novidade: { id: randomUUID(), por: usuario.id, texto: `${autor.nome || autor.username}: ${curto}` } });
      hub.publicar(ASSUNTO_LISTA);
      return id;
    },
  };
}
