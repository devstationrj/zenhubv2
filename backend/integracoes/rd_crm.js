// RD Station CRM: o funil de vendas do mes, em numeros.
//
// Precisa de RD_CRM_TOKEN no .env (crm.rdstation.com > perfil > Token da
// instancia). A API v1 recebe o token na URL (?token=...), por isso tudo passa
// por http.js, que nunca poe a URL numa mensagem de erro.
//
// O que sai daqui sao SO contagens: quantas negociacoes entraram no mes, por
// origem, por funil e etapa, quantas foram ganhas ou perdidas. Nome, telefone e
// e-mail de cliente nunca saem desta funcao — nem para o banco, nem para a
// memoria, nem para a tela. Dado de lead e pessoal (LGPD), e o painel de
// marketing so precisa do tamanho do funil, nao de quem esta nele.
//
// Fica so na memoria, com as regras de busca de retrato.js (so com alguem
// olhando, 5 minutos, piso de 30 segundos).
//
// A origem: a lista de negociacoes da API v1 nao traz a origem (nem o
// deal_source, nem o deal_source_id; conferido em 09/10/2026). Ela so e lida se
// vier; sem ela, tudo conta como "Sem origem" e a tela nao desenha os graficos
// por origem, que seriam a mesma montanha das entradas por dia.

import { primeiroDoMes } from "../dominio/tempo.js";
import { pedirJson } from "./http.js";
import { comBarra, criarRetrato, diasEntre, temTodas } from "./retrato.js";

export const VARIAVEIS = ["RD_CRM_TOKEN"];
const API = "https://crm.rdstation.com/api/v1";
const POR_PAGINA = 200;
// Teto de paginas por busca (6.000 negociacoes num mes). Passou disso, o resumo
// avisa que esta incompleto em vez de ficar martelando a API.
const MAX_PAGINAS = 30;
const SEM_ORIGEM = "Sem origem";

export const estaLigado = temTodas(VARIAVEIS);

const url = (env, caminho, params = {}) =>
  `${API}/${caminho}?${new URLSearchParams({ token: env.RD_CRM_TOKEN, ...params })}`;

/** Ordena do maior para o menor, e `ultimo` (o "Sem origem") sempre no fim. */
function ranking(mapa, ultimo = null) {
  return comBarra([...mapa.entries()]
    .map(([nome, n]) => ({ nome, n }))
    .sort((a, b) => (a.nome === ultimo) - (b.nome === ultimo) || b.n - a.n || a.nome.localeCompare(b.nome, "pt-BR")));
}

/** Percorre todas as paginas de /deals com estes filtros. true = parou no teto. */
async function paginar(env, filtros, cada) {
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    const r = await pedirJson(url(env, "deals", { ...filtros, limit: String(POR_PAGINA), page: String(pagina) }));
    for (const d of r.deals ?? []) cada(d);
    if (!r.has_more || !(r.deals ?? []).length) return false;
  }
  return true;
}

// Quem aparece na tabela de atendentes. Duas listas opcionais no .env, com o nome
// como esta no CRM (maiuscula e acento nao importam), separados por virgula:
//   RD_CRM_ATENDENTES_FORA    nao entra na tabela nem vira "quem mais vendeu"; as
//                             negociacoes da pessoa continuam nos totais do funil;
//   RD_CRM_ATENDENTES_SEMPRE  aparece mesmo sem negociacao no mes, com zeros.
const chaveDoNome = (nome) => nome.normalize("NFD").replace(/\p{M}/gu, "").trim().replace(/\s+/g, " ").toLowerCase();
const nomesDe = (texto) => (texto ?? "").split(",").map((n) => n.trim()).filter(Boolean);

// Quantas origens ganham um grafico proprio na aba Metricas (o resto fica so na lista).
const ORIGENS_COM_GRAFICO = 3;

/**
 * Busca as negociacoes do periodo (`inicio` a `fim`, AAAA-MM-DD) e devolve o resumo:
 *   - as criadas no periodo: total, por origem, por funil/etapa, por dia e por atendente;
 *   - as vendas FECHADAS no periodo (ganhas, com valor) — mesmo que a negociacao
 *     tenha entrado antes: "quem mais vendeu no mes" conta a venda quando ela fecha.
 * O atendente e o responsavel pela negociacao no CRM (gente da Zen, nao cliente).
 * Levanta Error (sem segredo na mensagem) se a API falhar.
 */
