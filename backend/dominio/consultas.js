// O que cada tela le do banco.
//
// Funcoes puras de leitura: recebem o banco e o "hoje" (nunca o relogio),
// devolvem objetos prontos para o template. Nenhuma grava.
//
// Ordem: sempre pelo significado, nunca pelo texto. Ordenar "prioridade" em
// ordem alfabetica poe "media" antes de "alta"; por isso os CASE abaixo.
// Datas vazias vao para o fim ((coluna IS NULL) primeiro).

import { clausulaEscape, escaparLike } from "../banco/sql.js";
import {
  CANAIS, ETAPAS, PRIORIDADES, STATUS_INFLUENCIADOR, STATUS_PROJETO, TIPOS_AGENDA,
  TIPOS_ARQUIVO, rotuloDe,
} from "./modelos.js";
import {
  bancoParaDate, diferencaDias, hojeNoFuso, inicioDaSemana, instanteParaBanco, minutosDesde, somarDias,
} from "./tempo.js";

const PRIORIDADE_ORDEM = "CASE d.prioridade WHEN 'alta' THEN 0 WHEN 'media' THEN 1 ELSE 2 END";
const ID = /^\d{1,15}$/;

// ------------------------------------------------------------------ decoracao

function decorarDemanda(linha, hoje) {
  const dias = linha.prazo ? diferencaDias(hoje, linha.prazo) : null;
  return {
    ...linha,
    canal_rotulo: rotuloDe(CANAIS, linha.canal),
    anexos: Number(linha.anexos ?? 0),
    etapa_rotulo: rotuloDe(ETAPAS, linha.etapa),
    prioridade_rotulo: rotuloDe(PRIORIDADES, linha.prioridade),
    dias_ate_prazo: dias,
    atrasada: dias !== null && dias < 0 && linha.etapa !== "publicado",
    responsavel_iniciais: iniciais(linha.responsavel),
  };
}

function decorarItem(linha) {
  return {
    ...linha,
    tipo_rotulo: rotuloDe(TIPOS_AGENDA, linha.tipo),
    canal_rotulo: rotuloDe(CANAIS, linha.canal),
    anexos: Number(linha.anexos ?? 0),
    responsavel_iniciais: iniciais(linha.responsavel),
  };
}

