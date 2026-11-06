// RD Station Conversas: o atendimento do mes (WhatsApp, Instagram...), em numeros,
// no geral e por setor (departamento).
//
// Precisa de RD_CONVERSAS_TOKEN no .env (RD Station Conversas > Apps e
// Integracoes > API, ou Canais > Configurar canais > Token de API; so nos planos
// Pro e Avancado). O token vai no cabecalho (Authorization: Bearer), nunca na URL.
//
// A API nao tem uma lista de setores: quem diz os setores e a ficha de cada
// atendente (/v1/employees/{id} traz os departamentos dele). Entao a busca le a
// equipe, junta os setores de todo mundo e pede o resumo de atendimentos de cada
// um. Setor sem atendente nenhum nao aparece — a API nao tem como mostra-lo.
//
// O que sai daqui sao SO contagens e tempos medios: quantos atendimentos, quanto
// tempo de espera e de atendimento, a nota media e de onde vieram os contatos
// novos. Nome e telefone de cliente nunca sao pedidos. Os nomes que aparecem sao
// os dos atendentes (gente da Zen); o e-mail deles vem na resposta e e jogado fora.
//
// Fica so na memoria, com as regras de busca de retrato.js (so com alguem
// olhando, 5 minutos, piso de 30 segundos). A equipe (quem esta em qual setor)
// muda pouco: e lida de novo so de hora em hora.
//
// O RELATORIO (06/11/2026, pedido "todas as metricas"): /v4/reports devolve uma
// linha por atendimento do mes (canal, tabulacao, aberto/encerrado, transferido,
// mensagens trocadas), 50 por pagina, no maximo. As linhas trazem o nome do
// cliente — ele e descartado na hora: `agregarRelatorio` so soma, e nada da linha
// fica na memoria depois da soma. Quem nao tem o v4 no plano fica sem esse bloco.

import { primeiroDoMes, somarDias } from "../dominio/tempo.js";
import { pedirJson } from "./http.js";
import { comBarra, contagem, criarRetrato, diasEntre, temTodas } from "./retrato.js";

export const VARIAVEIS = ["RD_CONVERSAS_TOKEN"];
const API = "https://api.tallos.com.br";
// Teto de atendentes lidos (uma chamada por atendente). Passou disso, o resumo
// avisa que esta incompleto em vez de ficar martelando a API.
const MAX_ATENDENTES = 80;
const EQUIPE_VALE_MINUTOS = 60;

const estaLigado = temTodas(VARIAVEIS);
// O relatorio v4: 50 linhas por pagina e um teto de paginas por tipo, para um mes
// cheio nao virar uma rajada de chamadas (passou do teto, o bloco avisa "parou ai").
const RELATORIO_POR_PAGINA = 50;
const RELATORIO_MAX_PAGINAS = { operators: 40, chatbots: 12 };

const pedir = (env, caminho, params = {}) => {
  const busca = new URLSearchParams(params).toString();
  return pedirJson(`${API}${caminho}${busca ? `?${busca}` : ""}`, {
    cabecalhos: { Authorization: `Bearer ${env.RD_CONVERSAS_TOKEN.trim()}`, Accept: "application/json" },
  });
};

/** Uma chamada que pode faltar no plano da conta: se falhar, fica sem aquele numero. */
const talvez = (promessa) => promessa.catch(() => null);

/** { val, unit: "min" | "h" } -> minutos (ou null, se a API nao mandou). */
export function emMinutos(medida) {
  const valor = Number(medida?.val);
  if (!Number.isFinite(valor) || valor < 0) return null;
  return medida.unit === "h" ? valor * 60 : valor;
}

const nota = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.round(Number(n) * 10) / 10 : null);

/**
 * Quem atende e em que setor: [{ id, nome, setores: [{ chave, nome }] }].
 * Uma chamada para a lista e uma por atendente (a lista nao traz o setor).
 */
