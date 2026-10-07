// RD Station Marketing: o mes do marketing — as conversoes de cada pagina,
// formulario e pop-up, as campanhas de e-mail, os e-mails dos fluxos de
// automacao e, se o plano deixar, o funil (visitantes, leads, oportunidades).
//
// Precisa de um aplicativo privado na RD App Store (appstore.rdstation.com >
// App Publisher): RD_CLIENT_ID e RD_CLIENT_SECRET saem dele, e o RD_REFRESH_TOKEN
// sai de rodar uma vez `node backend/cli.js rd-marketing-token`. A "chave de API"
// do RD Marketing NAO serve aqui: ela so envia conversoes, e os relatorios
// respondem 401 a ela (conferido em 07/10/2026).
//
// O refresh token nao expira; com ele se pede um access token, que vale 24 horas
// e fica so na memoria. Nada disso vai para mensagem de erro (http.js).
//
// O que sai daqui sao SO contagens e nomes de ativos de marketing (landing page,
// campanha de e-mail, fluxo de automacao). Nenhum contato e lido: dado de lead e
// pessoal (LGPD).
//
// O que o plano da Zen deixa ler (conferido em 07/10/2026): conversoes, e-mails
// de campanha e de fluxo, so do periodo que comeca ate 45 dias atras. O funil
// (visitantes, leads, oportunidades) responde 401 FORBIDDEN; a secao segue sem ele.
//
// Mesmas regras do funil do CRM (rd_crm.js): so busca enquanto alguem olha as
// Metricas, o numero vale 5 minutos, nunca duas buscas a menos de 30 segundos, e
// a tela nunca espera a API — quando o novo resumo chega, o servidor avisa pelo
// assunto "canais" e o bloco se troca sozinho.

import { primeiroDoMes, somarDias } from "../dominio/tempo.js";
import { pedirJson } from "./http.js";

export const VARIAVEIS = ["RD_CLIENT_ID", "RD_CLIENT_SECRET", "RD_REFRESH_TOKEN"];
const API = "https://api.rd.services";
export const VALIDADE_MINUTOS = 5;
export const PISO_SEGUNDOS = 30;
// Quantos ativos e campanhas a tela mostra (os de mais conversao/envio primeiro).
const NA_LISTA = 8;

export const estaLigado = (env) => VARIAVEIS.every((v) => Boolean(env[v]?.trim()));

/** Troca o refresh token por um access token: { token, expiraEm } (ms). */
export async function pedirAcesso(env, agora = Date.now()) {
  const r = await pedirJson(`${API}/auth/token`, {
    metodo: "POST",
    json: {
      client_id: env.RD_CLIENT_ID.trim(),
      client_secret: env.RD_CLIENT_SECRET.trim(),
      refresh_token: env.RD_REFRESH_TOKEN.trim(),
    },
  });
  if (!r.access_token) throw new Error("o RD Station Marketing não devolveu o acesso");
  const segundos = Number(r.expires_in) || 86_400;
  // Uma folga de 10 minutos: melhor renovar antes que receber 401 no meio.
  return { token: r.access_token, expiraEm: agora + Math.max(60, segundos - 600) * 1000 };
}

const pedir = (token, caminho, params) =>
  pedirJson(`${API}${caminho}?${new URLSearchParams(params)}`, {
    cabecalhos: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });

const contagem = (n) => Math.max(0, Math.round(Number(n) || 0));
const taxa = (parte, todo) => (todo > 0 ? Math.round((parte / todo) * 1000) / 10 : null);
const texto = (valor, padrao) => String(valor ?? "").trim().slice(0, 120) || padrao;

/**
 * Um relatorio que o plano da conta pode nao incluir: o RD responde 401/403
 * ("You do not have access to this resource") e a secao segue sem ele. Qualquer
 * outra falha (rede, RD fora do ar) continua derrubando a busca.
 */
const seOPlanoDeixar = (promessa) => promessa.catch((e) => {
  if (/HTTP 40[13]/.test(e.message)) return null;
  throw e;
});

