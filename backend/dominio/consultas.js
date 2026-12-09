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
import { filtroDaAgenda, equipesDoItem, colaboradoresDoItem } from "./agenda.js";
import { reunioesEntre } from "./agenda-reunioes.js";
import { aniversariosEntre } from "./agenda-aniversarios.js";
import { EQUIPE_DO_ARQUIVO, filtroDeEquipe } from "./alcance-equipe.js";
export { alcanceDaAgenda } from "./agenda.js";
import { CARTOES_RECEBIDOS_NO_CHAT } from "./demandas-chat.js";
import { dataValida, inicioDaSemana, minutosDesde, somarDias } from "./tempo.js";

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
// O alcance e a seleção de calendários são definidos em agenda.js e também
// protegem detalhes, ações e mídias. Administrar não abre itens pessoais alheios.
const ITEM_COM_NOMES = `
  SELECT i.*, r.nome AS responsavel, an.anexos, e.nome AS equipe, e.cor AS equipe_cor
    FROM core_itemagenda i
    LEFT JOIN (SELECT item_id, COUNT(*) AS anexos FROM core_anexoagenda GROUP BY item_id) an ON an.item_id = i.id
    LEFT JOIN core_responsavel r ON r.id = i.responsavel_id
    LEFT JOIN core_equipe e ON e.id = i.equipe_id`;

/** Os itens visiveis entre duas datas (inclusive), na ordem do calendario. */
async function itensEntre(banco, inicio, fim, alcance) {
  const f = filtroDaAgenda(alcance);
  const itens = (
    await banco.consultar(
      `${ITEM_COM_NOMES}
        WHERE i.data >= ? AND i.data <= ? AND ${f.sql}
        ORDER BY i.data, (i.hora IS NULL), i.hora, i.id`,
      [inicio, fim, ...f.parametros],
    )
  ).map(decorarItem);
  const ids = itens.filter((i) => i.visibilidade === "conjunta").map((i) => i.id);
  if (ids.length) {
    const equipes = await banco.consultar(`SELECT a.item_id, e.id, e.nome, e.cor FROM core_agendaequipe a JOIN core_equipe e ON e.id = a.equipe_id WHERE a.item_id IN (${ids.map(() => "?").join(",")}) ORDER BY e.nome`, ids);
    for (const item of itens) item.equipes_compartilhadas = equipes.filter((e) => e.item_id === item.id);
  }
  const grupos=itens.filter(i=>i.visibilidade==="grupo").map(i=>i.id);
  if(grupos.length){
    const pessoas=await banco.consultar(`SELECT a.item_id,u.id,r.nome FROM core_agendacolaborador a JOIN auth_user u ON u.id=a.usuario_id JOIN core_responsavel r ON r.usuario_id=u.id WHERE a.item_id IN (${grupos.map(()=>"?").join(",")}) ORDER BY r.nome`,grupos);
    for(const item of itens)if(item.visibilidade==="grupo")item.colaboradores_compartilhados=pessoas.filter(p=>p.item_id===item.id);
  }
  return itens;
}

/**
 * As demandas com prazo entre as datas, como itens de leitura da agenda (26/10/2026):
 * as dos quadros da conta (dona ou convidada), das listas e dos cartoes recebidos
 * pelo chat — abertas e nao arquivadas. Nao viram compromisso: abrem o cartao e
 * somem sozinhas quando o prazo muda. No modo "equipe" (o calendario de um setor)
 * ficam de fora: la so entra o que e da equipe.
 */
async function demandasEntre(banco, inicio, fim, alcance) {
  const conta = alcance?.conta;
  if (!conta || alcance?.modo === "equipe" || alcance?.colaboradores?.length) return [];
  const linhas = await banco.consultar(
    `SELECT c.id, c.titulo, c.prazo, c.prioridade, c.concluida, l.nome AS lista, q.nome AS quadro, q.cor AS quadro_cor, r.nome AS responsavel
       FROM core_cartao c JOIN core_lista l ON l.id = c.lista_id JOIN core_quadro q ON q.id = l.quadro_id
       LEFT JOIN core_quadromembro m ON m.quadro_id = q.id AND m.usuario_id = ?
       LEFT JOIN core_responsavel r ON r.usuario_id = c.responsavel_id
      WHERE c.tipo = 'demanda' AND c.arquivado = 0 AND l.arquivada = 0 AND c.concluida = 0
        AND c.prazo >= ? AND c.prazo <= ?
        AND (q.dono_id = ? OR m.id IS NOT NULL OR c.id IN (${CARTOES_RECEBIDOS_NO_CHAT}) OR l.id IN (SELECT lista_id FROM core_listamembro WHERE usuario_id = ?))
      ORDER BY c.prazo, q.nome, c.posicao, c.id`,
    [conta, inicio, fim, conta, conta, conta, conta],
  );
  return linhas.map((c) => ({
    id: `demanda-${c.id}`, demanda: true, cartao_id: c.id,
    titulo: c.titulo, data: String(c.prazo).slice(0, 10), hora: null, tipo: "demanda", tipo_rotulo: "Demanda",
    canal: "", canal_rotulo: "", visibilidade: "demanda", visibilidade_rotulo: "demanda", observacoes: "", imagem: "", anexos: 0,
    quadro: c.quadro, lista: c.lista, quadro_cor: c.quadro_cor, prioridade: c.prioridade,
    responsavel: c.responsavel ?? "", responsavel_iniciais: iniciais(c.responsavel),
    equipe: null, equipe_cor: "", equipes_compartilhadas: [],
  }));
}

