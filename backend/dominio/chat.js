// O Chat (22/10/2026): conversa entre as pessoas do painel, em tempo real.
//
// Tres tipos de conversa (core_conversa.tipo):
//   geral    uma so, de toda a empresa (nasce na migracao 0013);
//   equipe   uma por equipe, criada na primeira vez que alguem da equipe abre o chat;
//   direta   entre duas contas (os membros ficam em core_conversamembro).
// Quem entra: na geral, qualquer conta logada; na de equipe, os membros da
// equipe; na direta, so os dois. Administracao nao concede acesso ao chat alheio.
// Quem nao entra recebe 404
// (nem a existencia vaza), como nos quadros. O que cada pessoa ja leu fica em
// core_conversamembro.lido_em (na geral e nas de equipe a linha nasce ao abrir).

import { randomUUID } from "node:crypto";

import { autorAtual } from "./autor.js";
import { avisarDemandasRecebidas, CARTOES_RECEBIDOS_NO_CHAT, destinatariosDeDemandas } from "./demandas-chat.js";
import { equipesDaPessoa, iniciaisDe } from "./equipes.js";
import * as grupos from "./grupos.js";
import { assuntoDe as assuntoDoSino, contasDaEquipe } from "./notificacoes.js";
import { alcanceDaEquipe, filtroDeEquipe } from "./alcance-equipe.js";
import { enviarPush } from "./push.js";
import { acessoAoQuadro, acessoPelaLista, acessoPeloCartao, nomeDaConta } from "./quadros.js";
import { agoraParaBanco } from "./tempo.js";

export const assuntoDa = (conversaId) => `conversa:${conversaId}`;
export const ehAssuntoDeConversa = (assunto) => /^conversa:\d+$/.test(assunto);
// "chat:<conta>": o aviso de mensagem nova de CADA conta (a frase "Fulano: texto"),
// em qualquer conversa dela — so a propria conta acompanha (visoes/eventos.js).
export const assuntoDaConta = (contaId) => `chat:${contaId}`;
export const ehAssuntoDaConta = (assunto) => /^chat:\d+$/.test(assunto);

/** Atualiza somente as listas de participantes, sem revelar atividade ao restante da empresa. */
export async function avisarListasDaConversa(banco, hub, conversaId, anteriores = []) {
  const atuais = await mencionaveisDaConversa(banco, conversaId);
  hub.publicarVarios([...new Set([...atuais.map((c) => c.id), ...anteriores])].map(assuntoDaConta));
}

const MAX_TEXTO = 2000;
// "Hoje" para saber se um grupo temporario ja encerrou (encerra_em e so data).
const hojePadrao = () => new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------- acesso

/** As equipes cujas conversas esta conta ve, inclusive para administradores. */
async function equipesDe(banco, usuario) {
  const pessoa = usuario?.responsavel?.id;
  return pessoa ? (await equipesDaPessoa(banco, pessoa)).map((e) => e.id) : [];
}