export async function resumoDoFunil(env, { inicio, fim }) {
  const funis = await pedirJson(url(env, "deal_pipelines"));

  // etapa -> funil, na ordem em que o CRM mostra (e a ordem do funil, nao a alfabetica)
  const etapaDoFunil = new Map();
  const porFunil = funis.map((f) => {
    const etapas = (f.deal_stages ?? []).map((e, ordem) => ({ id: e.id, nome: e.name, n: 0, ordem }));
    const funil = { nome: f.name, total: 0, etapas };
    for (const e of etapas) etapaDoFunil.set(e.id, { funil, etapa: e });
    return funil;
  });

  const dias = diasEntre(inicio, fim);
  const porDia = new Map(dias.map((d) => [d, 0]));
  const porOrigem = new Map();
  const origemPorDia = new Map();
  const atendentes = new Map();
  const atendente = (d) => {
    const nome = d.user?.name?.trim() || "Sem responsável";
    if (!atendentes.has(nome)) atendentes.set(nome, { nome, atendidas: 0, avancaram: 0, vendas: 0, valor: 0 });
    return atendentes.get(nome);
  };
  let total = 0;
  let ganhas = 0;
  let perdidas = 0;

  const incompletoCriadas = await paginar(env, { created_at_period: "true", start_date: inicio, end_date: fim }, (d) => {
    total += 1;
    if (d.win === true) ganhas += 1;
    else if (d.win === false) perdidas += 1;

    const origem = d.deal_source?.name?.trim() || SEM_ORIGEM;
    porOrigem.set(origem, (porOrigem.get(origem) ?? 0) + 1);

    const dia = String(d.created_at ?? "").slice(0, 10);
    if (porDia.has(dia)) {
      porDia.set(dia, porDia.get(dia) + 1);
      if (!origemPorDia.has(origem)) origemPorDia.set(origem, new Map());
      const m = origemPorDia.get(origem);
      m.set(dia, (m.get(dia) ?? 0) + 1);
    }

    const onde = etapaDoFunil.get(d.deal_stage?.id);
    if (onde) {
      onde.funil.total += 1;
      onde.etapa.n += 1;
    }
    const a = atendente(d);
    a.atendidas += 1;
    // Avancou = saiu da primeira etapa do funil (ou ja fechou): alguem falou com a pessoa.
    if ((onde && onde.etapa.ordem > 0) || d.win !== null && d.win !== undefined) a.avancaram += 1;
  });

  const vendas = { n: 0, valor: 0 };
  const incompletoVendas = await paginar(
    env, { win: "true", closed_at_period: "true", start_date: inicio, end_date: fim },
    (d) => {
      const valor = Math.max(0, Number(d.amount_total) || 0);
      vendas.n += 1;
      vendas.valor += valor;
      const a = atendente(d);
      a.vendas += 1;
      a.valor += valor;
    },
  );

  const fora = new Set(nomesDe(env.RD_CRM_ATENDENTES_FORA).map(chaveDoNome));
  const presentes = new Set([...atendentes.keys()].map(chaveDoNome));
  for (const nome of nomesDe(env.RD_CRM_ATENDENTES_SEMPRE)) {
    if (!presentes.has(chaveDoNome(nome))) atendente({ user: { name: nome } });
  }

  const origens = ranking(porOrigem, SEM_ORIGEM);
  let acumulado = 0;
  return {
    inicio,
    fim,
    total,
    ganhas,
    perdidas,
    abertas: total - ganhas - perdidas,
    origens,
    funis: porFunil
      .filter((f) => f.total > 0)
      .map((f) => ({ nome: f.nome, total: f.total, etapas: comBarra(f.etapas.map(({ nome, n }) => ({ nome, n }))) })),
    // Series por dia, para os graficos de montanha da aba Metricas.
    dias: dias.map((dia) => {
      acumulado += porDia.get(dia);
      return { dia, n: porDia.get(dia), acumulado };
    }),
    // So as origens de verdade: "Sem origem" sozinho repetiria as entradas por dia.
    origensPorDia: origens.filter((o) => o.nome !== SEM_ORIGEM).slice(0, ORIGENS_COM_GRAFICO).map((o) => ({
      nome: o.nome,
      total: o.n,
      dias: dias.map((dia) => ({ dia, n: origemPorDia.get(o.nome)?.get(dia) ?? 0 })),
    })),
    vendas,
    // Quem mais vendeu primeiro (vendas, depois valor); empate vai para quem atendeu mais.
    atendentes: [...atendentes.values()]
      .filter((a) => !fora.has(chaveDoNome(a.nome)))
      .map((a) => ({ ...a, valor: Math.round(a.valor * 100) / 100 }))
      .sort((a, b) => b.vendas - a.vendas || b.valor - a.valor || b.atendidas - a.atendidas || a.nome.localeCompare(b.nome, "pt-BR")),
    incompleto: incompletoCriadas || incompletoVendas,
  };
}

/** O funil do mes, so na memoria (regras em retrato.js). */
export function criarFunilDoCrm({ env = process.env, hoje, publicar, registrar, agora }) {
  return criarRetrato({
    nome: "rd_crm", env, hoje, publicar, registrar, agora,
    ligado: estaLigado,
    buscar: (dia) => resumoDoFunil(env, { inicio: primeiroDoMes(dia), fim: dia }),
  });
}