/** Os itens da agenda e as demandas com prazo, juntos, na ordem do calendario. */
async function itensEDemandasEntre(banco, inicio, fim, alcance) {
  const [itens, demandas, reunioes, aniversarios] = await Promise.all([itensEntre(banco, inicio, fim, alcance), demandasEntre(banco, inicio, fim, alcance), reunioesEntre(banco,inicio,fim,alcance), aniversariosEntre(banco,inicio,fim,alcance)]);
  if (!demandas.length&&!reunioes.length&&!aniversarios.length) return itens;
  return [...itens, ...demandas,...reunioes,...aniversarios].sort((a, b) => a.data.localeCompare(b.data) || Number(a.demanda) - Number(b.demanda) || (a.hora === null) - (b.hora === null) || String(a.hora ?? "").localeCompare(String(b.hora ?? "")));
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
export async function visaoGeral(banco, hoje, alcance = null, alcanceDeEquipe = null) {
  const contar = async (sql, parametros = []) => (await banco.um(sql, parametros)).n;
  const inicio = inicioDaSemana(hoje);
  const f = filtroDaAgenda(alcance);

  const hoje_agenda = await itensEntre(banco, hoje, hoje, alcance);
  // Os proximos sete dias, depois de hoje: o que vem pela frente para esta pessoa.
  const proximos = (await itensEntre(banco, somarDias(hoje, 1), somarDias(hoje, 7), alcance)).slice(0, 8);

  const visiveis = await projetos(banco, alcanceDeEquipe);
  const projetosEmAndamento = visiveis.filter((p) => p.status === "andamento").slice(0, 5);

  return {
    projetos_ativos: visiveis.filter((p) => p.status === "andamento").length,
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
function deslocamentoDeSemana(bruto) {
  const t = String(bruto ?? "").trim();
  if (!/^-?\d{1,4}$/.test(t)) return 0;
  const n = Number(t);
  return Math.abs(n) <= 520 ? n : 0;
}

export async function semanaDaAgenda(banco, hoje, deslocamentoBruto, alcance = null) {
  const deslocamento = deslocamentoDeSemana(deslocamentoBruto);
  const inicio = somarDias(inicioDaSemana(hoje), deslocamento * 7);
  const fim = somarDias(inicio, 6);
  const itens = await itensEDemandasEntre(banco, inicio, fim, alcance);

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
function mesPedido(bruto, hoje) {
  const t = String(bruto ?? "").trim();
  if (/^\d{4}-\d{2}$/.test(t) && dataValida(`${t}-01`)) {
    const ano = Number(t.slice(0, 4));
    if (Math.abs(ano - Number(hoje.slice(0, 4))) <= 10) return t;
  }
  return hoje.slice(0, 7);
}

/** Soma meses a um "AAAA-MM". */
function somarMeses(mes, n) {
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
  const itens = await itensEDemandasEntre(banco, inicio, fim, alcance);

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
  const itens = await itensEDemandasEntre(banco, hoje, fim, alcance);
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
  return linha ? { ...decorarItem(linha), equipes_compartilhadas: await equipesDoItem(banco, id), colaboradores_compartilhados:await colaboradoresDoItem(banco,id) } : null;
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

/**
 * Os projetos que esta conta ve (alcance-equipe.js: os da equipe dela e os de toda a
 * empresa; quem administra ve todos), com o responsavel e quantos arquivos cada um tem.
 */
export async function projetos(banco, alcance = null) {
  const f = filtroDeEquipe(alcance, "p.equipe_id");
  return (
    await banco.consultar(
      `SELECT p.*, r.nome AS responsavel, e.nome AS equipe, e.cor AS equipe_cor, COALESCE(a.n, 0) AS n_arquivos, COALESCE(t.total,0) AS n_trabalhos, COALESCE(t.entregues,0) AS n_entregues FROM core_projeto p
         LEFT JOIN core_responsavel r ON r.id = p.responsavel_id
         LEFT JOIN core_equipe e ON e.id = p.equipe_id
         LEFT JOIN (SELECT projeto_id, COUNT(*) AS n FROM core_arquivo GROUP BY projeto_id) a ON a.projeto_id = p.id
         LEFT JOIN (SELECT t.projeto_id, COUNT(*) AS total, SUM(CASE WHEN e.entregue = 1 THEN 1 ELSE 0 END) AS entregues
                      FROM core_trabalho t JOIN core_etapa e ON e.id = t.etapa_id GROUP BY t.projeto_id) t ON t.projeto_id = p.id
        WHERE ${f.sql}
        ORDER BY CASE p.status WHEN 'andamento' THEN 0 WHEN 'planejamento' THEN 1 WHEN 'pausado' THEN 2 ELSE 3 END,
                 (p.prazo IS NULL), p.prazo, p.nome`,
      f.parametros,
    )
  ).map((p) => ({ ...p, progresso: Number(p.n_trabalhos) ? Math.round(Number(p.n_entregues) / Number(p.n_trabalhos) * 100) : p.progresso, status_rotulo: rotuloDe(STATUS_PROJETO, p.status), responsavel_iniciais: iniciais(p.responsavel) }));
}

/** Os arquivos, agrupados por projeto (os sem projeto por ultimo), e os tipos para o filtro. */
export async function arquivos(banco, { tipo = "", alcance = null } = {}) {
  const tipos = TIPOS_ARQUIVO.map(([v]) => v);
  const filtro = tipos.includes(tipo) ? tipo : "";
  // So os arquivos que a conta ve: a equipe do projeto, ou a do proprio arquivo sem projeto.
  const f = filtroDeEquipe(alcance, EQUIPE_DO_ARQUIVO);
  const de = `FROM core_arquivo a LEFT JOIN core_projeto p ON p.id = a.projeto_id LEFT JOIN core_equipe e ON e.id = ${EQUIPE_DO_ARQUIVO}`;
  const lista = (
    await banco.consultar(
      `SELECT a.*, p.nome AS projeto, e.nome AS equipe, e.cor AS equipe_cor ${de}
        WHERE ${f.sql}${filtro ? " AND a.tipo = ?" : ""}
        ORDER BY (a.projeto_id IS NULL), p.nome, a.tipo, a.nome`,
      [...f.parametros, ...(filtro ? [filtro] : [])],
    )
  ).map((a) => ({ ...a, tipo_rotulo: rotuloDe(TIPOS_ARQUIVO, a.tipo) }));

  const grupos = [];
  for (const a of lista) {
    const chave = a.projeto ?? "";
    let g = grupos.find((x) => x.projeto === chave);
    if (!g) grupos.push((g = { projeto: chave, projeto_id: a.projeto_id, arquivos: [] }));
    g.arquivos.push(a);
  }
  const contagem = await banco.consultar(`SELECT a.tipo, COUNT(*) AS n ${de} WHERE ${f.sql} GROUP BY a.tipo`, f.parametros);
  const porTipo = new Map(contagem.map((c) => [c.tipo, Number(c.n)]));
  return {
    grupos,
    total: lista.length,
    tipo: filtro,
    tipos: TIPOS_ARQUIVO.map(([v, r]) => ({ valor: v, rotulo: r, n: porTipo.get(v) ?? 0 })),
  };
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
export async function metricasPorMes(banco, hoje, meses = 12, canal = null, canais = null) {
  const [ano, mes] = hoje.split("-").map(Number);
  const lista = Array.from({ length: meses }, (_, i) => {
    const d = new Date(Date.UTC(ano, mes - 1 - (meses - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
  });
  const linhas = await banco.consultar(
    `SELECT periodo, SUM(leads) AS leads, SUM(investimento) AS investimento, SUM(alcance) AS alcance
       FROM core_metrica WHERE periodo >= ?${canal ? " AND canal = ?" : ""}${canais ? ` AND canal IN (${canais.map(() => "?").join(",")})` : ""} GROUP BY periodo`,
    [lista[0], ...(canal ? [canal] : []), ...(canais ?? [])],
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

// -------------------------------------------------------------- administracao

export async function pessoasEContas(banco) {
  const pessoas = await banco.consultar(
    `SELECT r.id, r.nome, r.area, r.foto, r.ativo, r.usuario_id,
            u.username, u.is_active, u.is_superuser, u.last_login, u.email, u.date_joined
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
            email: p.email,
            date_joined: p.date_joined,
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