/** A conversa, se esta conta entra nela; senao null. */
export async function acessoAConversa(banco, usuario, id, hoje = hojePadrao()) {
  const c = await banco.um("SELECT c.*, q.nome AS equipe, q.cor AS equipe_cor FROM core_conversa c LEFT JOIN core_equipe q ON q.id = c.equipe_id WHERE c.id = ?", [id]);
  if (!c || !usuario?.id) return null;
  if (c.tipo === "geral") return c;
  // Grupo: somente os membros (pela equipe ou avulsos). Encerrado continua
  // abrindo (o historico fica), mas vem marcado — ninguem escreve nele.
  if (c.tipo === "grupo") {
    const entra = await grupos.ehMembro(banco, c.id, usuario.responsavel?.id ?? null, usuario.id);
    return entra ? { ...c, encerrado: grupos.estaEncerrado(c, hoje) } : null;
  }
  if (c.tipo === "equipe") {
    const minhas = await equipesDe(banco, usuario);
    return minhas.includes(c.equipe_id) ? c : null;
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
    `SELECT id, nome FROM core_equipe WHERE id IN (${minhas.length ? minhas.map(() => "?").join(",") : "0"})`,
    minhas,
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
/** O que a lista mostra da ultima mensagem: o texto, ou o que e o anexo. */
function previaDe(m) {
  const rotulo = { imagem: "📷 foto", video: "🎬 vídeo", arquivo: `📎 ${m.nome_arquivo || "arquivo"}`, cartao: "📌 cartão", trabalho: "📌 trabalho", quadro: "▦ quadro", lista: "▤ lista" }[m.tipo];
  return m.texto || rotulo || "";
}

export async function conversasDaConta(banco, usuario, { hoje = hojePadrao(), arquivados = false, soContagem = false } = {}) {
  if (!soContagem) await garantirConversasDasEquipes(banco, usuario);
  const minhas = await equipesDe(banco, usuario);
  // Os grupos de que a pessoa e membro: os ativos
  // entram na lista comum; os encerrados so em Arquivados — junto com as conversas
  // que ESTA conta arquivou (arquivada_em, por conta, como no WhatsApp).
  const gruposAtivos = await grupos.idsDosGruposDaConta(banco, usuario, hoje);
  const gruposEncerrados = await grupos.idsDosGruposDaConta(banco, usuario, hoje, { arquivados: true });
  const meusGrupos = [...gruposAtivos, ...gruposEncerrados];
  const filtroGrupo = `(c.tipo = 'grupo' AND c.id IN (${meusGrupos.length ? meusGrupos.map(() => "?").join(",") : "0"}))`;
  const filtroEquipe = `(c.tipo = 'equipe' AND c.equipe_id IN (${minhas.length ? minhas.map(() => "?").join(",") : "0"}))`;
  // Em passos simples, sem subconsulta correlacionada (o pg-mem nao a entende):
  // as conversas, depois a ultima mensagem de cada uma, depois as nao lidas.
  const encerrados = new Set(gruposEncerrados);
  const conversas = (await banco.consultar(
    `SELECT c.*, q.cor AS equipe_cor, m.lido_em, m.apagado_em, m.fixada_em, m.arquivada_em
       FROM core_conversa c
       LEFT JOIN core_equipe q ON q.id = c.equipe_id
       LEFT JOIN core_conversamembro m ON m.conversa_id = c.id AND m.usuario_id = ?
      WHERE c.tipo = 'geral' OR ${filtroEquipe} OR (c.tipo = 'direta' AND m.id IS NOT NULL) OR ${filtroGrupo}
      ORDER BY c.atualizado_em DESC, c.id`,
    [usuario.id, ...minhas, ...meusGrupos],
  )).filter((c) => (Boolean(c.arquivada_em) || encerrados.has(c.id)) === arquivados);
  const ids = conversas.map((c) => c.id);
  const marcas = ids.length ? ids.map(() => "?").join(",") : "0";
  // So o que veio depois de "apagar a conversa" (apagado_em) conta para esta pessoa.
  const aindaVale = "(m.apagado_em IS NULL OR x.criado_em > m.apagado_em)";
  const naoLidas = await banco.consultar(
    `SELECT x.conversa_id, COUNT(*) AS n FROM core_mensagem x
       LEFT JOIN core_conversamembro m ON m.conversa_id = x.conversa_id AND m.usuario_id = ?
      WHERE x.conversa_id IN (${marcas}) AND x.usuario_id <> ? AND (m.lido_em IS NULL OR x.criado_em > m.lido_em) AND ${aindaVale}
      GROUP BY x.conversa_id`,
    [usuario.id, ...ids, usuario.id],
  );
  if (soContagem) return naoLidas.reduce((total, linha) => total + Number(linha.n), 0);
  const ultimasIds = (await banco.consultar(
    `SELECT x.conversa_id, MAX(x.id) AS id FROM core_mensagem x
       LEFT JOIN core_conversamembro m ON m.conversa_id = x.conversa_id AND m.usuario_id = ?
      WHERE x.conversa_id IN (${marcas}) AND ${aindaVale} GROUP BY x.conversa_id`,
    [usuario.id, ...ids],
  )).map((l) => l.id);
  const ultimas = ultimasIds.length
    ? await banco.consultar(`SELECT id, conversa_id, texto, criado_em, usuario_id, tipo, nome_arquivo FROM core_mensagem WHERE id IN (${ultimasIds.map(() => "?").join(",")})`, ultimasIds)
    : [];
  const linhas = conversas
    .map((c) => {
      const ult = ultimas.find((u) => u.conversa_id === c.id);
      return {
        ...c,
        ultima_texto: ult ? previaDe(ult) : null, ultima_em: ult?.criado_em ?? null, ultima_de: ult?.usuario_id ?? null,
        nao_lidas: Number(naoLidas.find((n) => n.conversa_id === c.id)?.n ?? 0),
        apagada: Boolean(c.apagado_em),
        fixada: Boolean(c.fixada_em),
        arquivada: Boolean(c.arquivada_em),
      };
    })
    // A conversa a dois apagada some da lista ate chegar mensagem nova (como no WhatsApp).
    .filter((c) => !(c.tipo === "direta" && c.apagado_em && !c.ultima_em))
    // As fixadas primeiro; depois a ordem e a da conversa mais recente, como no
    // WhatsApp; equipes sem mensagem ficam visíveis, mas não deslocam conversas ativas
    // ao serem criadas automaticamente durante a abertura da lista.
    .sort((a, b) => Number(b.fixada) - Number(a.fixada) || Number(Boolean(b.ultima_em)) - Number(Boolean(a.ultima_em)) || String(b.ultima_em ?? b.atualizado_em).localeCompare(String(a.ultima_em ?? a.atualizado_em)) || b.id - a.id);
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
      // "Nova": alguem procurou esta conta (a dois) ou a pos num grupo, e ela nunca
      // abriu a conversa. A geral e as equipes nao contam: estao la desde sempre.
      nova: (c.tipo === "direta" || c.tipo === "grupo") && !c.lido_em && Number(c.nao_lidas ?? 0) > 0,
      ultima: c.ultima_texto ? { texto: String(c.ultima_texto).replace(/\s+/g, " ").slice(0, 80), em: c.ultima_em, minha: c.ultima_de === usuario.id } : null,
    };
  });
}

/**
 * O perfil de uma conta, para quem conversa com ela (foto, nome, area, biografia,
 * e-mail de contato e equipes) — so contas ativas. Nada de senha, nivel ou login.
 */
export async function perfilDaConta(banco, contaId) {
  const l = await banco.um(
    `SELECT u.id, u.username, u.first_name, u.last_name, u.email, r.id AS pessoa_id, r.nome AS pessoa, r.foto, r.area, r.bio
       FROM auth_user u LEFT JOIN core_responsavel r ON r.usuario_id = u.id WHERE u.id = ? AND u.is_active = 1`,
    [contaId],
  );
  if (!l) return null;
  const equipes = l.pessoa_id ? await equipesDaPessoa(banco, l.pessoa_id) : [];
  const nome = nomeDaConta(l);
  return { id: l.id, nome, iniciais: iniciaisDe(nome), foto: l.foto ?? "", area: l.area ?? "", bio: l.bio ?? "", email: l.email ?? "", equipes };
}

