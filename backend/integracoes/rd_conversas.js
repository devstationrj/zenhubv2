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
// Mesmas regras do funil do CRM (rd_crm.js): so busca enquanto alguem olha as
// Metricas, o numero vale 5 minutos, nunca duas buscas a menos de 30 segundos, e
// a tela nunca espera a API — quando o novo resumo chega, o servidor avisa pelo
// assunto "canais" e o bloco se troca sozinho. Fica so na memoria. A equipe (quem
// esta em qual setor) muda pouco: e lida de novo so de hora em hora.

import { primeiroDoMes, somarDias } from "../dominio/tempo.js";
import { pedirJson } from "./http.js";

export const VARIAVEIS = ["RD_CONVERSAS_TOKEN"];
const API = "https://api.tallos.com.br";
// Teto de atendentes lidos (uma chamada por atendente). Passou disso, o resumo
// avisa que esta incompleto em vez de ficar martelando a API.
const MAX_ATENDENTES = 80;
export const VALIDADE_MINUTOS = 5;
export const PISO_SEGUNDOS = 30;
export const EQUIPE_VALE_MINUTOS = 60;

export const estaLigado = (env) => Boolean(env.RD_CONVERSAS_TOKEN?.trim());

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

const contagem = (n) => Math.max(0, Math.round(Number(n) || 0));
const nota = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.round(Number(n) * 10) / 10 : null);

/** Poe em cada linha a largura da barra (% do maior), para a tela nao fazer conta. */
function comBarra(linhas, campo) {
  const maior = Math.max(1, ...linhas.map((l) => l[campo]));
  return linhas.map((l) => ({ ...l, pct: Math.round((l[campo] / maior) * 100) }));
}

/** Os dias de `inicio` a `fim`, inclusive. */
function diasEntre(inicio, fim) {
  const dias = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

/**
 * Quem atende e em que setor: [{ id, nome, setores: [{ chave, nome }] }].
 * Uma chamada para a lista e uma por atendente (a lista nao traz o setor).
 */
export async function lerEquipe(env) {
  const r = await pedir(env, "/v2/employees");
  const todos = (r.employees ?? []).filter((e) => e?.id);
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

/**
 * O servico que a tela usa. `atual()` devolve na hora o que tem (ou null) e, se
 * o resumo estiver velho, dispara a busca por tras; quando ela termina,
 * `publicar("canais")` faz a tela se atualizar.
 */
export function criarPainelDasConversas({
  env = process.env, hoje, fuso = "America/Sao_Paulo", publicar = () => {}, registrar = console, agora = () => Date.now(),
}) {
  let resumo = null;
  let buscadoEm = null;
  let tentouEm = null;
  let erro = null;
  let emAndamento = null;
  let equipe = null;      // o ultimo lerEquipe() que deu certo
  let equipeEm = null;

  async function buscar() {
    tentouEm = agora();
    const dia = hoje();
    try {
      if (!equipe || agora() - equipeEm >= EQUIPE_VALE_MINUTOS * 60_000) {
        equipe = await lerEquipe(env);
        equipeEm = agora();
      }
      resumo = await resumoDasConversas(env, { inicio: primeiroDoMes(dia), fim: dia, fuso, equipe });
      buscadoEm = agora();
      erro = null;
    } catch (e) {
      erro = e.message;
      registrar.error(`[rd_conversas] busca falhou: ${e.message}`);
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