async function lerEquipe(env) {
  const r = await pedir(env, "/v2/employees");
  // A API responde um array puro, cada atendente com `_id` (conferido em 06/11/2026
  // com a chave da Zen); o formato antigo, { employees: [{ id }] }, continua aceito.
  const todos = (Array.isArray(r) ? r : (r?.employees ?? []))
    .map((e) => (e && typeof e === "object" ? { ...e, id: e.id ?? e._id } : null))
    .filter((e) => e?.id);
  const equipe = [];
  for (const e of todos.slice(0, MAX_ATENDENTES)) {
    const ficha = await pedir(env, `/v1/employees/${encodeURIComponent(e.id)}`);
    equipe.push({
      id: String(e.id),
      nome: String(e.name ?? "").trim().slice(0, 120) || "Sem nome",
      setores: (ficha.departments ?? [])
        .filter((d) => d?.key)
        .map((d) => ({ chave: String(d.key), nome: String(d.name ?? "").trim().slice(0, 120) || "Sem nome" })),
    });
  }
  return { equipe, incompleta: todos.length > MAX_ATENDENTES };
}

/** "atendimento__boas_vindas_finalizada" -> "Atendimento: boas vindas finalizada". */
export function nomeDaTabulacao(chave) {
  const [grupo, resto] = String(chave ?? "").split("__");
  const limpo = (t) => t.replace(/_+/g, " ").trim();
  const frase = (t) => (t ? t[0].toUpperCase() + t.slice(1) : "");
  if (resto === undefined) return frase(limpo(grupo)) || "Sem tabulação";
  return `${frase(limpo(grupo))}: ${limpo(resto)}`.slice(0, 120);
}

/**
 * Soma as linhas do relatorio v4 — e so isso: canal, tabulacao, aberto/encerrado,
 * transferido e mensagens. Nada de nome, telefone ou texto sai daqui.
 *   operadores: linhas de type=operators; chatbots: de type=chatbots;
 *   rejeitados: o total de type=rejecteds; incompleto: parou no teto de paginas.
 */
export function agregarRelatorio({ operadores = [], chatbots = [], rejeitados = 0, incompleto = false } = {}) {
  const soma = (map, chave, n = 1) => map.set(chave, (map.get(chave) ?? 0) + n);
  const canais = new Map();
  const tabulacoes = new Map();
  let encerrados = 0, abertos = 0, transferidos = 0, enviadas = 0, recebidas = 0;
  for (const l of operadores) {
    if (!l || typeof l !== "object") continue;
    soma(canais, String(l.channel ?? "").trim().toLowerCase() || "outro");
    if (l.to_tabulation) soma(tabulacoes, String(l.to_tabulation).slice(0, 120));
    if (l.closed) encerrados += 1; else abertos += 1;
    if (l.transferred) transferidos += 1;
    enviadas += contagem(l.total_send_messages);
    recebidas += contagem(l.total_receive_messages);
  }
  const chatbotPorCanal = new Map();
  for (const l of chatbots) {
    if (!l || typeof l !== "object") continue;
    soma(chatbotPorCanal, String(l.channel ?? "").trim().toLowerCase() || "outro");
  }
  const NOME_DO_CANAL = { whatsapp: "WhatsApp", instagram: "Instagram", messenger: "Messenger", telegram: "Telegram", email: "E-mail", megasac: "MegaSAC" };
  const ordem = (a, b) => b.n - a.n || a.nome.localeCompare(b.nome, "pt-BR");
  const linhasCanais = [...new Set([...canais.keys(), ...chatbotPorCanal.keys()])]
    .map((c) => ({ chave: c, nome: NOME_DO_CANAL[c] ?? c, n: canais.get(c) ?? 0, chatbot: chatbotPorCanal.get(c) ?? 0 }))
    .filter((c) => c.n + c.chatbot > 0)
    .sort((a, b) => (b.n + b.chatbot) - (a.n + a.chatbot) || a.nome.localeCompare(b.nome, "pt-BR"));
  const linhasTabulacoes = [...tabulacoes].map(([chave, n]) => ({ chave, nome: nomeDaTabulacao(chave), n })).sort(ordem);
  const total = encerrados + abertos;
  return {
    total, encerrados, abertos, transferidos,
    sem_tabulacao: total - linhasTabulacoes.reduce((t, l) => t + l.n, 0),
    mensagens: { enviadas, recebidas },
    chatbot: chatbots.length,
    rejeitados: contagem(rejeitados),
    canais: comBarra(linhasCanais.map((c) => ({ ...c, total: c.n + c.chatbot })), "total"),
    tabulacoes: comBarra(linhasTabulacoes, "n"),
    incompleto: Boolean(incompleto),
  };
}