/** "Matheus Passos" -> "MP", "Thais" -> "TH": a bolinha do responsavel no cartao. */
function iniciais(nome) {
  const partes = String(nome ?? "").trim().split(/\s+/).filter((p) => /^\p{L}/u.test(p));
  if (!partes.length) return "";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

const DEMANDA_COM_NOMES = `
  SELECT d.*, r.nome AS responsavel, p.nome AS projeto, an.anexos
    FROM core_demanda d
    LEFT JOIN (SELECT demanda_id, COUNT(*) AS anexos FROM core_anexo GROUP BY demanda_id) an ON an.demanda_id = d.id
    LEFT JOIN core_responsavel r ON r.id = d.responsavel_id
    LEFT JOIN core_projeto p ON p.id = d.projeto_id`;

const ITEM_COM_NOMES = `
  SELECT i.*, r.nome AS responsavel, an.anexos
    FROM core_itemagenda i
    LEFT JOIN (SELECT item_id, COUNT(*) AS anexos FROM core_anexoagenda GROUP BY item_id) an ON an.item_id = i.id
    LEFT JOIN core_responsavel r ON r.id = i.responsavel_id`;

// ---------------------------------------------------------------------- visao

/** Os cinco numeros do topo da visao geral. */
export async function numerosDaVisao(banco, hoje) {
  const contar = async (sql, parametros = []) => (await banco.um(sql, parametros)).n;
  const inicio = inicioDaSemana(hoje);
  return {
    total_abertas: await contar("SELECT COUNT(*) AS n FROM core_demanda WHERE etapa <> 'publicado'"),
    em_aprovacao: await contar("SELECT COUNT(*) AS n FROM core_demanda WHERE etapa = 'aprovacao'"),
    atrasadas: await contar(
      "SELECT COUNT(*) AS n FROM core_demanda WHERE etapa <> 'publicado' AND prazo < ?",
      [hoje],
    ),
    projetos_ativos: await contar("SELECT COUNT(*) AS n FROM core_projeto WHERE status = 'andamento'"),
    // Da semana, e so dela: o antigo "a partir de domingo" contava tambem todas
    // as publicacoes das semanas seguintes.
    publicacoes_semana: await contar(
      "SELECT COUNT(*) AS n FROM core_itemagenda WHERE tipo = 'publicacao' AND data >= ? AND data <= ?",
      [inicio, somarDias(inicio, 6)],
    ),
  };
}

export async function visaoGeral(banco, hoje) {
  const atencao = (
    await banco.consultar(
      `${DEMANDA_COM_NOMES}
        WHERE d.etapa <> 'publicado' AND d.prazo IS NOT NULL AND d.prazo <= ?
        ORDER BY d.prazo, ${PRIORIDADE_ORDEM}, d.id
        LIMIT 7`,
      [somarDias(hoje, 3)],
    )
  ).map((l) => decorarDemanda(l, hoje));

  const contagem = Object.fromEntries(
    (await banco.consultar("SELECT etapa, COUNT(*) AS n FROM core_demanda GROUP BY etapa")).map((l) => [l.etapa, l.n]),
  );
  const maximo = Math.max(0, ...Object.values(contagem)) || 1;
  const funil = ETAPAS.map(([valor, rotulo]) => ({
    etapa: rotulo,
    n: contagem[valor] ?? 0,
    largura: Math.round(((contagem[valor] ?? 0) / maximo) * 100),
  }));

  const hoje_agenda = (
    await banco.consultar(
      `SELECT i.*, r.nome AS responsavel FROM core_itemagenda i
         LEFT JOIN core_responsavel r ON r.id = i.responsavel_id
        WHERE i.data = ? ORDER BY (i.hora IS NULL), i.hora, i.id`,
      [hoje],
    )
  ).map(decorarItem);

  const projetos = await banco.consultar(
    `SELECT p.*, r.nome AS responsavel FROM core_projeto p
       LEFT JOIN core_responsavel r ON r.id = p.responsavel_id
      WHERE p.status = 'andamento' ORDER BY (p.prazo IS NULL), p.prazo, p.nome LIMIT 5`,
  );

  // As ultimas que alguem mexeu: e o "o que esta acontecendo" do quadro.
  const recentes = (
    await banco.consultar(`${DEMANDA_COM_NOMES} ORDER BY d.atualizado_em DESC, d.id DESC LIMIT 6`)
  ).map((l) => decorarDemanda(l, hoje));

  return { ...(await numerosDaVisao(banco, hoje)), atencao, funil, hoje_agenda, projetos, recentes };
}

/**
 * Quantas demandas foram criadas em cada uma das ultimas `semanas` semanas
 * (domingo a sabado, no fuso da empresa; a atual incluida). Semana sem demanda
 * entra com zero.
 */
export async function demandasPorSemana(banco, hoje, fuso, semanas = 8) {
  const primeira = somarDias(inicioDaSemana(hoje), -7 * (semanas - 1));
  const lista = Array.from({ length: semanas }, (_, i) => ({ inicio: somarDias(primeira, i * 7), n: 0 }));
  // Um dia de folga no corte: criado_em e UTC, a semana e contada no fuso da empresa.
  const corte = instanteParaBanco(new Date(`${somarDias(primeira, -1)}T00:00:00Z`));
  const linhas = await banco.consultar("SELECT criado_em FROM core_demanda WHERE criado_em >= ?", [corte]);
  for (const l of linhas) {
    const quando = l.criado_em instanceof Date ? l.criado_em : bancoParaDate(l.criado_em);
    if (!quando) continue;
    const semana = lista.find((s) => s.inicio === inicioDaSemana(hojeNoFuso(fuso, quando)));
    if (semana) semana.n += 1;
  }
  return lista;
}

// --------------------------------------------------------------------- agenda

/** "?semana=" chegou como texto qualquer: so numero razoavel vale (10 anos para cada lado). */
export function deslocamentoDeSemana(bruto) {
  const t = String(bruto ?? "").trim();
  if (!/^-?\d{1,4}$/.test(t)) return 0;
  const n = Number(t);
  return Math.abs(n) <= 520 ? n : 0;
}

export async function semanaDaAgenda(banco, hoje, deslocamentoBruto) {
  const deslocamento = deslocamentoDeSemana(deslocamentoBruto);
  const inicio = somarDias(inicioDaSemana(hoje), deslocamento * 7);
  const fim = somarDias(inicio, 6);

  const itens = (
    await banco.consultar(
      `${ITEM_COM_NOMES}
        WHERE i.data >= ? AND i.data <= ? ORDER BY i.data, (i.hora IS NULL), i.hora, i.id`,
      [inicio, fim],
    )
  ).map(decorarItem);

  const dias = Array.from({ length: 7 }, (_, i) => {
    const data = somarDias(inicio, i);
    return { data, hoje: data === hoje, itens: itens.filter((x) => x.data === data) };
  });

  return {
    dias, inicio, fim, deslocamento,
    semana_anterior: deslocamento - 1,
    semana_proxima: deslocamento + 1,
  };
}

/** Um item da agenda, com os nomes — para a tela do item. */
export async function detalheDoItem(banco, id) {
  const linha = await banco.um(`${ITEM_COM_NOMES} WHERE i.id = ?`, [id]);
  return linha ? decorarItem(linha) : null;
}

/** As imagens do item, a capa marcada. */
export async function anexosDoItem(banco, item) {
  return anexosDe(banco, "core_anexoagenda", "item_id", item);
}

// ------------------------------------------------------------------- demandas

/**
 * O quadro. `filtros` = { canal, q, quem } como chegaram na URL; `eu` = a pessoa
 * da equipe ligada a quem esta logado (ou null).
 */
export async function quadroDeDemandas(banco, filtros, eu, hoje) {
  const onde = [];
  const parametros = [];
  const canal = String(filtros.canal ?? "");
  const busca = String(filtros.q ?? "").slice(0, 200);
  const quem = String(filtros.quem ?? "");

  if (canal) {
    onde.push("d.canal = ?");
    parametros.push(canal);
  }
  if (busca) {
    const padrao = `%${escaparLike(busca.toLowerCase())}%`;
    const escape = clausulaEscape(banco.dialeto);
    onde.push(`(LOWER(d.titulo) LIKE ?${escape} OR LOWER(d.observacoes) LIKE ?${escape})`);
    parametros.push(padrao, padrao);
  }
  // "minhas" e um atalho para o filtro por pessoa: um caminho so, a tela decide como oferecer.
  if (quem === "minhas" && eu) {
    onde.push("d.responsavel_id = ?");
    parametros.push(eu.id);
  } else if (quem === "ninguem") {
    onde.push("d.responsavel_id IS NULL");
  } else if (ID.test(quem)) {
    onde.push("d.responsavel_id = ?");
    parametros.push(Number(quem));
  }

  const linhas = (
    await banco.consultar(
      `${DEMANDA_COM_NOMES}
        ${onde.length ? `WHERE ${onde.join(" AND ")}` : ""}
        ORDER BY (d.prazo IS NULL), d.prazo, ${PRIORIDADE_ORDEM}, d.id`,
      parametros,
    )
  ).map((l) => decorarDemanda(l, hoje));

  const colunas = ETAPAS.map(([chave, nome]) => ({
    chave, nome, itens: linhas.filter((d) => d.etapa === chave),
  }));

  const pessoas = await banco.consultar("SELECT id, nome FROM core_responsavel WHERE ativo = 1 ORDER BY nome");
  return { colunas, pessoas, canal, busca, quem, algum_filtro: Boolean(canal || busca || quem) };
}

export async function detalheDaDemanda(banco, id, hoje) {
  const linha = await banco.um(`${DEMANDA_COM_NOMES} WHERE d.id = ?`, [id]);
  if (!linha) return null;
  return decorarDemanda(linha, hoje);
}

/** As imagens da demanda, na ordem em que chegaram; a capa vem marcada. */
export async function anexosDaDemanda(banco, demanda) {
  return anexosDe(banco, "core_anexo", "demanda_id", demanda);
}

// `tabela` e `coluna` vem sempre deste arquivo, nunca de fora.
async function anexosDe(banco, tabela, coluna, dono) {
  const linhas = await banco.consultar(
    `SELECT a.id, a.arquivo, a.nome, a.criado_em, u.username, r.nome AS pessoa FROM ${tabela} a
       LEFT JOIN auth_user u ON u.id = a.usuario_id
       LEFT JOIN core_responsavel r ON r.usuario_id = a.usuario_id
      WHERE a.${coluna} = ? ORDER BY a.id`,
    [dono.id],
  );
  return linhas.map((a) => ({ ...a, quem: a.pessoa || a.username || "", capa: a.arquivo === dono.imagem }));
}

/** A linha do tempo: conversa e mudancas juntas, da mais nova para a mais antiga. */
export async function historicoDaDemanda(banco, demandaId) {
  const linhas = await banco.consultar(
    `SELECT m.*, u.username, u.first_name, u.last_name, r.nome AS pessoa FROM core_movimento m
       LEFT JOIN auth_user u ON u.id = m.usuario_id
       LEFT JOIN core_responsavel r ON r.usuario_id = m.usuario_id
      WHERE m.demanda_id = ? ORDER BY m.criado_em DESC, m.id DESC LIMIT 50`,
    [demandaId],
  );
  return linhas.map((m) => ({
    ...m,
    // "Thais" e mais legivel que "thais": o nome da pessoa da equipe, quando a
    // conta esta ligada a alguem; senao o nome da conta; senao o login.
    quem: m.usuario_id
      ? m.pessoa || [m.first_name, m.last_name].filter(Boolean).join(" ") || m.username
      : "o sistema",
  }));
}

/** A pessoa da equipe ligada a esta conta, ou null. Sem ela o atalho "minhas" nao aparece. */
export function minhaPessoa(usuario) {
  return usuario?.responsavel ?? null;
}

// ------------------------------------------------------------------- projetos

export async function projetosEArquivos(banco) {
  const projetos = (
    await banco.consultar(
      `SELECT p.*, r.nome AS responsavel FROM core_projeto p
         LEFT JOIN core_responsavel r ON r.id = p.responsavel_id
        ORDER BY CASE p.status WHEN 'andamento' THEN 0 WHEN 'planejamento' THEN 1 WHEN 'pausado' THEN 2 ELSE 3 END,
                 (p.prazo IS NULL), p.prazo, p.nome`,
    )
  ).map((p) => ({ ...p, status_rotulo: rotuloDe(STATUS_PROJETO, p.status) }));

  const arquivos = (
    await banco.consultar(
      `SELECT a.*, p.nome AS projeto FROM core_arquivo a
         LEFT JOIN core_projeto p ON p.id = a.projeto_id
        ORDER BY a.tipo, a.nome`,
    )
  ).map((a) => ({ ...a, tipo_rotulo: rotuloDe(TIPOS_ARQUIVO, a.tipo) }));

  return { projetos, arquivos };
}

// --------------------------------------------------------------------- canais

/** Um cartao por canal: o mes mais recente e a variacao de leads contra o anterior. */
export async function cartoesDeCanal(banco, agora = new Date()) {
  const linhas = await banco.consultar("SELECT * FROM core_metrica ORDER BY canal, periodo");
  const porCanal = new Map();
  for (const m of linhas) {
    if (!porCanal.has(m.canal)) porCanal.set(m.canal, []);
    porCanal.get(m.canal).push(m);
  }

  return [...porCanal.values()].map((serie) => {
    const atual = serie[serie.length - 1];
    const anterior = serie.length > 1 ? serie[serie.length - 2] : null;
    const variacao = anterior?.leads ? Math.round(((atual.leads - anterior.leads) / anterior.leads) * 100) : null;
    return {
      chave: atual.canal,
      canal: rotuloDe(CANAIS, atual.canal),
      atual: { ...atual, custo_por_lead: atual.leads ? atual.investimento / atual.leads : null },
      variacao,
      // Quem ve o numero precisa saber de quando ele e. Sem isso, um valor velho
      // por falha de API passa por atual.
      automatica: atual.origem !== "manual",
      minutos: minutosDesde(atual.atualizado_em, agora),
    };
  });
}

/** Todos os lancamentos e a serie do grafico de leads (filtrada por canal). */
export async function metricasEGrafico(banco, canal) {
  const metricas = (
    await banco.consultar("SELECT * FROM core_metrica ORDER BY periodo DESC, canal")
  ).map((m) => ({ ...m, canal_rotulo: rotuloDe(CANAIS, m.canal) }));

  const serie = metricas
    .filter((m) => !canal || m.canal === canal)
    .sort((a, b) => (a.periodo < b.periodo ? -1 : a.periodo > b.periodo ? 1 : a.canal < b.canal ? -1 : 1));
  const maximo = Math.max(1, ...serie.map((m) => m.leads));

  return { metricas, serie: serie.map((m) => ({ m, altura: Math.round((m.leads / maximo) * 100) })) };
}

/**
 * Os ultimos `meses` meses (o atual incluido), somando todos os canais: leads,
 * investimento e custo por lead de cada mes. Mes sem numero entra com zero —
 * a montanha nao pode pular o buraco e fingir continuidade.
 */
export async function metricasPorMes(banco, hoje, meses = 12, canal = null) {
  const [ano, mes] = hoje.split("-").map(Number);
  const lista = Array.from({ length: meses }, (_, i) => {
    const d = new Date(Date.UTC(ano, mes - 1 - (meses - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
  });
  const linhas = await banco.consultar(
    `SELECT periodo, SUM(leads) AS leads, SUM(investimento) AS investimento, SUM(alcance) AS alcance
       FROM core_metrica WHERE periodo >= ?${canal ? " AND canal = ?" : ""} GROUP BY periodo`,
    canal ? [lista[0], canal] : [lista[0]],
  );
  const porMes = new Map(linhas.map((l) => [String(l.periodo).slice(0, 10), l]));
  return lista.map((periodo) => {
    const l = porMes.get(periodo);
    const leads = Number(l?.leads ?? 0);
    const investimento = Number(l?.investimento ?? 0);
    return { periodo, leads, investimento, alcance: Number(l?.alcance ?? 0), custo_por_lead: leads ? investimento / leads : 0 };
  });
}

// --------------------------------------------------------------- listas simples

export async function influenciadores(banco) {
  return (
    await banco.consultar(
      `SELECT * FROM core_influenciador
        ORDER BY CASE status WHEN 'ativo' THEN 0 WHEN 'negociacao' THEN 1 WHEN 'prospeccao' THEN 2
                             WHEN 'pausado' THEN 3 ELSE 4 END, nome`,
    )
  ).map((i) => ({
    ...i,
    status_rotulo: rotuloDe(STATUS_INFLUENCIADOR, i.status),
    rede_rotulo: rotuloDe(CANAIS, i.rede),
  }));
}

export async function perfis(banco) {
  return (await banco.consultar("SELECT * FROM core_perfildiretor ORDER BY nome")).map((p) => ({
    ...p,
    rede_rotulo: rotuloDe(CANAIS, p.rede),
    // Quanto da meta semanal foi cumprido, em %. null quando nao ha meta.
    aderencia: p.meta_semanal ? Math.round((p.posts_semana / p.meta_semanal) * 100) : null,
  }));
}

// --------------------------------------------------------------------- equipe

/** Quem pode ser responsavel por uma demanda. Quem sai e desativado, nao apagado. */
export async function equipe(banco) {
  // Contagens em tabelas derivadas (uma passada em cada tabela), nao em subselects
  // correlacionados (uma consulta por pessoa).
  const pessoas = (
    await banco.consultar(
      `SELECT r.*, COALESCE(d.n, 0) AS n_demandas, COALESCE(i.n, 0) AS n_agenda, u.is_active AS conta_ativa
         FROM core_responsavel r
         LEFT JOIN auth_user u ON u.id = r.usuario_id
         LEFT JOIN (SELECT responsavel_id, COUNT(*) AS n FROM core_demanda GROUP BY responsavel_id) d ON d.responsavel_id = r.id
         LEFT JOIN (SELECT responsavel_id, COUNT(*) AS n FROM core_itemagenda GROUP BY responsavel_id) i ON i.responsavel_id = r.id
        ORDER BY r.nome`,
    )
  ).map((p) => ({
    ...p, ativo: Boolean(p.ativo), lider: Boolean(p.lider), conta_ativa: Boolean(p.conta_ativa), iniciais: iniciais(p.nome),
  }));
  // Quem lidera fica sozinho no topo da tela; os demais, na fileira de baixo.
  return {
    lideres: pessoas.filter((p) => p.ativo && p.lider),
    ativas: pessoas.filter((p) => p.ativo && !p.lider),
    inativas: pessoas.filter((p) => !p.ativo),
  };
}

// -------------------------------------------------------------- administracao

export async function pessoasEContas(banco) {
  const pessoas = await banco.consultar(
    `SELECT r.id, r.nome, r.area, r.ativo, r.usuario_id,
            u.username, u.is_active, u.is_superuser, u.last_login, u.email
       FROM core_responsavel r LEFT JOIN auth_user u ON u.id = r.usuario_id
      ORDER BY r.ativo DESC, r.nome`,
  );
  const grupos = await banco.consultar(
    `SELECT ug.user_id, g.name FROM auth_user_groups ug JOIN auth_group g ON g.id = ug.group_id`,
  );
  const gruposDe = new Map();
  for (const g of grupos) gruposDe.set(g.user_id, [...(gruposDe.get(g.user_id) ?? []), g.name]);

  // Contas que existem mas nao estao ligadas a ninguem da equipe. Quase sempre
  // e o superusuario de desenvolvimento — mas pode ser conta esquecida, e conta
  // esquecida com senha velha e porta aberta.
  const soltas = await banco.consultar(
    `SELECT u.id, u.username, u.is_active, u.is_superuser, u.last_login FROM auth_user u
      WHERE u.id NOT IN (SELECT usuario_id FROM core_responsavel WHERE usuario_id IS NOT NULL)
      ORDER BY u.username`,
  );

  return {
    pessoas: pessoas.map((p) => ({
      ...p,
      ativo: Boolean(p.ativo),
      conta: p.usuario_id
        ? {
            id: p.usuario_id,
            username: p.username,
            is_active: Boolean(p.is_active),
            is_superuser: Boolean(p.is_superuser),
            last_login: p.last_login,
            grupos: gruposDe.get(p.usuario_id) ?? [],
          }
        : null,
    })),
    soltas: soltas.map((c) => ({ ...c, is_active: Boolean(c.is_active), is_superuser: Boolean(c.is_superuser) })),
  };
}

/** Quantos lancamentos de cada integracao ja entraram neste mes (tela de Conexoes). */
export async function coletadoNoMes(banco, periodo) {
  const linhas = await banco.consultar(
    "SELECT origem, COUNT(*) AS n FROM core_metrica WHERE periodo = ? AND origem <> 'manual' GROUP BY origem",
    [periodo],
  );
  return Object.fromEntries(linhas.map((l) => [l.origem, l.n]));
}

export async function totalDeManuais(banco) {
  return (await banco.um("SELECT COUNT(*) AS n FROM core_metrica WHERE origem = 'manual'")).n;
}