/** Total de mensagens nao lidas, com o mesmo acesso e as mesmas marcas do chat. */
export const mensagensNaoLidas = (banco, usuario) => conversasDaConta(banco, usuario, { soContagem: true });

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

// ------------------------------------------------------------- mensagens
//
// Tipos de mensagem (core_mensagem.tipo):
//   texto      o comum;
//   figurinha  um emoji grande, sozinho;
//   imagem | video | arquivo   um anexo em media/chat/ (arquivo, nome_arquivo, tamanho);
//   cartao | trabalho          uma demanda dos quadros ou um trabalho da esteira (ref_id).

const TIPOS_DE_MENSAGEM = ["texto", "figurinha", "imagem", "video", "arquivo", "cartao", "trabalho", "quadro", "lista"];

/** Um emoji so (uma figurinha e uma reacao sao isso). */
function ehEmoji(texto) {
  const t = String(texto ?? "").trim();
  return t.length > 0 && t.length <= 16 && /^(\p{Extended_Pictographic}|\p{Emoji_Presentation})(️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*$/u.test(t);
}

function tamanhoLegivel(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

// ---------------------------------------------------------------- mencoes
//
// "@Nome Sobrenome" (o nome da pessoa) ou "@usuario" no texto. Quem e mencionado
// aparece marcado no texto; o sino mostra apenas a contagem de nao lidas.

/** As contas ativas com os nomes pelos quais podem ser mencionadas (o nome da pessoa e o login). */
async function contasMencionaveis(banco) {
  const linhas = await banco.consultar(
    `SELECT u.id, u.username, u.first_name, u.last_name, r.nome AS pessoa
       FROM auth_user u LEFT JOIN core_responsavel r ON r.usuario_id = u.id WHERE u.is_active = 1`,
  );
  return linhas.map((l) => ({ id: l.id, nome: nomeDaConta(l), nomes: [...new Set([nomeDaConta(l), l.username].filter(Boolean))] }));
}

/**
 * Quem pode ser mencionado nesta conversa: so quem esta nela. Na geral, todos;
 * na da equipe, os membros da equipe; na conversa a dois, as duas pessoas.
 */
export async function mencionaveisDaConversa(banco, conversaId) {
  const c = await banco.um("SELECT id, tipo, equipe_id FROM core_conversa WHERE id = ?", [conversaId]);
  if (!c) return [];
  const todas = await contasMencionaveis(banco);
  if (c.tipo === "geral") return todas;
  if (c.tipo === "grupo") {
    const contas = new Set(await grupos.contasDoGrupo(banco, c.id));
    return todas.filter((conta) => contas.has(conta.id));
  }
  const ids = new Set(c.tipo === "equipe"
    ? await contasDaEquipe(banco, c.equipe_id)
    : (await banco.consultar("SELECT usuario_id FROM core_conversamembro WHERE conversa_id = ?", [c.id])).map((l) => l.usuario_id));
  return todas.filter((conta) => ids.has(conta.id));
}

// Um emoji "de verdade" (com tom de pele, juncoes como familia e bandeiras).
const GRAFEMA_EMOJI = /^[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Regional_Indicator}‍️⃣\u{E0020}-\u{E007F}#*0-9]+$/u;
const TEM_DESENHO = /[\p{Extended_Pictographic}\p{Regional_Indicator}⃣]/u;
const SEGMENTADOR = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter("pt", { granularity: "grapheme" }) : null;

/**
 * Quantos emojis a mensagem tem, se ela e SO emoji (ate 3, como no WhatsApp e no
 * iMessage, que mostram grande e sem balao). Fora isso, 0.
 */
function soEmojis(texto) {
  const t = String(texto ?? "").trim();
  if (!t || t.length > 60 || !SEGMENTADOR) return 0;
  let n = 0;
  for (const { segment } of SEGMENTADOR.segment(t)) {
    if (/^\s+$/u.test(segment)) continue;
    if (!GRAFEMA_EMOJI.test(segment) || !TEM_DESENHO.test(segment)) return 0;
    if (++n > 3) return 0;
  }
  return n;
}

const escaparRegex = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ANTES = "(^|[^\\p{L}\\p{N}_])";
const DEPOIS = "(?![\\p{L}\\p{N}_])";

const escaparHtml = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** O texto da mensagem em HTML seguro: paragrafos, quebras e as mencoes marcadas. */
function htmlDaMensagem(texto, contas) {
  let html = escaparHtml(String(texto ?? "").replace(/\r\n?/g, "\n"));
  const nomes = contas.flatMap((c) => c.nomes).map((n) => escaparHtml(n)).sort((a, b) => b.length - a.length);
  if (nomes.length) {
    const re = new RegExp(`${ANTES}@(${nomes.map(escaparRegex).join("|")})${DEPOIS}`, "giu");
    html = html.replace(re, '$1<mark class="mencao">@$2</mark>');
  }
  html=html.replace(/(?:^|\s)(\/chat\/reunioes\/[0-9a-f-]{36}\/)(?=\s|$)/g,(m,link)=>m.slice(0,m.length-link.length)+'<a href="'+link+'">Abrir chamada / reunião</a>');
  return html.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
}

/** As mensagens de uma conversa (as ultimas `limite`), com quem mandou, os anexos, as referencias e as reacoes. */
/** O trecho da mensagem citada, numa linha (Responder). */
function resumoDaCitacao(m) {
  const texto = String(m.texto ?? "").replace(/\s+/g, " ").trim();
  const curto = texto.length > 90 ? `${texto.slice(0, 89)}…` : texto;
  const rotulo = { imagem: "📷 Foto", video: "🎬 Vídeo", arquivo: `📎 ${m.nome_arquivo || "Arquivo"}`, cartao: "📌 Cartão", trabalho: "📌 Trabalho", quadro: "▦ Quadro", lista: "▤ Lista" }[m.tipo];
  if (rotulo) return curto ? `${rotulo} · ${curto}` : rotulo;
  return curto || "Mensagem";
}

export async function mensagens(banco, conversaId, usuario, { limite = 200 } = {}) {
  if (!(await acessoAConversa(banco, usuario, conversaId))) return [];
  // Quem apagou a conversa ve so o que veio depois.
  const membro = await banco.um("SELECT apagado_em FROM core_conversamembro WHERE conversa_id = ? AND usuario_id = ?", [conversaId, usuario.id]);
  const corte = membro?.apagado_em ?? null;
  const linhas = await banco.consultar(
    `SELECT * FROM (
       SELECT m.*, u.username, u.first_name, u.last_name, r.nome AS pessoa, r.foto
         FROM core_mensagem m LEFT JOIN auth_user u ON u.id = m.usuario_id
         LEFT JOIN core_responsavel r ON r.usuario_id = m.usuario_id
        WHERE m.conversa_id = ?${corte ? " AND m.criado_em > ?" : ""} ORDER BY m.id DESC LIMIT ${Number(limite)}) ultimas ORDER BY id`,
    corte ? [conversaId, corte] : [conversaId],
  );
  if (!linhas.length) return [];
  const mencionaveis = await mencionaveisDaConversa(banco, conversaId);
  const ids = linhas.map((m) => m.id);
  const marcas = ids.map(() => "?").join(",");

  // As reacoes, agrupadas por mensagem e emoji, e se a conta reagiu.
  const reacoes = await banco.consultar(
    `SELECT mensagem_id, emoji, COUNT(*) AS n, SUM(CASE WHEN usuario_id = ? THEN 1 ELSE 0 END) AS minha
       FROM core_reacao WHERE mensagem_id IN (${marcas}) GROUP BY mensagem_id, emoji ORDER BY MIN(id)`,
    [usuario.id, ...ids],
  );

  // As demandas e os trabalhos compartilhados; a demanda na direta tambem
  // concede leitura do cartao original ao destinatario (nunca do quadro todo).
  const refs = (tipo) => linhas.filter((m) => m.tipo === tipo && m.ref_id).map((m) => m.ref_id);
  const cartaoIds = [...new Set(refs("cartao"))];
  const trabalhoIds = [...new Set(refs("trabalho"))];
  const cartoes = cartaoIds.length
    ? await banco.consultar(
      `SELECT c.id, c.titulo, c.prazo, c.concluida, c.tipo, l.nome AS lista, q.nome AS quadro
         FROM core_cartao c JOIN core_lista l ON l.id = c.lista_id JOIN core_quadro q ON q.id = l.quadro_id
        WHERE c.id IN (${cartaoIds.map(() => "?").join(",")})`,
      cartaoIds,
    )
    : [];
  const filtroTrabalho = trabalhoIds.length ? filtroDeEquipe(await alcanceDaEquipe(banco, usuario), "p.equipe_id") : null;
  const trabalhos = trabalhoIds.length
    ? await banco.consultar(
      `SELECT t.id, t.titulo, t.prazo, t.tipo, t.aprovacao, e.nome AS etapa, e.cor AS etapa_cor
         FROM core_trabalho t JOIN core_etapa e ON e.id = t.etapa_id LEFT JOIN core_projeto p ON p.id = t.projeto_id
        WHERE t.id IN (${trabalhoIds.map(() => "?").join(",")}) AND ${filtroTrabalho.sql}`,
      [...trabalhoIds, ...filtroTrabalho.parametros],
    )
    : [];
  const quadroIds = [...new Set(refs("quadro"))], listaIds = [...new Set(refs("lista"))];
  const quadros = quadroIds.length ? await banco.consultar(`SELECT id, nome AS titulo, cor FROM core_quadro WHERE id IN (${quadroIds.map(() => "?").join(",")})`, quadroIds) : [];
  const listas = listaIds.length ? await banco.consultar(`SELECT l.id, l.nome AS titulo, q.nome AS quadro, q.cor FROM core_lista l JOIN core_quadro q ON q.id = l.quadro_id WHERE l.id IN (${listaIds.map(() => "?").join(",")})`, listaIds) : [];
  // Um link no historico nao concede acesso ao conteudo atual de outro escopo.
  // Convites individuais continuam passando pelas permissoes normais do cartao/lista.
  const cartoesVisiveis = new Map(), quadrosVisiveis = new Map(), listasVisiveis = new Map();
  for (const cartao of cartoes) {
    const acesso = await acessoPeloCartao(banco, usuario, cartao.id);
    if (acesso) cartoesVisiveis.set(cartao.id, { ...cartao, lista: acesso.recebido_no_chat ? "" : cartao.lista, quadro: acesso.recebido_no_chat || acesso.lista_restrita ? "" : cartao.quadro });
  }
  for (const quadro of quadros) if (await acessoAoQuadro(banco, usuario, quadro.id)) quadrosVisiveis.set(quadro.id, quadro);
  for (const lista of listas) {
    const acesso = await acessoPelaLista(banco, usuario, lista.id);
    if (acesso) listasVisiveis.set(lista.id, { ...lista, quadro: acesso.lista_restrita ? "" : lista.quadro });
  }

  // As mensagens citadas (Responder). A que foi apagada aparece como "Mensagem apagada".
  const citadasIds = [...new Set(linhas.map((m) => m.responde_a).filter(Boolean))];
  const citadas = new Map();
  if (citadasIds.length) {
    const rows = await banco.consultar(
      `SELECT m.id, m.tipo, m.texto, m.nome_arquivo, m.usuario_id, u.username, u.first_name, u.last_name, r.nome AS pessoa
         FROM core_mensagem m LEFT JOIN auth_user u ON u.id = m.usuario_id LEFT JOIN core_responsavel r ON r.usuario_id = m.usuario_id
        WHERE m.conversa_id = ? AND m.id IN (${citadasIds.map(() => "?").join(",")})`,
      [conversaId, ...citadasIds],
    );
    for (const c of rows) citadas.set(c.id, { id: c.id, autor: c.usuario_id === usuario.id ? "Você" : nomeDaConta(c) || "alguém", minha: c.usuario_id === usuario.id, resumo: resumoDaCitacao(c) });
  }

  return linhas.map((m) => {
    const nome = nomeDaConta(m) || "alguém";
    const tipo = TIPOS_DE_MENSAGEM.includes(m.tipo) ? m.tipo : "texto";
    let ref = null;
    if (tipo === "cartao") ref = cartoesVisiveis.get(m.ref_id) ?? null;
    if (tipo === "trabalho") ref = trabalhos.find((t) => t.id === m.ref_id) ?? null;
    if (tipo === "quadro") ref = quadrosVisiveis.get(m.ref_id) ?? null;
    if (tipo === "lista") ref = listasVisiveis.get(m.ref_id) ?? null;
    return {
      id: m.id,
      tipo,
      texto: m.texto,
      texto_html: htmlDaMensagem(m.texto, mencionaveis),
      emojis: tipo === "texto" ? soEmojis(m.texto) : 0,
      arquivo: m.arquivo ?? "",
      nome_arquivo: m.nome_arquivo ?? "",
      tamanho: tamanhoLegivel(m.tamanho),
      ref,
      criado_em: m.criado_em,
      autor: nome,
      iniciais: iniciaisDe(nome),
      foto: m.foto ?? "",
      minha: m.usuario_id === usuario.id,
      pode_apagar: m.usuario_id === usuario.id,
      reacoes: reacoes.filter((r) => r.mensagem_id === m.id).map((r) => ({ emoji: r.emoji, n: Number(r.n), minha: Number(r.minha) > 0 })),
      responde_a: m.responde_a ?? null,
      citacao: m.responde_a ? citadas.get(m.responde_a) ?? { apagada: true } : null,
    };
  });
}

/**
 * O que esta conta pode compartilhar numa conversa: as demandas abertas dos quadros
 * dela e os trabalhos abertos da esteira (os mais recentes primeiro).
 */
export async function compartilhaveis(banco, usuario, { busca = "", limite = 30, tipos = ["cartoes","trabalhos","quadros","listas"] } = {}) {
  const termo = `%${String(busca).trim().toLowerCase().replace(/[%_]/g, "")}%`;
  const cartoes = tipos.includes("cartoes") ? await banco.consultar(
    `SELECT c.id, c.titulo, c.tipo, c.prazo, q.nome AS quadro, l.nome AS lista
       FROM core_cartao c JOIN core_lista l ON l.id = c.lista_id JOIN core_quadro q ON q.id = l.quadro_id
       LEFT JOIN core_quadromembro m ON m.quadro_id = q.id AND m.usuario_id = ?
      WHERE (q.dono_id = ? OR m.id IS NOT NULL OR c.id IN (${CARTOES_RECEBIDOS_NO_CHAT}) OR l.id IN (SELECT lista_id FROM core_listamembro WHERE usuario_id = ?)) AND c.arquivado = 0 AND l.arquivada = 0 AND LOWER(c.titulo) LIKE ?
      ORDER BY c.atualizado_em DESC LIMIT ${Number(limite)}`,
    [usuario.id, usuario.id, usuario.id, usuario.id, usuario.id, termo],
  ) : [];
  // So os trabalhos dos projetos que a conta ve (alcance-equipe.js).
  const f = tipos.includes("trabalhos") ? filtroDeEquipe(await alcanceDaEquipe(banco, usuario), "p.equipe_id") : null;
  const trabalhos = f ? await banco.consultar(
    `SELECT t.id, t.titulo, t.prazo, e.nome AS etapa, e.cor AS etapa_cor
       FROM core_trabalho t JOIN core_etapa e ON e.id = t.etapa_id LEFT JOIN core_projeto p ON p.id = t.projeto_id
      WHERE e.entregue = 0 AND LOWER(t.titulo) LIKE ? AND ${f.sql}
      ORDER BY t.atualizado_em DESC LIMIT ${Number(limite)}`,
    [termo, ...f.parametros],
  ) : [];
  const quadros = tipos.includes("quadros") ? await banco.consultar(`SELECT id, nome AS titulo, descricao FROM core_quadro WHERE dono_id = ? AND LOWER(nome) LIKE ? ORDER BY nome, id LIMIT ${Number(limite)}`, [usuario.id, termo]) : [];
  const listas = tipos.includes("listas") ? await banco.consultar(`SELECT l.id, l.nome AS titulo, q.nome AS quadro FROM core_lista l JOIN core_quadro q ON q.id = l.quadro_id WHERE q.dono_id = ? AND l.arquivada = 0 AND LOWER(l.nome) LIKE ? ORDER BY q.nome, l.posicao, l.id LIMIT ${Number(limite)}`, [usuario.id, termo]) : [];
  return { cartoes, trabalhos, quadros, listas };
}

export async function acessoParaCompartilhar(banco, usuario, tipo, id) {
  const a = tipo === "quadro" ? await acessoAoQuadro(banco, usuario, id) : tipo === "lista" ? await acessoPelaLista(banco, usuario, id) : tipo === "cartao" ? await acessoPeloCartao(banco, usuario, id) : null;
  if (!a || (["quadro", "lista"].includes(tipo) && !a.pode_gerir)) return null;
  return a;
}

/** Pode esta conta compartilhar este cartao (e de um quadro dela)? */
export async function podeCompartilharCartao(banco, usuario, cartaoId) {
  return Boolean(await acessoPeloCartao(banco, usuario, cartaoId));
}

// --------------------------------------------------------------- gravacao

export function criarGravacoesDoChat({ banco, hub }) {
  return {
    /** Abre (ou acha) a conversa a dois entre esta conta e outra. Devolve o id, ou null. */
    async abrirDireta(usuario, outraId) {
      if (!outraId || outraId === usuario.id) return null;
      const outra = await banco.um("SELECT id FROM auth_user WHERE id = ? AND is_active = 1", [outraId]);
      if (!outra) return null;
      // A mais antiga primeiro: se um dia houver duas para o mesmo par, todos caem na mesma.
      const achar = (bd) => bd.um(
        `SELECT a.conversa_id AS id FROM core_conversamembro a
           JOIN core_conversamembro b ON b.conversa_id = a.conversa_id AND b.usuario_id = ?
           JOIN core_conversa c ON c.id = a.conversa_id AND c.tipo = 'direta'
          WHERE a.usuario_id = ?
          ORDER BY a.conversa_id LIMIT 1`,
        [outraId, usuario.id],
      );
      const existente = await achar(banco);
      if (existente) return existente.id;
      return banco.transacao(async (tx) => {
        // Dois cliques seguidos, ou as duas pessoas abrindo a conversa ao mesmo tempo,
        // passavam juntos pela consulta acima e criavam duas conversas para o mesmo par.
        // Trava as duas contas (sempre na mesma ordem, para nao cruzar) e confere de novo:
        // quem chega depois espera a primeira gravar e encontra a conversa dela.
        for (const id of [usuario.id, outraId].sort((a, b) => a - b)) {
          await tx.executar("UPDATE auth_user SET is_active = is_active WHERE id = ?", [id]);
        }
        const criada = await achar(tx);
        if (criada) return criada.id;
        const id = await tx.inserir("core_conversa", { tipo: "direta", nome: "", equipe_id: null, atualizado_em: agoraParaBanco() });
        for (const u of [usuario.id, outraId]) await tx.inserir("core_conversamembro", { conversa_id: id, usuario_id: u, lido_em: null }, { retorno: null });
        return id;
      });
    },

    /**
     * Apaga (ou limpa) a conversa SO PARA ESTA CONTA, como no WhatsApp: o que veio ate
     * agora some para ela; a outra pessoa (e a equipe) continua com tudo. A conversa a
     * dois sai da lista ate alguem mandar mensagem nova. Nada e apagado do banco.
     */
    async apagarParaMim(usuario, conversaId) {
      if (!(await acessoAConversa(banco, usuario, conversaId))) return false;
      const agora = agoraParaBanco();
      const r = await banco.executar("UPDATE core_conversamembro SET apagado_em = ?, lido_em = ? WHERE conversa_id = ? AND usuario_id = ?", [agora, agora, conversaId, usuario.id]);
      if (!r.alterados) await banco.inserir("core_conversamembro", { conversa_id: conversaId, usuario_id: usuario.id, lido_em: agora, apagado_em: agora }, { retorno: null });
      hub.publicar(assuntoDaConta(usuario.id));
    },

    /** Fixa (ou solta) a conversa no topo da lista — so para esta conta. Devolve se ficou fixada. */
    async fixar(usuario, conversaId) {
      if (!(await acessoAConversa(banco, usuario, conversaId))) return false;
      const membro = await banco.um("SELECT id, fixada_em FROM core_conversamembro WHERE conversa_id = ? AND usuario_id = ?", [conversaId, usuario.id]);
      const fixada = !membro?.fixada_em;
      const quando = fixada ? agoraParaBanco() : null;
      if (membro) await banco.executar("UPDATE core_conversamembro SET fixada_em = ? WHERE id = ?", [quando, membro.id]);
      else await banco.inserir("core_conversamembro", { conversa_id: conversaId, usuario_id: usuario.id, lido_em: null, fixada_em: quando }, { retorno: null });
      hub.publicar(assuntoDaConta(usuario.id));
      return fixada;
    },

    /**
     * Arquiva (ou desarquiva) a conversa — so para esta conta: ela some da lista e
     * fica em Arquivados, com o historico; a outra parte nao percebe. Mensagem nova
     * nao a tira de la (como o "manter arquivadas" do WhatsApp). Devolve se ficou arquivada.
     */
    async arquivar(usuario, conversaId) {
      if (!(await acessoAConversa(banco, usuario, conversaId))) return false;
      const membro = await banco.um("SELECT id, arquivada_em FROM core_conversamembro WHERE conversa_id = ? AND usuario_id = ?", [conversaId, usuario.id]);
      const arquivada = !membro?.arquivada_em;
      const quando = arquivada ? agoraParaBanco() : null;
      if (membro) await banco.executar("UPDATE core_conversamembro SET arquivada_em = ? WHERE id = ?", [quando, membro.id]);
      else await banco.inserir("core_conversamembro", { conversa_id: conversaId, usuario_id: usuario.id, lido_em: null, arquivada_em: quando }, { retorno: null });
      hub.publicar(assuntoDaConta(usuario.id));
      return arquivada;
    },

    /** Esta conta leu a conversa ate agora. */
    async marcarLida(usuario, conversaId) {
      if (!(await acessoAConversa(banco, usuario, conversaId))) return false;
      const agora = agoraParaBanco();
      const r = await banco.executar("UPDATE core_conversamembro SET lido_em = ? WHERE conversa_id = ? AND usuario_id = ?", [agora, conversaId, usuario.id]);
      if (!r.alterados) await banco.inserir("core_conversamembro", { conversa_id: conversaId, usuario_id: usuario.id, lido_em: agora }, { retorno: null });
      hub.publicar(assuntoDoSino(usuario.id));
    },

    /**
     * Manda uma mensagem. `extra` = { tipo, arquivo, nome_arquivo, tamanho, ref_id }
     * (sem extra, e texto). Devolve o id, ou null se nao serve. Quem esta na
     * conversa recebe a mensagem em tempo real e atualiza sua contagem de nao lidas.
     */
    async enviar(usuario, conversa, textoBruto, extra = {}) {
      conversa = await acessoAConversa(banco, usuario, conversa?.id);
      if (!conversa || conversa.encerrado) return null; // acesso atual; encerrado: so leitura
      const tipo = TIPOS_DE_MENSAGEM.includes(extra.tipo) ? extra.tipo : "texto";
      const texto = String(textoBruto ?? "").replace(/\r\n?/g, "\n").trim();
      if ([...texto].length > MAX_TEXTO) return null;
      if (tipo === "texto" && !texto) return null;
      if (tipo === "figurinha" && !ehEmoji(texto)) return null;
      if (["imagem", "video", "arquivo"].includes(tipo) && !extra.arquivo) return null;
      if (["cartao", "trabalho", "quadro", "lista"].includes(tipo) && !extra.ref_id) return null;
      if (tipo === "cartao") {
        const acesso = await acessoPeloCartao(banco, usuario, extra.ref_id);
        if (!acesso || (extra.ref_edicao && !acesso.pode_editar)) return null;
      }
      if (tipo === "trabalho") {
        const filtro = filtroDeEquipe(await alcanceDaEquipe(banco, usuario), "p.equipe_id");
        const trabalho = await banco.um(`SELECT t.id FROM core_trabalho t LEFT JOIN core_projeto p ON p.id = t.projeto_id WHERE t.id = ? AND ${filtro.sql}`, [extra.ref_id, ...filtro.parametros]);
        if (!trabalho) return null;
      }

      // Responder (como no WhatsApp): só a uma mensagem desta mesma conversa.
      let respondeA = null;
      if (extra.responde_a) {
        const citada = await banco.um("SELECT id FROM core_mensagem WHERE id = ? AND conversa_id = ?", [extra.responde_a, conversa.id]);
        if (!citada) return null;
        respondeA = citada.id;
      }

      const agora = agoraParaBanco();
      const dados = {
        conversa_id: conversa.id, usuario_id: usuario.id, texto, criado_em: agora, tipo, responde_a: respondeA,
        arquivo: extra.arquivo ?? "", nome_arquivo: String(extra.nome_arquivo ?? "").slice(0, 160), tamanho: Number(extra.tamanho ?? 0), ref_id: extra.ref_id ?? null,
        ref_edicao: ["cartao", "quadro", "lista"].includes(tipo) && extra.ref_edicao ? 1 : 0,
      };
      const convidados = [];
      const id = ["quadro", "lista"].includes(tipo) ? await banco.transacao(async (tx) => {
        const a = await acessoParaCompartilhar(tx, usuario, tipo, extra.ref_id);
        const cv = await tx.um("SELECT tipo FROM core_conversa WHERE id = ?", [conversa.id]);
        if (!a || !cv) return null;
        if (cv.tipo === "direta") {
          const membros = await tx.consultar("SELECT u.id, u.is_active FROM core_conversamembro m JOIN auth_user u ON u.id = m.usuario_id WHERE m.conversa_id = ?", [conversa.id]);
          if (!membros.some((m) => m.id === usuario.id) || membros.length !== 2 || membros.some((m) => !m.is_active)) return null;
          const tabela = tipo === "quadro" ? "core_quadromembro" : "core_listamembro", coluna = tipo === "quadro" ? "quadro_id" : "lista_id";
          for (const membro of membros.filter((m) => m.id !== usuario.id)) {
            await tx.executar(`INSERT INTO ${tabela} (${coluna}, usuario_id, pode_editar) VALUES (?, ?, ?)
              ON CONFLICT (${coluna}, usuario_id) DO UPDATE SET pode_editar = CASE WHEN ${tabela}.pode_editar = 1 THEN 1 ELSE EXCLUDED.pode_editar END`, [extra.ref_id, membro.id, dados.ref_edicao]);
            convidados.push(membro.id);
          }
        }
        return tx.inserir("core_mensagem", dados);
      }) : await banco.inserir("core_mensagem", dados);
      if (!id) return null;
      await banco.executar("UPDATE core_conversa SET atualizado_em = ? WHERE id = ?", [agora, conversa.id]);
      await this.marcarLida(usuario, conversa.id);

      const autor = autorAtual() ?? usuario;
      const nome = autor.nome || autor.username;
      const resumo = {
        texto: texto.length > 70 ? `${texto.slice(0, 69)}…` : texto,
        figurinha: texto, imagem: "📷 foto", video: "🎬 vídeo", arquivo: `📎 ${extra.nome_arquivo || "arquivo"}`,
        cartao: "📌 compartilhou um cartão", trabalho: "📌 compartilhou um trabalho", quadro: "▦ compartilhou um quadro", lista: "▤ compartilhou uma lista",
      }[tipo];
      // A mesma novidade (mesmo id) vai para quem esta na conversa e para o canal de
      // cada destinatario: a tela nao a mostra duas vezes, e quem esta com a conversa
      // aberta (que silencia "conversa:<id>") nao a ve como aviso.
      const novidade = { id: randomUUID(), por: usuario.id, texto: `${nome}: ${resumo}`, silencio: assuntoDa(conversa.id), conversa: conversa.id };
      hub.publicar(assuntoDa(conversa.id), { novidade });
      const destinatarios = (await mencionaveisDaConversa(banco, conversa.id)).filter((c) => c.id !== usuario.id);
      hub.publicarVarios(destinatarios.map((c) => assuntoDaConta(c.id)), { novidade });
      hub.publicar(assuntoDaConta(usuario.id));
      // O celular de quem nao esta com o Zen Plus aberto (o service worker confere isso la).
      const tituloDoPush = conversa.tipo === "direta" ? nome : `${nome} · ${conversa.nome || "Geral"}`;
      enviarPush(destinatarios.map((c) => c.id), { titulo: tituloDoPush, texto: resumo, link: `/chat/${conversa.id}/`, tag: `conversa:${conversa.id}` });

      if (tipo === "cartao" && conversa.tipo === "direta") {
        avisarDemandasRecebidas(hub, await destinatariosDeDemandas(banco, { cartaoId: extra.ref_id }), extra.ref_id);
      }
      if (["quadro", "lista"].includes(tipo)) hub.publicarVarios([`${tipo}:${extra.ref_id}`, ...convidados.map((u) => `meus-quadros:${u}`)]);

      // O sino mostra apenas a contagem viva; mensagens e mencoes ficam no chat.
      return id;
    },

    /** Reage (ou tira a reacao) com um emoji. Devolve false se o emoji nao serve ou a mensagem nao existe. */
    async reagir(usuario, mensagemId, emoji) {
      const e = String(emoji ?? "").trim();
      if (!ehEmoji(e)) return false;
      const m = await banco.um("SELECT conversa_id FROM core_mensagem WHERE id = ?", [mensagemId]);
      if (!m || !(await acessoAConversa(banco, usuario, m.conversa_id))) return false;
      const ja = await banco.um("SELECT id FROM core_reacao WHERE mensagem_id = ? AND usuario_id = ? AND emoji = ?", [mensagemId, usuario.id, e]);
      if (ja) await banco.executar("DELETE FROM core_reacao WHERE id = ?", [ja.id]);
      else await banco.inserir("core_reacao", { mensagem_id: mensagemId, usuario_id: usuario.id, emoji: e }, { retorno: null });
      hub.publicar(assuntoDa(m.conversa_id));
      return true;
    },

    /** Apaga a propria mensagem, se ainda participa. Devolve o arquivo a apagar do disco ("" se nao havia), ou null. */
    async apagar(usuario, mensagemId) {
      const m = await banco.um("SELECT conversa_id, usuario_id, arquivo, tipo, ref_id FROM core_mensagem WHERE id = ?", [mensagemId]);
      if (!m) return null;
      if (m.usuario_id !== usuario?.id || !(await acessoAConversa(banco, usuario, m.conversa_id))) return null;
      const recebidas = m.tipo === "cartao" && m.ref_id ? await destinatariosDeDemandas(banco, { cartaoId: m.ref_id }) : [];
      await banco.executar("DELETE FROM core_reacao WHERE mensagem_id = ?", [mensagemId]);
      await banco.executar("DELETE FROM core_mensagem WHERE id = ?", [mensagemId]);
      hub.publicar(assuntoDa(m.conversa_id));
      await avisarListasDaConversa(banco, hub, m.conversa_id);
      avisarDemandasRecebidas(hub, recebidas, m.tipo === "cartao" ? m.ref_id : null);
      return m.arquivo ?? "";
    },

    /** Os arquivos de todas as mensagens de uma conversa (para apagar do disco se ela sumir). */
    async arquivosDe(conversaId) {
      return (await banco.consultar("SELECT arquivo FROM core_mensagem WHERE conversa_id = ? AND arquivo <> ''", [conversaId])).map((l) => l.arquivo);
    },
  };
}