/** Le as paginas de um tipo do relatorio v4 (ate o teto). Devolve { linhas, incompleto }. */
async function lerPaginasDoRelatorio(env, periodo, tipo) {
  const linhas = [];
  const teto = RELATORIO_MAX_PAGINAS[tipo] ?? 10;
  let pagina = 1, paginas = 1;
  while (pagina <= paginas && pagina <= teto) {
    const r = await pedir(env, "/v4/reports", { ...periodo, type: tipo, limit: RELATORIO_POR_PAGINA, page: pagina });
    const docs = Array.isArray(r?.docs) ? r.docs : [];
    linhas.push(...docs);
    paginas = Math.max(1, Number(r?.pages) || 1);
    if (!docs.length) break;
    pagina += 1;
  }
  return { linhas, incompleto: paginas > teto };
}

/** O relatorio do periodo, ja somado (ver agregarRelatorio). Lanca se o v4 nao responder. */
async function lerRelatorio(env, { inicio, fim }) {
  const periodo = { start_date: inicio, end_date: fim };
  const operadores = await lerPaginasDoRelatorio(env, periodo, "operators");
  const chatbots = await lerPaginasDoRelatorio(env, periodo, "chatbots");
  const rejeitados = await talvez(pedir(env, "/v4/reports", { ...periodo, type: "rejecteds", limit: 1, page: 1 }));
  return agregarRelatorio({
    operadores: operadores.linhas, chatbots: chatbots.linhas,
    rejeitados: rejeitados?.total ?? 0,
    incompleto: operadores.incompleto || chatbots.incompleto,
  });
}

/**
 * O resumo do periodo (`inicio` a `fim`, AAAA-MM-DD, no `fuso`):
 *   - no geral: atendimentos, tempo medio de atendimento (TMA) e de espera (TME),
 *     nota media, o chatbot e os contatos novos por dia e por origem;
 *   - por setor e por atendente: atendimentos e tempos medios.
 * `equipe` e o que lerEquipe() devolveu (o servico guarda de uma busca para outra).
 * Levanta Error (sem o token na mensagem) se a API falhar.
 */