/** Abertura e cliques de varios e-mails juntos: media pesada pelos entregues. */
function somarEmails(lista) {
  const entregues = lista.reduce((t, e) => t + e.entregues, 0);
  const media = (campo) => (entregues
    ? Math.round((lista.reduce((t, e) => t + (e[campo] ?? 0) * e.entregues, 0) / entregues) * 10) / 10
    : null);
  return { entregues, abertura: media("abertura"), cliques: media("cliques") };
}

const CAMPOS_DO_FUNIL = {
  visitantes: "visitors_count",
  conversoes: "contacts_count",
  qualificados: "qualified_contacts_count",
  oportunidades: "opportunities_count",
  vendas: "sales_count",
};
const zerado = () => Object.fromEntries(Object.keys(CAMPOS_DO_FUNIL).map((c) => [c, 0]));
const lerPonto = (p) => Object.fromEntries(Object.entries(CAMPOS_DO_FUNIL).map(([c, campo]) => [c, contagem(p?.[campo])]));

/**
 * O funil do mes — o mesmo numero da "Analise de Canais" do RD: visitas,
 * conversoes (contatos), oportunidades e vendas, no total e dia a dia. So nos
 * planos Pro e Advanced (a API de Analise inteira e deles); no plano da Zen o RD
 * responde 401 FORBIDDEN e isto devolve null — a tela explica o que falta.
 *
 * Duas chamadas: o mes agrupado (o total, sem conta nossa) e o mes por dia (a
 * serie). A documentacao chama os numeros de "cumulativos", sem dizer se cada
 * dia vem somado aos anteriores. Se a soma dos dias nao bate com o total e o
 * ultimo dia bate, a serie veio acumulada e cada dia vira a diferenca do anterior.
 */
async function lerFunil(token, inicio, hoje) {
  const periodo = { start_date: inicio, end_date: hoje };
  const mes = await seOPlanoDeixar(pedir(token, "/platform/analytics/funnel", { ...periodo, grouped_by: "monthly" }));
  if (!mes) return null;
  const porDia = await seOPlanoDeixar(pedir(token, "/platform/analytics/funnel", { ...periodo, grouped_by: "daily" }));

  const total = zerado();
  for (const p of mes.funnel ?? []) for (const [c, n] of Object.entries(lerPonto(p))) total[c] += n;

  const lidos = new Map((porDia?.funnel ?? []).map((p) => [String(p.reference_day ?? "").slice(0, 10), lerPonto(p)]));
  const dias = [];
  for (let d = inicio; d <= hoje; d = somarDias(d, 1)) dias.push({ dia: d, ...(lidos.get(d) ?? zerado()) });

  const chaves = Object.keys(CAMPOS_DO_FUNIL);
  const ultimo = dias.at(-1);
  const naoFecham = chaves.filter((c) => dias.reduce((s, d) => s + d[c], 0) !== total[c]);
  if (naoFecham.length && naoFecham.every((c) => ultimo[c] === total[c])) {
    for (let i = dias.length - 1; i > 0; i--) {
      for (const c of chaves) dias[i][c] = Math.max(0, dias[i][c] - dias[i - 1][c]);
    }
  }
  return { ...total, taxa: taxa(total.conversoes, total.visitantes), dias };
}

/**
 * O resumo do mes ate `hoje` (AAAA-MM-DD): o funil (se o plano deixar), as
 * conversoes por ativo, as campanhas de e-mail e os e-mails dos fluxos de
 * automacao. So o mes atual: no plano da Zen o RD recusa periodo que comece
 * mais de 45 dias atras (conferido em 07/10/2026), entao nao ha "12 meses".
 * Levanta Error (sem segredo na mensagem) se a API falhar.
 */
