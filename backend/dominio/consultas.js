// O que cada tela le do banco.
//
// Funcoes puras de leitura: recebem o banco e o "hoje" (nunca o relogio),
// devolvem objetos prontos para o template. Nenhuma grava.
//
// Ordem: sempre pelo significado, nunca pelo texto. Ordenar "prioridade" em
// ordem alfabetica poe "media" antes de "alta"; por isso os CASE abaixo.
// Datas vazias vao para o fim ((coluna IS NULL) primeiro).

import {
  CANAIS, STATUS_INFLUENCIADOR, STATUS_PROJETO, TIPOS_AGENDA, TIPOS_ARQUIVO, VISIBILIDADES_AGENDA, rotuloDe,
} from "./modelos.js";
import { podeAdministrar } from "./permissoes.js";
import { dataValida, inicioDaSemana, minutosDesde, primeiroDoMes, somarDias } from "./tempo.js";

// ------------------------------------------------------------------ decoracao

function decorarItem(linha) {
  return {
    ...linha,
    tipo_rotulo: rotuloDe(TIPOS_AGENDA, linha.tipo),
    canal_rotulo: rotuloDe(CANAIS, linha.canal),
    visibilidade_rotulo: rotuloDe(VISIBILIDADES_AGENDA, linha.visibilidade ?? "todos"),
    anexos: Number(linha.anexos ?? 0),
    responsavel_iniciais: iniciais(linha.responsavel),
  };
}

// ------------------------------------------------------------ quem ve o que
//
// Um item da agenda e de todo mundo (o padrao), de uma equipe ou so de quem criou.
// Quem olha ve: os de todos; os pessoais em que e o responsavel; os das equipes de
// que a pessoa dele faz parte. Quem administra (e o superusuario) ve os de toda
// equipe — mas nao os pessoais dos outros: esses sao o caderno de cada um.

/** O alcance de uma conta na agenda: { pessoa, todasAsEquipes }. */
export function alcanceDaAgenda(usuario) {
  return { pessoa: usuario?.responsavel?.id ?? 0, todasAsEquipes: podeAdministrar(usuario) };
}

/** O pedaco de WHERE (com a tabela `i`) e os parametros que ele usa. */
function filtroDaAgenda(alcance) {
  const { pessoa, todasAsEquipes } = alcance ?? { pessoa: 0, todasAsEquipes: true };
  const daEquipe = todasAsEquipes
    ? "i.visibilidade = 'equipe'"
    : "(i.visibilidade = 'equipe' AND i.equipe_id IN (SELECT equipe_id FROM core_equipemembro WHERE pessoa_id = ?))";
  return {
    sql: `(i.visibilidade = 'todos' OR (i.visibilidade = 'pessoal' AND i.responsavel_id = ?) OR ${daEquipe})`,
    parametros: todasAsEquipes ? [pessoa] : [pessoa, pessoa],
  };
}

const ITEM_COM_NOMES = `
  SELECT i.*, r.nome AS responsavel, an.anexos, e.nome AS equipe, e.cor AS equipe_cor
    FROM core_itemagenda i
    LEFT JOIN (SELECT item_id, COUNT(*) AS anexos FROM core_anexoagenda GROUP BY item_id) an ON an.item_id = i.id
    LEFT JOIN core_responsavel r ON r.id = i.responsavel_id
    LEFT JOIN core_equipe e ON e.id = i.equipe_id`;

/** Os itens visiveis entre duas datas (inclusive), na ordem do calendario. */
async function itensEntre(banco, inicio, fim, alcance) {
  const f = filtroDaAgenda(alcance);
  return (
    await banco.consultar(
      `${ITEM_COM_NOMES}
        WHERE i.data >= ? AND i.data <= ? AND ${f.sql}
        ORDER BY i.data, (i.hora IS NULL), i.hora, i.id`,
      [inicio, fim, ...f.parametros],
    )
  ).map(decorarItem);
}

