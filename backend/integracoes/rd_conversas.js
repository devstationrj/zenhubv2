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
    });
  }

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