export async function resumoDasConversas(env, { inicio, fim, fuso, equipe: lida }) {
  const { equipe, incompleta } = lida ?? (await lerEquipe(env));
  // A API pede o fim estritamente depois do inicio (no dia 1º os dois seriam
  // iguais). Com o dia seguinte, hoje entra inteiro, seja o fim incluido ou nao.
  const periodo = { start_date: inicio, end_date: somarDias(fim, 1), timezone: fuso };

  const resumo = (filtro = {}) => pedir(env, "/v1/analytics/attendances/summary", { ...periodo, ...filtro });
  const avaliacao = (filtro = {}) =>
    talvez(pedir(env, "/v1/analytics/attendances/reviews/average", { ...periodo, ...filtro }));

  const geral = await resumo();
  const notaGeral = await avaliacao();
  const chatbot = await talvez(pedir(env, "/v1/analytics/attendances/retention", periodo));
  const origem = await talvez(pedir(env, "/v1/analytics/contacts/origin", { start_date: inicio, end_date: periodo.end_date }));

  // Os setores de toda a equipe, sem repetir, com quantas pessoas cada um tem.
  const setores = new Map();
  for (const pessoa of equipe) {
    for (const s of pessoa.setores) {
      if (!setores.has(s.chave)) setores.set(s.chave, { chave: s.chave, nome: s.nome, pessoas: 0 });
      setores.get(s.chave).pessoas += 1;
    }
  }
  const porSetor = [];
  for (const s of setores.values()) {
    const r = await resumo({ department_ids: s.chave });
    const n = await avaliacao({ department_ids: s.chave });
    porSetor.push({
      nome: s.nome,
      pessoas: s.pessoas,
      atendimentos: contagem(r.attendancesTotal),
      tma: emMinutos(r.tma),
      tme: emMinutos(r.tme),
      avaliacao: nota(n?.reviews_average),
    });
  }

  const porAtendente = [];
  for (const pessoa of equipe) {
    const r = await resumo({ employee_ids: pessoa.id });
    const atendimentos = contagem(r.attendancesTotal);
    // Quem nao atendeu ninguem no mes (gestor, conta parada) so ocuparia linha.
    if (!atendimentos) continue;
    porAtendente.push({
      nome: pessoa.nome,
      setores: pessoa.setores.map((s) => s.nome).join(", "),
      atendimentos,
      tma: emMinutos(r.tma),
      tme: emMinutos(r.tme),
    });
  }

  // O relatorio linha a linha (v4), so somado; sem ele no plano, fica null.
  const relatorio = await talvez(lerRelatorio(env, { inicio, fim: periodo.end_date }));

  // Contatos novos: a serie diaria e o total por origem (so contagens).
  let contatos = null;
  if (origem && Array.isArray(origem.data)) {
    const dias = diasEntre(inicio, fim);
    const porDia = new Map(origem.data.map((p) => [String(p.reference_day ?? "").slice(0, 10), contagem(p.total)]));
    let acumulado = 0;
    const serie = dias.map((dia) => {
      const n = porDia.get(dia) ?? 0;
      acumulado += n;
      return { dia, n, acumulado };
    });
    const origens = Object.entries(origem.totals_by_origin ?? {})
      .map(([nome, n]) => ({ nome: String(nome).slice(0, 80) || "Sem origem", n: contagem(n) }))
      .filter((o) => o.n > 0)
      .sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, "pt-BR"));
    contatos = { total: acumulado, dias: serie, origens: comBarra(origens, "n") };
  }

  const ordem = (a, b) => b.atendimentos - a.atendimentos || a.nome.localeCompare(b.nome, "pt-BR");
  return {
    inicio,
    fim,
    atendimentos: contagem(geral.attendancesTotal),
    tma: emMinutos(geral.tma),
    tme: emMinutos(geral.tme),
    avaliacao: nota(notaGeral?.reviews_average),
    chatbot: chatbot && Number.isFinite(Number(chatbot.chatBotAttendances))
      ? { atendimentos: contagem(chatbot.chatBotAttendances), retencao: Number(chatbot.retention) || 0 }
      : null,
    contatos,
    relatorio,
    setores: comBarra(porSetor.sort(ordem), "atendimentos"),
    atendentes: comBarra(porAtendente.sort(ordem), "atendimentos"),
    incompleto: incompleta,
  };
}

/** O atendimento do mes, so na memoria (regras em retrato.js). */
export function criarPainelDasConversas({
  env = process.env, hoje, fuso = "America/Sao_Paulo", publicar, registrar, agora = () => Date.now(),
}) {
  let equipe = null;      // o ultimo lerEquipe() que deu certo
  let equipeEm = null;

  return criarRetrato({
    nome: "rd_conversas", env, hoje, publicar, registrar, agora,
    ligado: estaLigado,
    async buscar(dia) {
      if (!equipe || agora() - equipeEm >= EQUIPE_VALE_MINUTOS * 60_000) {
        equipe = await lerEquipe(env);
        equipeEm = agora();
      }
      return resumoDasConversas(env, { inicio: primeiroDoMes(dia), fim: dia, fuso, equipe });
    },
  });
}