/** "Matheus Passos" -> "MP", "Thais" -> "TH": a bolinha do responsavel no cartao. */
function iniciais(nome) {
  const partes = String(nome ?? "").trim().split(/\s+/).filter((p) => /^\p{L}/u.test(p));
  if (!partes.length) return "";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

// ---------------------------------------------------------------------- visao

/**
 * O que a Visao geral mostra da agenda e dos projetos, para quem esta olhando
 * (`alcance`, de alcanceDaAgenda): so os itens que essa conta ve. As demandas
 * (os quadros de cada conta) vem de dominio/quadros.js, so dos quadros dela.
 */
export async function visaoGeral(banco, hoje, alcance = null) {
  const contar = async (sql, parametros = []) => (await banco.um(sql, parametros)).n;
  const inicio = inicioDaSemana(hoje);
  const f = filtroDaAgenda(alcance);

  const hoje_agenda = await itensEntre(banco, hoje, hoje, alcance);
  // Os proximos sete dias, depois de hoje: o que vem pela frente para esta pessoa.
  const proximos = (await itensEntre(banco, somarDias(hoje, 1), somarDias(hoje, 7), alcance)).slice(0, 8);

  const projetosEmAndamento = (await projetos(banco)).filter(p => p.status === "andamento").slice(0,5);

  return {
    projetos_ativos: await contar("SELECT COUNT(*) AS n FROM core_projeto WHERE status = 'andamento'"),
    // Da semana, e so dela: o antigo "a partir de domingo" contava tambem todas
    // as publicacoes das semanas seguintes.
    publicacoes_semana: await contar(
      `SELECT COUNT(*) AS n FROM core_itemagenda i WHERE i.tipo = 'publicacao' AND i.data >= ? AND i.data <= ? AND ${f.sql}`,
      [inicio, somarDias(inicio, 6), ...f.parametros],
    ),
    hoje_agenda,
    proximos,
    projetos: projetosEmAndamento,
  };
}

// --------------------------------------------------------------------- agenda

/** "?semana=" chegou como texto qualquer: so numero razoavel vale (10 anos para cada lado). */
export function deslocamentoDeSemana(bruto) {
  const t = String(bruto ?? "").trim();
  if (!/^-?\d{1,4}$/.test(t)) return 0;
  const n = Number(t);
  return Math.abs(n) <= 520 ? n : 0;
}

export async function semanaDaAgenda(banco, hoje, deslocamentoBruto, alcance = null) {
  const deslocamento = deslocamentoDeSemana(deslocamentoBruto);
  const inicio = somarDias(inicioDaSemana(hoje), deslocamento * 7);
  const fim = somarDias(inicio, 6);
  const itens = await itensEntre(banco, inicio, fim, alcance);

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

/** "?mes=" chegou como texto qualquer: so "AAAA-MM" razoavel vale; senao, o mes de hoje. */
export function mesPedido(bruto, hoje) {
  const t = String(bruto ?? "").trim();
  if (/^\d{4}-\d{2}$/.test(t) && dataValida(`${t}-01`)) {
    const ano = Number(t.slice(0, 4));
    if (Math.abs(ano - Number(hoje.slice(0, 4))) <= 10) return t;
  }
  return hoje.slice(0, 7);
}

/** Soma meses a um "AAAA-MM". */
export function somarMeses(mes, n) {
  const [ano, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(ano, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * O mes em grade de calendario: semanas inteiras, de domingo a sabado, cobrindo
 * do primeiro ao ultimo dia do mes (os dias de fora entram apagados, para a grade
 * nao ter buraco). Cada dia traz os itens que esta conta ve.
 */
export async function mesDaAgenda(banco, hoje, mesBruto, alcance = null) {
  const mes = mesPedido(mesBruto, hoje);
  const primeiro = `${mes}-01`;
  const ultimo = somarDias(`${somarMeses(mes, 1)}-01`, -1);
  const inicio = inicioDaSemana(primeiro);
  const fim = somarDias(inicioDaSemana(ultimo), 6);
  const itens = await itensEntre(banco, inicio, fim, alcance);

  const semanas = [];
  for (let data = inicio; data <= fim; data = somarDias(data, 7)) {
    semanas.push(Array.from({ length: 7 }, (_, i) => {
      const dia = somarDias(data, i);
      return { data: dia, no_mes: dia.startsWith(mes), hoje: dia === hoje, itens: itens.filter((x) => x.data === dia) };
    }));
  }

  return {
    mes, primeiro, ultimo, semanas,
    total: itens.filter((x) => x.data.startsWith(mes)).length,
    mes_anterior: somarMeses(mes, -1),
    mes_proximo: somarMeses(mes, 1),
    mes_de_hoje: mes === hoje.slice(0, 7),
  };
}

/** A lista: o que vem pela frente (de hoje em diante, ate 90 dias), agrupado por dia. */
export async function listaDaAgenda(banco, hoje, alcance = null) {
  const fim = somarDias(hoje, 90);
  const itens = await itensEntre(banco, hoje, fim, alcance);
  const dias = [];
  for (const item of itens) {
    let d = dias[dias.length - 1];
    if (!d || d.data !== item.data) dias.push((d = { data: item.data, hoje: item.data === hoje, itens: [] }));
    d.itens.push(item);
  }
  return { dias, inicio: hoje, fim, total: itens.length };
}

/** Um item da agenda, com os nomes — para a tela do item. So se esta conta o ve. */
export async function detalheDoItem(banco, id, alcance = null) {
  const f = filtroDaAgenda(alcance);
  const linha = await banco.um(`${ITEM_COM_NOMES} WHERE i.id = ? AND ${f.sql}`, [id, ...f.parametros]);
  return linha ? decorarItem(linha) : null;
}

/** As imagens do item, a capa marcada. */
export async function anexosDoItem(banco, item) {
  return anexosDe(banco, "core_anexoagenda", "item_id", item);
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

// ------------------------------------------------------- projetos e arquivos

/** Os projetos, com o responsavel e quantos arquivos cada um tem. */
export async function projetos(banco) {
  return (
    await banco.consultar(
      `SELECT p.*, r.nome AS responsavel, COALESCE(a.n, 0) AS n_arquivos, COALESCE(t.total,0) AS n_trabalhos, COALESCE(t.entregues,0) AS n_entregues FROM core_projeto p
         LEFT JOIN core_responsavel r ON r.id = p.responsavel_id
         LEFT JOIN (SELECT projeto_id, COUNT(*) AS n FROM core_arquivo GROUP BY projeto_id) a ON a.projeto_id = p.id
         LEFT JOIN (SELECT t.projeto_id, COUNT(*) AS total, SUM(CASE WHEN e.entregue = 1 THEN 1 ELSE 0 END) AS entregues
                      FROM core_trabalho t JOIN core_etapa e ON e.id = t.etapa_id GROUP BY t.projeto_id) t ON t.projeto_id = p.id
        ORDER BY CASE p.status WHEN 'andamento' THEN 0 WHEN 'planejamento' THEN 1 WHEN 'pausado' THEN 2 ELSE 3 END,
                 (p.prazo IS NULL), p.prazo, p.nome`,
    )
  ).map((p) => ({ ...p, progresso: Number(p.n_trabalhos) ? Math.round(Number(p.n_entregues) / Number(p.n_trabalhos) * 100) : p.progresso, status_rotulo: rotuloDe(STATUS_PROJETO, p.status), responsavel_iniciais: iniciais(p.responsavel) }));
}

/** Os arquivos, agrupados por projeto (os sem projeto por ultimo), e os tipos para o filtro. */
export async function arquivos(banco, { tipo = "" } = {}) {
  const tipos = TIPOS_ARQUIVO.map(([v]) => v);
  const filtro = tipos.includes(tipo) ? tipo : "";
  const lista = (
    await banco.consultar(
      `SELECT a.*, p.nome AS projeto FROM core_arquivo a
         LEFT JOIN core_projeto p ON p.id = a.projeto_id
        ${filtro ? "WHERE a.tipo = ?" : ""}
        ORDER BY (a.projeto_id IS NULL), p.nome, a.tipo, a.nome`,
      filtro ? [filtro] : [],
    )
  ).map((a) => ({ ...a, tipo_rotulo: rotuloDe(TIPOS_ARQUIVO, a.tipo) }));

  const grupos = [];
  for (const a of lista) {
    const chave = a.projeto ?? "";
    let g = grupos.find((x) => x.projeto === chave);
    if (!g) grupos.push((g = { projeto: chave, projeto_id: a.projeto_id, arquivos: [] }));
    g.arquivos.push(a);
  }
  const contagem = await banco.consultar("SELECT tipo, COUNT(*) AS n FROM core_arquivo GROUP BY tipo");
  const porTipo = new Map(contagem.map((c) => [c.tipo, Number(c.n)]));
  return {
    grupos,
    total: lista.length,
    tipo: filtro,
    tipos: TIPOS_ARQUIVO.map(([v, r]) => ({ valor: v, rotulo: r, n: porTipo.get(v) ?? 0 })),
  };
}

export async function projetosEArquivos(banco) {
  return { projetos: await projetos(banco), arquivos: (await arquivos(banco)).grupos.flatMap((g) => g.arquivos) };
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

/** Quem pode ser responsavel por um item da agenda ou projeto. Quem sai e desativado, nao apagado. */
export async function equipe(banco) {
  // Contagens em tabelas derivadas (uma passada em cada tabela), nao em subselects
  // correlacionados (uma consulta por pessoa).
  const pessoas = (
    await banco.consultar(
      `SELECT r.*, COALESCE(i.n, 0) AS n_agenda, COALESCE(p.n, 0) AS n_projetos, u.is_active AS conta_ativa
         FROM core_responsavel r
         LEFT JOIN auth_user u ON u.id = r.usuario_id
         LEFT JOIN (SELECT responsavel_id, COUNT(*) AS n FROM core_projeto GROUP BY responsavel_id) p ON p.responsavel_id = r.id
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