export async function resumoDoMarketing(token, { hoje }) {
  const inicio = primeiroDoMes(hoje);
  const periodo = { start_date: inicio, end_date: hoje };

  const doFunil = await lerFunil(token, inicio, hoje);

  const conversoes = await pedir(token, "/platform/analytics/conversions", periodo);
  const ativos = (conversoes.conversions ?? [])
    .map((a) => ({
      nome: texto(a.asset_identifier, "Sem nome"),
      tipo: { LandingPage: "Landing page", Popup: "Pop-up", Forms: "Formulário" }[a.asset_type] ?? texto(a.asset_type, "Ativo"),
      visitas: contagem(a.visits_count),
      conversoes: contagem(a.conversions_count),
    }))
    .filter((a) => a.visitas || a.conversoes)
    .map((a) => ({ ...a, taxa: taxa(a.conversoes, a.visitas) }))
    .sort((a, b) => b.conversoes - a.conversoes || b.visitas - a.visitas || a.nome.localeCompare(b.nome, "pt-BR"));

  const emails = await pedir(token, "/platform/analytics/emails", periodo);
  const campanhas = (emails.emails ?? [])
    .map((c) => {
      const entregues = contagem(c.email_delivered_count);
      return {
        nome: texto(c.campaign_name, "Sem nome"),
        enviado_em: String(c.send_at ?? "").slice(0, 10),
        entregues,
        abertura: taxa(contagem(c.email_opened_count), entregues),
        cliques: taxa(contagem(c.email_clicked_count), entregues),
      };
    })
    .sort((a, b) => b.enviado_em.localeCompare(a.enviado_em) || b.entregues - a.entregues);

  const automacao = await seOPlanoDeixar(pedir(token, "/platform/analytics/workflow_emails", periodo));
  const fluxos = (automacao?.workflow_email_statistics ?? [])
    .map((e) => {
      const entregues = contagem(e.email_delivered_count);
      return {
        fluxo: texto(e.workflow_name, "Sem nome"),
        nome: texto(e.email_name, "Sem nome"),
        entregues,
        abertura: taxa(contagem(e.email_opened_unique_count), entregues),
        cliques: taxa(contagem(e.email_clicked_unique_count), entregues),
      };
    })
    .filter((e) => e.entregues)
    .sort((a, b) => b.entregues - a.entregues || a.fluxo.localeCompare(b.fluxo, "pt-BR"));

  const visitas = ativos.reduce((t, a) => t + a.visitas, 0);
  const convertidos = ativos.reduce((t, a) => t + a.conversoes, 0);
  return {
    inicio,
    fim: hoje,
    funil: doFunil,
    conversoes_no_mes: convertidos,
    visitas_no_mes: visitas,
    taxa_no_mes: taxa(convertidos, visitas),
    ativos: ativos.slice(0, NA_LISTA),
    total_ativos: ativos.length,
    campanhas: campanhas.slice(0, NA_LISTA),
    total_campanhas: campanhas.length,
    fluxos: fluxos.slice(0, NA_LISTA),
    total_fluxos: fluxos.length,
    email: somarEmails([...campanhas, ...fluxos]),
  };
}

/**
 * O servico que a tela usa. `atual()` devolve na hora o que tem (ou null) e, se
 * o resumo estiver velho, dispara a busca por tras; quando ela termina,
 * `publicar("canais")` faz a tela se atualizar.
 */
export function criarPainelDoMarketing({ env = process.env, hoje, publicar = () => {}, registrar = console, agora = () => Date.now() }) {
  let resumo = null;
  let buscadoEm = null;
  let tentouEm = null;
  let erro = null;
  let emAndamento = null;
  let acesso = null;   // { token, expiraEm } — so na memoria

  async function buscar() {
    tentouEm = agora();
    try {
      if (!acesso || agora() >= acesso.expiraEm) acesso = await pedirAcesso(env, agora());
      resumo = await resumoDoMarketing(acesso.token, { hoje: hoje() });
      buscadoEm = agora();
      erro = null;
    } catch (e) {
      erro = e.message;
      // Acesso recusado (revogado, expirado antes da hora): a proxima busca pede outro.
      if (/HTTP 401/.test(e.message)) acesso = null;
      registrar.error(`[rd_marketing] busca falhou: ${e.message}`);
    } finally {
      emAndamento = null;
    }
    publicar("canais");
  }

  function precisaBuscar() {
    if (!estaLigado(env) || emAndamento) return false;
    if (tentouEm !== null && agora() - tentouEm < PISO_SEGUNDOS * 1000) return false;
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
    esperar: () => emAndamento ?? Promise.resolve(),
  };
}
