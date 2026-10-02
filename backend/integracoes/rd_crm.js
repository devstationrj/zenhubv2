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
// Mesmas regras da coleta dos Canais (integracoes/servico.js):
//   - so busca quando alguem esta olhando (a tela pede; ninguem olhando, nada sai);
//   - o numero vale 5 minutos;
//   - nunca duas buscas com menos de 30 segundos entre elas, nem depois de falha;
//   - a tela nunca espera a RD: mostra o ultimo resumo e, quando o novo chega,
//     o servidor avisa pelo tempo real e o bloco se atualiza sozinho.

import { primeiroDoMes, somarDias } from "../dominio/tempo.js";
import { pedirJson } from "./http.js";

export const VARIAVEIS = ["RD_CRM_TOKEN"];
const API = "https://crm.rdstation.com/api/v1";
const POR_PAGINA = 200;
// Teto de paginas por busca (6.000 negociacoes num mes). Passou disso, o resumo
// avisa que esta incompleto em vez de ficar martelando a API.
const MAX_PAGINAS = 30;
export const VALIDADE_MINUTOS = 5;
export const PISO_SEGUNDOS = 30;

export const estaLigado = (env) => Boolean(env.RD_CRM_TOKEN);

const url = (env, caminho, params = {}) =>
  `${API}/${caminho}?${new URLSearchParams({ token: env.RD_CRM_TOKEN, ...params })}`;

/** Poe em cada linha a largura da barra (% do maior), para a tela nao fazer conta. */
function comBarra(linhas) {
  const maior = Math.max(1, ...linhas.map((l) => l.n));
  return linhas.map((l) => ({ ...l, pct: Math.round((l.n / maior) * 100) }));
}

/** Ordena do maior para o menor, e "Sem origem" sempre por ultimo. */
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

/** Os dias de `inicio` a `fim`, inclusive. */
function diasEntre(inicio, fim) {
  const dias = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) dias.push(d);
  return dias;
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

    const origem = d.deal_source?.name?.trim() || "Sem origem";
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

  const origens = ranking(porOrigem, "Sem origem");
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
    origensPorDia: origens.slice(0, ORIGENS_COM_GRAFICO).map((o) => ({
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

/**
 * O servico que a tela usa. `atual()` devolve na hora o que tem (ou null) e, se
 * o resumo estiver velho, dispara a busca por tras; quando ela termina,
 * `publicar("canais")` faz a tela se atualizar.
 */
export function criarFunilDoCrm({ env = process.env, hoje, publicar = () => {}, registrar = console, agora = () => Date.now() }) {
  let resumo = null;      // o ultimo que deu certo
  let buscadoEm = null;   // quando o `resumo` chegou (ms)
  let tentouEm = null;    // quando foi a ultima tentativa, certa ou errada (ms)
  let erro = null;        // a falha da ultima tentativa, se falhou
  let emAndamento = null;

  async function buscar() {
    tentouEm = agora();
    const dia = hoje();
    try {
      resumo = await resumoDoFunil(env, { inicio: primeiroDoMes(dia), fim: dia });
      buscadoEm = agora();
      erro = null;
    } catch (e) {
      erro = e.message;
      registrar.error(`[rd_crm] busca falhou: ${e.message}`);
    } finally {
      emAndamento = null;
    }
    publicar("canais");
  }

  function precisaBuscar() {
    if (!estaLigado(env) || emAndamento) return false;
    if (tentouEm !== null && agora() - tentouEm < PISO_SEGUNDOS * 1000) return false;
    // Virou o mes: o resumo guardado e do mes passado.
    if (resumo && resumo.inicio !== primeiroDoMes(hoje())) return true;
    return buscadoEm === null || agora() - buscadoEm >= VALIDADE_MINUTOS * 60_000;
  }

  return {
    /** { ligado, resumo, minutos, erro, buscando } — nunca espera a API. */
    atual() {
      if (precisaBuscar()) emAndamento = buscar();
      return {
        ligado: estaLigado(env),
        resumo,
        minutos: buscadoEm === null ? null : Math.floor((agora() - buscadoEm) / 60_000),
        erro,
        buscando: Boolean(emAndamento),
      };
    },
    /** Para os testes (e para quem quiser esperar a busca em andamento). */
    esperar: () => emAndamento ?? Promise.resolve(),
  };
}
