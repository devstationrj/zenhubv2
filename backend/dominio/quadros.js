// Os quadros das Demandas, no jeito do Trello: cada conta tem os seus quadros,
// cada quadro tem listas, cada lista tem cartoes. Um cartao e uma demanda
// (prazo, prioridade, concluida) ou uma anotacao (texto livre, cor de post-it).
//
// Quem pode o que num quadro esta em permissoes.js (dono, editor, leitor). Aqui
// mora o resto: ler, gravar e avisar.
//
// Avisar: toda gravacao avisa o assunto do quadro ("quadro:<id>"), o do cartao
// quando e um ("cartao:<id>") e o "meus-quadros:<conta>" de cada pessoa do
// quadro — e esse ultimo que atualiza a lista de quadros e a Visao geral dela.
// Quem pode acompanhar cada assunto quem confere e web/visoes/eventos.js: sem
// isso, qualquer conta assinaria "quadro:7" e leria nas frases do aviso o
// titulo dos cartoes de um quadro que nao e dela.

import { randomUUID } from "node:crypto";

import { autorAtual } from "./autor.js";
import { enriquecerCartoes, registrarAtividade } from "./cartoes.js";
import { avisarDemandasRecebidas, CARTOES_RECEBIDOS_NO_CHAT, destinatariosDeDemandas } from "./demandas-chat.js";
import { CORES_ANOTACAO, LISTAS_INICIAIS, PRIORIDADES, TIPOS_CARTAO, TIPOS_DEMANDA, rotuloDe } from "./modelos.js";
import { notificarDemanda } from "./notificacoes.js";
import { coresPersonalizadas, rotuloDaCor } from "./paleta.js";
import { papelNoQuadro, podeEditarNoQuadro, podeGerirQuadro } from "./permissoes.js";
import * as repositorio from "./repositorio.js";
import { agoraParaBanco, bancoParaDate, diferencaDias, hojeNoFuso, inicioDaSemana, instanteParaBanco, somarDias } from "./tempo.js";

const PRIORIDADE_ORDEM = "CASE c.prioridade WHEN 'alta' THEN 0 WHEN 'media' THEN 1 ELSE 2 END";
// Os quadros que esta conta enxerga: os dela e os que foram compartilhados com ela.
const QUADROS_DA_CONTA = "(q.dono_id = ? OR q.id IN (SELECT quadro_id FROM core_quadromembro WHERE usuario_id = ?))";

const cortar = (texto, n = 60) => (texto.length > n ? `${texto.slice(0, n - 1)}…` : texto);

/** "Thais" e mais legivel que "thais": a pessoa da equipe, senao o nome da conta, senao o login. */
export function nomeDaConta(l) {
  return l.pessoa || [l.first_name, l.last_name].filter(Boolean).join(" ").trim() || l.username || "";
}

/** "Matheus Passos" -> "MP", "Thais" -> "TH". */
function iniciais(nome) {
  const partes = String(nome ?? "").trim().split(/\s+/).filter((p) => /^\p{L}/u.test(p));
  if (!partes.length) return "";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

const CONTA_COM_NOME = `
  SELECT u.id, u.username, u.first_name, u.last_name, u.is_active, r.nome AS pessoa, r.foto
    FROM auth_user u LEFT JOIN core_responsavel r ON r.usuario_id = u.id`;

// ------------------------------------------------------------------ acesso

/**
 * O quadro e o papel desta conta nele, ou null se ela nao esta no quadro (ou
 * ele nao existe — para quem pergunta, as duas coisas sao iguais).
 */
export async function acessoAoQuadro(banco, usuario, quadroId) {
  if (!usuario || !quadroId) return null;
  const quadro = await banco.um("SELECT * FROM core_quadro WHERE id = ?", [quadroId]);
  if (!quadro) return null;
  const membro = quadro.dono_id === usuario.id
    ? null
    : await banco.um("SELECT * FROM core_quadromembro WHERE quadro_id = ? AND usuario_id = ?", [quadroId, usuario.id]);
  const papel = papelNoQuadro(usuario, quadro, membro);
  if (!papel) return null;
  return { quadro, papel, pode_editar: podeEditarNoQuadro(papel), pode_gerir: podeGerirQuadro(papel) };
}

export async function acessoPelaLista(banco, usuario, listaId) {
  const lista = listaId ? await banco.um("SELECT * FROM core_lista WHERE id = ?", [listaId]) : null;
  if (!lista) return null;
  const acesso = await acessoAoQuadro(banco, usuario, lista.quadro_id);
  if (acesso?.pode_editar || !usuario) return acesso ? { ...acesso, lista } : null;
  const membro = await banco.um("SELECT pode_editar FROM core_listamembro WHERE lista_id = ? AND usuario_id = ?", [listaId, usuario.id]);
  if (!membro || (acesso && !membro.pode_editar)) return acesso ? { ...acesso, lista } : null;
  const quadro = acesso?.quadro ?? await banco.um("SELECT * FROM core_quadro WHERE id = ?", [lista.quadro_id]);
  return { quadro, lista, papel: membro.pode_editar ? "editor" : "leitor", pode_editar: Boolean(membro.pode_editar), pode_gerir: false, lista_restrita: true };
}

export async function acessoPeloCartao(banco, usuario, cartaoId) {
  const cartao = cartaoId ? await banco.um("SELECT * FROM core_cartao WHERE id = ?", [cartaoId]) : null;
  if (!cartao) return null;
  const acesso = await acessoPelaLista(banco, usuario, cartao.lista_id);
  if (acesso?.pode_editar) return { ...acesso, cartao };
  if (!usuario) return null;
  const recebido = await banco.um(`SELECT id FROM core_cartao WHERE id = ? AND id IN (${CARTOES_RECEBIDOS_NO_CHAT})`, [cartaoId, usuario.id, usuario.id]);
  if (!recebido) return acesso ? { ...acesso, cartao } : null;
  const lista = await banco.um("SELECT * FROM core_lista WHERE id = ?", [cartao.lista_id]);
  const quadro = await banco.um("SELECT * FROM core_quadro WHERE id = ?", [lista.quadro_id]);
  const edicao = await banco.um(`SELECT MAX(m.ref_edicao) AS pode FROM core_mensagem m JOIN core_conversa cv ON cv.id = m.conversa_id JOIN core_conversamembro cm ON cm.conversa_id = cv.id WHERE m.tipo = 'cartao' AND m.ref_id = ? AND cv.tipo = 'direta' AND cm.usuario_id = ? AND m.usuario_id <> ?`, [cartaoId, usuario.id, usuario.id]);
  if (acesso && !edicao?.pode) return { ...acesso, cartao };
  return { cartao, lista, quadro, papel: edicao?.pode ? "editor" : "leitor", pode_editar: Boolean(edicao?.pode), pode_gerir: false, recebido_no_chat: true };
}

/** O assunto de tempo real e desta conta? (eventos.js pergunta antes de abrir o canal) */
export async function podeAcompanhar(banco, usuario, assunto) {
  const [tipo, numero] = assunto.split(":");
  const id = Number(numero);
  if (!Number.isInteger(id) || id <= 0) return false;
  if (tipo === "meus-quadros") return id === usuario.id;
  if (tipo === "quadro") return Boolean(await acessoAoQuadro(banco, usuario, id));
  if (tipo === "lista") return Boolean(await acessoPelaLista(banco, usuario, id));
  if (tipo === "cartao") return Boolean(await acessoPeloCartao(banco, usuario, id));
  return false;
}

/** Os assuntos que tem dono: os outros (agenda, visao...) qualquer conta logada acompanha. */
export const ehAssuntoDeQuadro = (assunto) => /^(quadro|lista|cartao|meus-quadros):/.test(assunto);

// ----------------------------------------------------------------- leitura

/** Os quadros da conta: os dela e os compartilhados com ela, com as contagens do cartao. */
export async function quadrosDaConta(banco, usuario, hoje) {
  const linhas = await banco.consultar(
    `SELECT q.*, du.username, du.first_name, du.last_name, dr.nome AS pessoa,
            m.pode_editar, COALESCE(mm.n, 0) AS n_membros
       FROM core_quadro q
       JOIN auth_user du ON du.id = q.dono_id
       LEFT JOIN core_responsavel dr ON dr.usuario_id = q.dono_id
       LEFT JOIN core_quadromembro m ON m.quadro_id = q.id AND m.usuario_id = ?
       LEFT JOIN core_quadroordem o ON o.quadro_id = q.id AND o.usuario_id = ?
       LEFT JOIN (SELECT quadro_id, COUNT(*) AS n FROM core_quadromembro GROUP BY quadro_id) mm ON mm.quadro_id = q.id
      WHERE ${QUADROS_DA_CONTA}
      ORDER BY CASE WHEN o.posicao IS NULL THEN 1 ELSE 0 END, o.posicao, q.criado_em, q.id`,
    [usuario.id, usuario.id, usuario.id, usuario.id],
  );
  // So os cartoes dos quadros desta conta: sem o filtro, cada abertura da tela (e cada
  // atualizacao em tempo real) somava os cartoes do banco inteiro para usar meia duzia.
  const ids = linhas.map((q) => q.id);
  const contagens = ids.length ? await banco.consultar(
    `SELECT l.quadro_id,
            SUM(CASE WHEN c.tipo = 'demanda' AND c.concluida = 0 THEN 1 ELSE 0 END) AS abertas,
            SUM(CASE WHEN c.tipo = 'demanda' AND c.concluida = 0 AND c.prazo < ? THEN 1 ELSE 0 END) AS atrasadas,
            SUM(CASE WHEN c.tipo = 'anotacao' THEN 1 ELSE 0 END) AS anotacoes
       FROM core_cartao c JOIN core_lista l ON l.id = c.lista_id
      WHERE c.arquivado = 0 AND l.arquivada = 0 AND l.quadro_id IN (${ids.map(() => "?").join(", ")})
      GROUP BY l.quadro_id`,
    [hoje, ...ids],
  ) : [];
  const porQuadro = new Map(contagens.map((c) => [c.quadro_id, c]));
  const quadros = linhas.map((q) => {
    const c = porQuadro.get(q.id) ?? {};
    const papel = q.dono_id === usuario.id ? "dono" : q.pode_editar ? "editor" : "leitor";
    return {
      id: q.id,
      nome: q.nome,
      descricao: q.descricao,
      cor: q.cor,
      capa: q.capa,
      papel,
      dono: nomeDaConta(q),
      n_membros: Number(q.n_membros),
      abertas: Number(c.abertas ?? 0),
      atrasadas: Number(c.atrasadas ?? 0),
      anotacoes: Number(c.anotacoes ?? 0),
    };
  });
  return {
    meus: quadros.filter((q) => q.papel === "dono"),
    compartilhados: quadros.filter((q) => q.papel !== "dono"),
  };
}

async function ordemDosQuadros(banco, usuario, grupo) {
  const filtro = grupo === "meus" ? "q.dono_id = ?" : "q.dono_id <> ? AND q.id IN (SELECT quadro_id FROM core_quadromembro WHERE usuario_id = ?)";
  const parametros = grupo === "meus" ? [usuario.id, usuario.id] : [usuario.id, usuario.id, usuario.id];
  return (await banco.consultar(`SELECT q.id FROM core_quadro q
    LEFT JOIN core_quadroordem o ON o.quadro_id = q.id AND o.usuario_id = ? WHERE ${filtro}
    ORDER BY CASE WHEN o.posicao IS NULL THEN 1 ELSE 0 END, o.posicao, q.criado_em, q.id`, parametros)).map((q) => q.id);
}

function decorarCartao(c, hoje) {
  const demanda = c.tipo === "demanda";
  const concluida = Boolean(c.concluida);
  const dias = demanda && c.prazo ? diferencaDias(hoje, c.prazo) : null;
  const autor = nomeDaConta(c);
  return {
    ...c,
    demanda,
    tipo_demanda: c.tipo_demanda || "geral",
    concluida,
    anexos: Number(c.anexos ?? 0),
    tipo_rotulo: rotuloDe(TIPOS_CARTAO, c.tipo),
    tipo_demanda_rotulo: rotuloDe(TIPOS_DEMANDA, c.tipo_demanda || "geral"),
    prioridade_rotulo: rotuloDe(PRIORIDADES, c.prioridade),
    cor_rotulo: rotuloDe(CORES_ANOTACAO, c.cor),
    dias_ate_prazo: dias,
    atrasada: dias !== null && dias < 0 && !concluida,
    criado_por_nome: autor,
    criado_por_iniciais: iniciais(autor),
  };
}

const CARTAO_COM_NOMES = `
  SELECT c.*, u.username, u.first_name, u.last_name, r.nome AS pessoa, an.anexos
    FROM core_cartao c
    LEFT JOIN (SELECT cartao_id, COUNT(*) AS anexos FROM (
      SELECT cartao_id FROM core_anexocartao UNION ALL SELECT cartao_id FROM core_cartaolink WHERE estado = 'pronto' AND tipo <> 'imagem'
    ) arquivos GROUP BY cartao_id) an ON an.cartao_id = c.id
    LEFT JOIN auth_user u ON u.id = c.criado_por_id
    LEFT JOIN core_responsavel r ON r.usuario_id = c.criado_por_id`;

/** As listas do quadro, na ordem, cada uma com os seus cartoes na ordem. */
export async function listasDoQuadro(banco, quadroId, hoje, { incluirArquivadas = false, listaId = null } = {}) {
  const parametros = listaId ? [quadroId, listaId] : [quadroId];
  const listas = await banco.consultar(`SELECT * FROM core_lista WHERE quadro_id = ?${listaId ? " AND id = ?" : ""}${incluirArquivadas ? "" : " AND arquivada = 0"} ORDER BY posicao, id`, parametros);
  const cartoes = (
    await banco.consultar(
      `${CARTAO_COM_NOMES} JOIN core_lista l ON l.id = c.lista_id WHERE l.quadro_id = ?${listaId ? " AND l.id = ?" : ""} ORDER BY c.posicao, c.id`,
      parametros,
    )
  ).map((c) => decorarCartao(c, hoje));
  const enriquecidos = await enriquecerCartoes(banco, cartoes);
  return listas.map((l, i) => ({
    ...l,
    primeira: i === 0,
    ultima: i === listas.length - 1,
    cartoes: enriquecidos.filter((c) => c.lista_id === l.id),
  }));
}

/** Quem esta no quadro: o dono primeiro, depois os membros pelo nome. */
export async function pessoasDoQuadro(banco, quadro) {
  const dono = await banco.um(`${CONTA_COM_NOME} WHERE u.id = ?`, [quadro.dono_id]);
  const membros = await banco.consultar(
    `SELECT m.id AS membro_id, m.pode_editar, u.id, u.username, u.first_name, u.last_name, r.nome AS pessoa, r.foto
       FROM core_quadromembro m JOIN auth_user u ON u.id = m.usuario_id
       LEFT JOIN core_responsavel r ON r.usuario_id = u.id
      WHERE m.quadro_id = ?`,
    [quadro.id],
  );
  const pessoa = (l, papel) => ({ ...l, nome: nomeDaConta(l), iniciais: iniciais(nomeDaConta(l)), papel, pode_editar: Boolean(l.pode_editar) });
  return [
    ...(dono ? [pessoa(dono, "dono")] : []),
    ...membros
      .map((m) => pessoa(m, m.pode_editar ? "editor" : "leitor"))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
  ];
}

/** As contas ativas que ainda nao estao no quadro: as que podem ser chamadas para ele. */
export async function contasParaChamar(banco, quadro) {
  const linhas = await banco.consultar(
    `${CONTA_COM_NOME}
      WHERE u.is_active = 1 AND u.id <> ?
        AND u.id NOT IN (SELECT usuario_id FROM core_quadromembro WHERE quadro_id = ?)`,
    [quadro.dono_id, quadro.id],
  );
  return linhas
    .map((l) => ({ valor: String(l.id), rotulo: nomeDaConta(l) === l.username ? l.username : `${nomeDaConta(l)} (${l.username})` }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

/** Equipes da propria conta, com as outras contas ativas que podem receber o quadro. */
export async function equipesParaCompartilhar(banco, usuarioId) {
  const equipes = await banco.consultar(
    `SELECT e.id, e.nome, e.cor FROM core_equipemembro m
       JOIN core_equipe e ON e.id = m.equipe_id
       JOIN core_responsavel r ON r.id = m.pessoa_id
      WHERE r.usuario_id = ? AND r.ativo = 1 ORDER BY e.nome`, [usuarioId],
  );
  if (!equipes.length) return [];
  const membros = await banco.consultar(
    `SELECT DISTINCT m.equipe_id, r.usuario_id FROM core_equipemembro m
       JOIN core_responsavel r ON r.id = m.pessoa_id AND r.ativo = 1
       JOIN auth_user u ON u.id = r.usuario_id AND u.is_active = 1
      WHERE m.equipe_id IN (${equipes.map(() => "?").join(",")}) AND u.id <> ?`,
    [...equipes.map((e) => e.id), usuarioId],
  );
  return equipes.map((e) => {
    const contas = membros.filter((m) => m.equipe_id === e.id).map((m) => m.usuario_id);
    return { ...e, contas, total: contas.length };
  });
}

/**
 * As listas em que esta conta pode pôr cartao, como [id, "Quadro · Lista", id do quadro]
 * — o seletor do formulario do cartao (o terceiro item so serve para escolher a lista inicial).
 */
export async function listasOndeEscrever(banco, usuario) {
  const linhas = await banco.consultar(
    `SELECT l.id, l.nome, q.id AS quadro_id, q.nome AS quadro FROM core_lista l JOIN core_quadro q ON q.id = l.quadro_id
      WHERE l.arquivada = 0 AND (q.dono_id = ? OR q.id IN (SELECT quadro_id FROM core_quadromembro WHERE usuario_id = ? AND pode_editar = 1)
        OR l.id IN (SELECT lista_id FROM core_listamembro WHERE usuario_id = ? AND pode_editar = 1))
      ORDER BY q.nome, q.id, l.posicao, l.id`,
    [usuario.id, usuario.id, usuario.id],
  );
  return linhas.map((l) => [String(l.id), `${l.quadro} · ${l.nome}`, l.quadro_id]);
}

export async function detalheDoCartao(banco, id, hoje) {
  const linha = await banco.um(
    `${CARTAO_COM_NOMES.replace("SELECT c.*,", "SELECT c.*, l.nome AS lista_nome,")}
       JOIN core_lista l ON l.id = c.lista_id WHERE c.id = ?`,
    [id],
  );
  if (!linha) return null;
  const cartao = (await enriquecerCartoes(banco, [decorarCartao(linha, hoje)]))[0];
  if (/^p\d+$/.test(cartao.cor)) cartao.cor_rotulo = rotuloDaCor(cartao.cor, await coresPersonalizadas(banco));
  return cartao;
}

/** O mesmo cartao, uma vez so, mesmo quando foi enviado em varias mensagens. */
export async function demandasRecebidasNoChat(banco, usuario, hoje) {
  const linhas = await banco.consultar(
    `${CARTAO_COM_NOMES.replace("SELECT c.*,", "SELECT c.*, q.nome AS quadro_nome, l.nome AS lista_nome,")}
       JOIN core_lista l ON l.id = c.lista_id JOIN core_quadro q ON q.id = l.quadro_id
      WHERE c.id IN (${CARTOES_RECEBIDOS_NO_CHAT})
      ORDER BY c.concluida, c.atualizado_em DESC, c.id DESC`,
    [usuario.id, usuario.id],
  );
  return linhas.map((c) => decorarCartao(c, hoje));
}

export async function listasCompartilhadas(banco, usuario) {
  return banco.consultar(`SELECT l.id, l.nome, l.arquivada, q.nome AS quadro_nome, q.cor, m.pode_editar
    FROM core_listamembro m JOIN core_lista l ON l.id = m.lista_id JOIN core_quadro q ON q.id = l.quadro_id
    WHERE m.usuario_id = ? AND NOT (${QUADROS_DA_CONTA}) ORDER BY q.nome, l.posicao, l.id`, [usuario.id, usuario.id, usuario.id]);
}

export async function membrosDaLista(banco, listaId) {
  return banco.consultar(`SELECT m.usuario_id AS id, m.pode_editar, u.username, r.nome AS pessoa
    FROM core_listamembro m JOIN auth_user u ON u.id = m.usuario_id LEFT JOIN core_responsavel r ON r.usuario_id = u.id
    WHERE m.lista_id = ? ORDER BY u.username`, [listaId]);
}

/** As imagens do cartao, na ordem em que chegaram; a capa vem marcada. */
export async function anexosDoCartao(banco, cartao) {
  const linhas = await banco.consultar(
    `SELECT a.id, a.arquivo, a.nome, a.criado_em, u.username, u.first_name, u.last_name, r.nome AS pessoa
       FROM core_anexocartao a
       LEFT JOIN auth_user u ON u.id = a.usuario_id
       LEFT JOIN core_responsavel r ON r.usuario_id = a.usuario_id
      WHERE a.cartao_id = ? ORDER BY a.id`,
    [cartao.id],
  );
  return linhas.map((a) => ({ ...a, quem: nomeDaConta(a), capa: a.arquivo === cartao.imagem }));
}

/**
 * Demandas na Visao geral: os quadros desta conta e os cartoes recebidos
 * individualmente pelo chat, sem incluir os outros cartoes de um quadro privado.
 */
export async function demandasNaVisao(banco, usuario, hoje, fuso, semanas = 8) {
  const daConta = `JOIN core_lista l ON l.id = c.lista_id JOIN core_quadro q ON q.id = l.quadro_id WHERE (${QUADROS_DA_CONTA} OR c.id IN (${CARTOES_RECEBIDOS_NO_CHAT}) OR l.id IN (SELECT lista_id FROM core_listamembro WHERE usuario_id = ?)) AND c.arquivado = 0 AND l.arquivada = 0`;
  const ids = [usuario.id, usuario.id, usuario.id, usuario.id, usuario.id];
  const contar = async (filtro, extra = []) =>
    Number((await banco.um(`SELECT COUNT(*) AS n FROM core_cartao c ${daConta} AND ${filtro}`, [...ids, ...extra])).n);
  const comQuadro = CARTAO_COM_NOMES.replace("SELECT c.*,", "SELECT c.*, q.nome AS quadro_nome, q.id AS quadro_id, q.cor AS quadro_cor, l.nome AS lista_nome,");

  const abertas = "c.tipo = 'demanda' AND c.concluida = 0";
  const atencao = (
    await banco.consultar(
      `${comQuadro} ${daConta} AND ${abertas} AND c.prazo IS NOT NULL AND c.prazo <= ?
        ORDER BY c.prazo, ${PRIORIDADE_ORDEM}, c.id LIMIT 7`,
      [...ids, somarDias(hoje, 3)],
    )
  ).map((c) => decorarCartao(c, hoje));
  const recentes = (
    await banco.consultar(`${comQuadro} ${daConta} ORDER BY c.atualizado_em DESC, c.id DESC LIMIT 6`, ids)
  ).map((c) => decorarCartao(c, hoje));

  // Cartoes criados por semana (domingo a sabado, no fuso da empresa; a atual incluida).
  const primeira = somarDias(inicioDaSemana(hoje), -7 * (semanas - 1));
  const porSemana = Array.from({ length: semanas }, (_, i) => ({ inicio: somarDias(primeira, i * 7), n: 0 }));
  const corte = instanteParaBanco(new Date(`${somarDias(primeira, -1)}T00:00:00Z`));
  for (const l of await banco.consultar(`SELECT c.criado_em FROM core_cartao c ${daConta} AND c.criado_em >= ?`, [...ids, corte])) {
    const quando = l.criado_em instanceof Date ? l.criado_em : bancoParaDate(l.criado_em);
    const semana = quando && porSemana.find((s) => s.inicio === inicioDaSemana(hojeNoFuso(fuso, quando)));
    if (semana) semana.n += 1;
  }

  return {
    abertas: await contar(abertas),
    atrasadas: await contar(`${abertas} AND c.prazo < ?`, [hoje]),
    vencem_logo: await contar(`${abertas} AND c.prazo >= ? AND c.prazo <= ?`, [hoje, somarDias(hoje, 3)]),
    anotacoes: await contar("c.tipo = 'anotacao'"),
    n_quadros: Number((await banco.um(`SELECT COUNT(*) AS n FROM core_quadro q WHERE ${QUADROS_DA_CONTA}`, [usuario.id, usuario.id])).n),
    atencao,
    recentes,
    por_semana: porSemana,
  };
}

// ---------------------------------------------------------------- gravacao

export function criarGravacoesDosQuadros({ banco, hub }) {
  /** As contas do quadro (dono e membros): quem tem a lista de quadros e a Visao geral para atualizar. */
  async function contasDoQuadro(quadroId) {
    const linhas = await banco.consultar(
      `SELECT dono_id AS id FROM core_quadro WHERE id = ?
       UNION SELECT usuario_id AS id FROM core_quadromembro WHERE quadro_id = ?`,
      [quadroId, quadroId],
    );
    return linhas.map((l) => l.id);
  }

  /**
   * Avisa quem acompanha o quadro. `frase` (opcional) vira o aviso no cantinho
   * da tela dos OUTROS ("Ana moveu “X” para Feito"); quem fez nao e avisado.
   */
  async function avisar(quadroId, { cartaoId = null, frase = null, contas = null, recebidas = null } = {}) {
    avisarDemandasRecebidas(hub, recebidas ?? await destinatariosDeDemandas(banco, { quadroId }));
    const listas = await banco.consultar("SELECT id FROM core_lista WHERE quadro_id = ?", [quadroId]);
    hub.publicarVarios(listas.map((l) => `lista:${l.id}`)); // sem frases de outras listas privadas
    const convidados = await banco.consultar("SELECT DISTINCT m.usuario_id FROM core_listamembro m JOIN core_lista l ON l.id = m.lista_id WHERE l.quadro_id = ?", [quadroId]);
    hub.publicarVarios(convidados.map((m) => `meus-quadros:${m.usuario_id}`));
    const assuntos = [`quadro:${quadroId}`];
    // Uma aba antiga pode continuar assinando o cartao depois de a mensagem
    // ser apagada. O sinal nao leva dados; a releitura confere o acesso atual.
    if (cartaoId) hub.publicar(`cartao:${cartaoId}`);
    for (const id of contas ?? (await contasDoQuadro(quadroId))) assuntos.push(`meus-quadros:${id}`);
    const autor = autorAtual();
    if (!frase || !autor) return hub.publicarVarios(assuntos);
    const texto = `${autor.nome || autor.username} ${frase}`;
    return hub.publicarVarios(assuntos, { novidade: { id: randomUUID(), por: autor.id, texto } });
  }
  const aspas = (titulo) => `“${cortar(String(titulo ?? ""))}”`;

  async function quadroDaLista(listaId) {
    return (await banco.um("SELECT quadro_id FROM core_lista WHERE id = ?", [listaId]))?.quadro_id ?? null;
  }
  async function proximaPosicao(tx, tabela, coluna, id) {
    const r = await tx.um(`SELECT MAX(posicao) AS p FROM ${tabela} WHERE ${coluna} = ?`, [id]);
    return r?.p === null || r?.p === undefined ? 0 : Number(r.p) + 1;
  }
  /** Os arquivos de imagem dos cartoes que vao sumir, para a rota apagar do disco depois. */
  async function imagensDe(filtro, parametros) {
    const linhas = await banco.consultar(
      `SELECT a.arquivo FROM core_anexocartao a JOIN core_cartao c ON c.id = a.cartao_id
         JOIN core_lista l ON l.id = c.lista_id WHERE ${filtro}`,
      parametros,
    );
    const midias = await banco.consultar(`SELECT a.arquivo FROM core_cartaolink a JOIN core_cartao c ON c.id = a.cartao_id
      JOIN core_lista l ON l.id = c.lista_id WHERE ${filtro} AND a.arquivo <> ''`, parametros);
    return [...new Set([...linhas, ...midias].map((l) => l.arquivo).filter(Boolean))];
  }
  // Apaga na mao, de baixo para cima: nao depender do ON DELETE CASCADE do banco
  // (o pg-mem dos testes, por exemplo, nem sempre o cumpre).
  async function apagarCartoes(tx, filtro, parametros) {
    const ids = (await tx.consultar(
      `SELECT c.id FROM core_cartao c JOIN core_lista l ON l.id = c.lista_id WHERE ${filtro}`, parametros,
    )).map((l) => l.id);
    for (const id of ids) {
      await tx.executar("DELETE FROM core_cartao_dependencia WHERE cartao_id=? OR requisito_id=?",[id,id]);
      for (const tabela of ["core_cartaoitem", "core_cartaocomentario", "core_cartaoatividade", "core_cartaolink"]) await tx.executar(`DELETE FROM ${tabela} WHERE cartao_id = ?`, [id]);
      await tx.executar("DELETE FROM core_anexocartao WHERE cartao_id = ?", [id]);
      await tx.executar("DELETE FROM core_cartao WHERE id = ?", [id]);
    }
  }

  return {
    avisar,

    async removerMembroLista(listaId, usuarioId) {
      const r = await banco.executar("DELETE FROM core_listamembro WHERE lista_id = ? AND usuario_id = ?", [listaId, usuarioId]);
      if (r.alterados) {
        hub.publicar(`lista:${listaId}`);
        hub.publicar(`meus-quadros:${usuarioId}`);
        await avisar(await quadroDaLista(listaId));
      }
      return r.alterados > 0;
    },

    /** Ordem pessoal: mover um quadro nunca reorganiza a tela de outra conta. */
    async ordenarQuadros(usuario, grupo, id, antes, anterior) {
      if (!["meus", "compartilhados"].includes(grupo) || !Array.isArray(anterior)) return false;
      const ok = await banco.transacao(async (tx) => {
        await tx.executar("UPDATE auth_user SET id = id WHERE id = ?", [usuario.id]);
        const ordem = await ordemDosQuadros(tx, usuario, grupo);
        if (!ordem.includes(id) || ordem.length !== anterior.length || !ordem.every((q, p) => q === anterior[p]) ||
            (antes !== null && (!ordem.includes(antes) || antes === id))) return false;
        ordem.splice(ordem.indexOf(id), 1);
        ordem.splice(antes === null ? ordem.length : ordem.indexOf(antes), 0, id);
        for (const [posicao, quadroId] of ordem.entries()) {
          await tx.executar(`INSERT INTO core_quadroordem (usuario_id, quadro_id, posicao) VALUES (?, ?, ?)
            ON CONFLICT (usuario_id, quadro_id) DO UPDATE SET posicao = EXCLUDED.posicao`, [usuario.id, quadroId, posicao]);
        }
        return true;
      });
      if (ok) hub.publicar(`meus-quadros:${usuario.id}`);
      return ok;
    },

    // ------------------------------------------------------------- quadro

    /** O quadro novo ja nasce com as listas de sempre. */
    async criarQuadro(usuario, nome, extras = {}) {
      const modelos={projeto:["Planejamento","Em execução","Revisão","Feito"],atendimento:["Recebido","Em atendimento","Aguardando retorno","Feito"],editorial:["Ideias","Produção","Revisão","Publicação","Feito"]};
      const listas=Object.hasOwn(modelos,extras.modelo)?modelos[extras.modelo]:LISTAS_INICIAIS;
      const id = await banco.transacao(async (tx) => {
        const quadroId = await repositorio.inserir(tx, "quadro", { nome, descricao: extras.descricao ?? "", cor: extras.cor || "azul", capa: extras.capa ?? "", dono: usuario.id });
        for (const [posicao, nomeDaLista] of listas.entries()) {
          await repositorio.inserir(tx, "lista", { nome: nomeDaLista, quadro: quadroId, posicao });
        }
        return quadroId;
      });
      await avisar(id, { contas: [usuario.id] });
      return id;
    },

    /** So a cor (o botao direito na lista de quadros); quem ve o quadro recebe o aviso de sempre. */
    async colorirQuadro(id, cor) {
      const r = await repositorio.atualizar(banco, "quadro", id, { cor });
      if (r.ok) await avisar(id);
      return r;
    },

    async renomearQuadro(id, nome, versao, extras = {}) {
      const r = await repositorio.atualizar(banco, "quadro", id, { nome, ...extras }, { versao });
      if (r.ok) await avisar(id, { frase: `renomeou o quadro para ${aspas(nome)}` });
      return r;
    },

    /** Apaga o quadro inteiro. Devolve os arquivos de imagem, para a rota apagar do disco. */
    async excluirQuadro(id) {
      const contas = await contasDoQuadro(id);
      const recebidas = await destinatariosDeDemandas(banco, { quadroId: id });
      const arquivos = await imagensDe("l.quadro_id = ?", [id]);
      const listas = await banco.consultar("SELECT id FROM core_lista WHERE quadro_id = ?", [id]);
      const capa = (await banco.um("SELECT capa FROM core_quadro WHERE id = ?", [id]))?.capa;
      if (capa) arquivos.push(capa);
      await banco.transacao(async (tx) => {
        await apagarCartoes(tx, "l.quadro_id = ?", [id]);
        for (const l of listas) await tx.executar("DELETE FROM core_listamembro WHERE lista_id = ?", [l.id]);
        await tx.executar("DELETE FROM core_lista WHERE quadro_id = ?", [id]);
        await tx.executar("DELETE FROM core_quadroordem WHERE quadro_id = ?", [id]);
        await tx.executar("DELETE FROM core_quadromembro WHERE quadro_id = ?", [id]);
        await tx.executar("DELETE FROM core_importacaotrello WHERE quadro_id = ?", [id]);
        await tx.executar("DELETE FROM core_quadro WHERE id = ?", [id]);
      });
      await avisar(id, { contas, recebidas });
      hub.publicarVarios(listas.map((l) => `lista:${l.id}`));
      return arquivos;
    },

    /** Chama (ou muda o papel de) uma conta no quadro. */
    async definirMembro(quadroId, usuarioId, podeEditar) {
      const existe = await banco.um("SELECT id FROM core_quadromembro WHERE quadro_id = ? AND usuario_id = ?", [quadroId, usuarioId]);
      if (existe) {
        await banco.executar("UPDATE core_quadromembro SET pode_editar = ? WHERE id = ?", [Number(podeEditar), existe.id]);
      } else {
        await banco.inserir("core_quadromembro", { quadro_id: quadroId, usuario_id: usuarioId, pode_editar: Number(podeEditar) });
      }
      await avisar(quadroId);
    },

    /** Compartilha com os membros atuais da propria equipe, preservando quem ja edita. */
    async compartilharComEquipe(quadroId, usuario, equipeId, podeEditar) {
      if (!usuario?.id || typeof podeEditar !== "boolean") return { ok: false };
      const resultado = await banco.transacao(async (tx) => {
        const quadro = await tx.um("SELECT dono_id FROM core_quadro WHERE id = ?", [quadroId]);
        if (!quadro || quadro.dono_id !== usuario.id) return { ok: false };
        const equipe = (await equipesParaCompartilhar(tx, usuario.id)).find((e) => e.id === equipeId);
        if (!equipe) return { ok: false };
        if (!equipe.total) return { ok: false, vazia: true };
        for (const conta of equipe.contas) {
          await tx.executar(
            `INSERT INTO core_quadromembro (quadro_id, usuario_id, pode_editar) VALUES (?, ?, ?)
             ON CONFLICT (quadro_id, usuario_id) DO UPDATE SET pode_editar =
               CASE WHEN core_quadromembro.pode_editar = 1 THEN 1 ELSE EXCLUDED.pode_editar END`,
            [quadroId, conta, Number(podeEditar)],
          );
        }
        return { ok: true, equipe: equipe.id, total: equipe.total };
      });
      if (resultado.ok) await avisar(quadroId);
      return resultado;
    },

    /** Tira a conta do quadro (o dono tirando alguem, ou a pessoa saindo). */
    async removerMembro(quadroId, usuarioId) {
      const r = await banco.executar("DELETE FROM core_quadromembro WHERE quadro_id = ? AND usuario_id = ?", [quadroId, usuarioId]);
      // Quem saiu tambem precisa ver o quadro sumir da lista dele.
      if (r.alterados) await avisar(quadroId, { contas: [...(await contasDoQuadro(quadroId)), usuarioId] });
      return r.alterados > 0;
    },

    // -------------------------------------------------------------- lista

    async criarLista(quadroId, nome, cor = "cinza") {
      const id = await banco.transacao(async (tx) =>
        repositorio.inserir(tx, "lista", { nome, cor, quadro: quadroId, posicao: await proximaPosicao(tx, "core_lista", "quadro_id", quadroId) }));
      await avisar(quadroId, { frase: `criou a lista ${aspas(nome)}` });
      return id;
    },

    async renomearLista(id, nome, versao, cor = "cinza") {
      const r = await repositorio.atualizar(banco, "lista", id, { nome, cor }, { versao });
      if (r.ok) await avisar(await quadroDaLista(id));
      return r;
    },

    /** Menu: troca com a vizinha. Arraste: insere antes de outra lista (null = fim). */
    async moverLista(id, destino) {
      const quadroId = await quadroDaLista(id);
      if (!quadroId) return false;
      const moveu = await banco.transacao(async (tx) => {
        // Serializa dois movimentos do mesmo quadro tambem no PostgreSQL.
        await tx.executar("UPDATE core_quadro SET id = id WHERE id = ?", [quadroId]);
        const listas = await tx.consultar("SELECT id, arquivada FROM core_lista WHERE quadro_id = ? ORDER BY posicao, id", [quadroId]);
        const arraste = destino !== null && typeof destino === "object";
        const visiveis = arraste && !destino.incluirArquivadas ? listas.filter((l) => !l.arquivada) : listas;
        const ordem = visiveis.map((l) => l.id);
        const i = ordem.indexOf(id);
        if (i < 0) return false;
        if (arraste) {
          // A tela manda a ordem que viu. Mudanca concorrente pede uma releitura,
          // sem gravar uma ordem antiga por cima da nova ou aceitar lista alheia.
          if (!Array.isArray(destino.ordem) || destino.ordem.length !== ordem.length ||
              !ordem.every((listaId, p) => listaId === destino.ordem[p])) return false;
          if (destino.antes !== null && (!ordem.includes(destino.antes) || destino.antes === id)) return false;
          ordem.splice(i, 1);
          ordem.splice(destino.antes === null ? ordem.length : ordem.indexOf(destino.antes), 0, id);
        } else {
          const j = destino === "esquerda" ? i - 1 : destino === "direita" ? i + 1 : -1;
          if (j < 0 || j >= ordem.length) return false;
          [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
        }
        // As arquivadas que nao estavam na tela conservam seus lugares.
        let p = 0;
        const nova = listas.map((l) => visiveis.includes(l) ? ordem[p++] : l.id);
        if (nova.every((listaId, posicao) => listaId === listas[posicao].id)) return true;
        for (const [posicao, listaId] of nova.entries()) {
          await tx.executar("UPDATE core_lista SET posicao = ? WHERE id = ?", [posicao, listaId]);
        }
        return true;
      });
      if (moveu) await avisar(quadroId);
      return moveu;
    },

    /** Apaga a lista com os cartoes dela. Devolve os arquivos de imagem. */
    async excluirLista(id) {
      const quadroId = await quadroDaLista(id);
      const recebidas = await destinatariosDeDemandas(banco, { listaId: id });
      const lista = await banco.um("SELECT nome FROM core_lista WHERE id = ?", [id]);
      const arquivos = await imagensDe("l.id = ?", [id]);
      await banco.transacao(async (tx) => {
        await apagarCartoes(tx, "l.id = ?", [id]);
        await tx.executar("DELETE FROM core_listamembro WHERE lista_id = ?", [id]);
        await tx.executar("DELETE FROM core_lista WHERE id = ?", [id]);
      });
      if (quadroId) await avisar(quadroId, { recebidas, frase: `apagou a lista ${aspas(lista?.nome)}` });
      hub.publicar(`lista:${id}`);
      return arquivos;
    },

    // ------------------------------------------------------------- cartao

    /** O cartao novo entra no fim da lista. `valores` ja vem validado (com `lista`). */
    /** Cria o cartao NO TOPO da lista (26/10/2026): os outros descem um lugar. */
    async criarCartao(valores, usuario) {
      const id = await banco.transacao(async (tx) => {
        await tx.executar("UPDATE core_cartao SET posicao = posicao + 1 WHERE lista_id = ?", [valores.lista]);
        return repositorio.inserir(tx, "cartao", { ...valores, criado_por: usuario.id, imagem: "", posicao: 0 });
      });
      const tipo = valores.tipo === "anotacao" ? "a anotação" : "a demanda";
      await registrarAtividade(banco, id, "criou o cartão", usuario.id);
      await avisar(await quadroDaLista(valores.lista), { cartaoId: id, frase: `criou ${tipo} ${aspas(valores.titulo)}` });
      // O sino (e o celular) de quem acompanha: o dono do quadro, se foi outra pessoa que criou.
      if (valores.tipo !== "separador") await notificarDemanda(banco, hub, { cartaoId: id, autor: autorAtual() ?? usuario, frase: `criou ${tipo} ${aspas(valores.titulo)}` });
      return id;
    },

    /** Salva o formulario do cartao (com a trava da versao). Mudou de lista: vai para o fim da nova. */
    async atualizarCartao(id, valores, versao) {
      const antes = await banco.um("SELECT lista_id, prazo FROM core_cartao WHERE id = ?", [id]);
      const extra = {};
      if (antes && valores.lista && Number(valores.lista) !== antes.lista_id) {
        extra.posicao = await proximaPosicao(banco, "core_cartao", "lista_id", valores.lista);
      }
      const r = await repositorio.atualizar(banco, "cartao", id, { ...valores, ...extra }, { versao });
      if (r.ok) {
        await registrarAtividade(banco, id, "atualizou as informações do cartão");
        await avisar(await quadroDaLista(valores.lista ?? antes?.lista_id), { cartaoId: id, frase: `alterou ${aspas(valores.titulo)}` });
        // Mudou o prazo: quem acompanha fica sabendo (as outras edicoes nao avisam).
        const prazoNovo = valores.prazo ? String(valores.prazo).slice(0, 10) : "";
        const prazoAntigo = antes?.prazo ? String(antes.prazo).slice(0, 10) : "";
        if (prazoNovo !== prazoAntigo) {
          const [a, m, d] = prazoNovo.split("-");
          await notificarDemanda(banco, hub, { cartaoId: id, autor: autorAtual(), frase: prazoNovo ? `mudou o prazo de ${aspas(valores.titulo)} para ${d}/${m}/${a}` : `tirou o prazo de ${aspas(valores.titulo)}` });
        }
      }
      return r;
    },

    /**
     * Arrastar: leva o cartao para `paraLista`, antes do cartao `antes` (ou no
     * fim). So anda se ele ainda estiver na lista `de` que a pessoa viu — se
     * outra pessoa ja o levou, devolve false e a tela mostra onde ele esta.
     * As listas sao do mesmo quadro: quem confere e a rota.
     */
    async moverCartao(id, de, paraLista, antes = null) {
      const r = await banco.transacao(async (tx) => {
        const cartao = await tx.um("SELECT lista_id, titulo FROM core_cartao WHERE id = ?", [id]);
        if (!cartao || cartao.lista_id !== de) return null;
        const ordem = (await tx.consultar(
          "SELECT id FROM core_cartao WHERE lista_id = ? AND id <> ? ORDER BY posicao, id", [paraLista, id],
        )).map((l) => l.id);
        const i = antes ? ordem.indexOf(antes) : -1;
        ordem.splice(i < 0 ? ordem.length : i, 0, id);
        if (paraLista !== de) {
          await tx.executar("UPDATE core_cartao SET lista_id = ?, atualizado_em = ? WHERE id = ?", [paraLista, agoraParaBanco(), id]);
        }
        for (const [posicao, cartaoId] of ordem.entries()) {
          await tx.executar("UPDATE core_cartao SET posicao = ? WHERE id = ?", [posicao, cartaoId]);
        }
        return cartao;
      });
      if (!r) return false;
      const lista = await banco.um("SELECT nome, quadro_id FROM core_lista WHERE id = ?", [paraLista]);
      await registrarAtividade(banco, id, `moveu o cartão para ${lista.nome}`);
      await avisar(lista.quadro_id, {
        cartaoId: id,
        frase: paraLista !== de ? `moveu ${aspas(r.titulo)} para ${lista.nome}` : null,
      });
      return true;
    },

    /**
     * Marca (ou desmarca) a demanda como concluida. Ao concluir, com `mover` (o
     * padrao), ela vai direto para o topo da lista "Feito" do quadro (26/10/2026)
     * — a lista com esse nome, ou a ultima. Reabrir nao a tira de la.
     */
    async alternarConcluida(id, { mover = true } = {}) {
      const cartao = await banco.um("SELECT lista_id, titulo, concluida FROM core_cartao WHERE id = ? AND tipo = 'demanda'", [id]);
      if (!cartao) return false;
      const agora = cartao.concluida ? 0 : 1;
      await banco.executar("UPDATE core_cartao SET concluida = ?, atualizado_em = ? WHERE id = ?", [agora, agoraParaBanco(), id]);
      await registrarAtividade(banco, id, agora ? "concluiu a demanda" : "reabriu a demanda");
      if (agora && mover) {
        const quadroId = await quadroDaLista(cartao.lista_id);
        const listas = await banco.consultar("SELECT id, nome FROM core_lista WHERE quadro_id = ? AND arquivada = 0 ORDER BY posicao, id", [quadroId]);
        const feito = listas.find((l) => /^feito[s]?$|^conclu[ií]d[ao]s?$|^done$/i.test(String(l.nome).trim())) ?? listas.at(-1);
        if (feito && feito.id !== cartao.lista_id) {
          const primeiro = await banco.um("SELECT id FROM core_cartao WHERE lista_id = ? ORDER BY posicao, id LIMIT 1", [feito.id]);
          await this.moverCartao(id, cartao.lista_id, feito.id, primeiro?.id ?? null);
        }
      }
      await avisar(await quadroDaLista(cartao.lista_id), {
        cartaoId: id,
        frase: `${agora ? "concluiu" : "reabriu"} ${aspas(cartao.titulo)}`,
      });
      await notificarDemanda(banco, hub, { cartaoId: id, autor: autorAtual(), frase: `${agora ? "concluiu" : "reabriu"} ${aspas(cartao.titulo)}` });
      return true;
    },

    /** Apaga o cartao. Devolve os arquivos de imagem. */
    async excluirCartao(id) {
      const cartao = await banco.um("SELECT lista_id, titulo FROM core_cartao WHERE id = ?", [id]);
      if (!cartao) return [];
      const recebidas = await destinatariosDeDemandas(banco, { cartaoId: id });
      const arquivos = await imagensDe("c.id = ?", [id]);
      await banco.transacao(async (tx) => apagarCartoes(tx, "c.id = ?", [id]));
      await avisar(await quadroDaLista(cartao.lista_id), { cartaoId: id, recebidas, frase: `apagou ${aspas(cartao.titulo)}` });
      return arquivos;
    },
  };
}
