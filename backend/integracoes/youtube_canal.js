// YouTube: o retrato do canal para a aba YouTube das Metricas — visualizacoes e
// interacoes (curtidas + comentarios), mes a mes, e os videos que mais renderam.
//
// Precisa de YOUTUBE_API_KEY e YOUTUBE_CHANNEL_ID no .env. O ID pode ser o de
// verdade (UC...), o @ do canal ou o endereco do canal: o Studio mostra o
// primeiro, mas quem cuida do canal costuma saber de cor so o segundo.
//
// A chave de API so le o que e publico. Por isso o "mes a mes" aqui e dos
// videos PUBLICADOS em cada mes (quanto cada leva de videos rendeu ate hoje),
// e nao das visualizacoes que o canal teve em cada mes — isso so o YouTube
// Analytics da, e ele pede login (OAuth) de quem e dono do canal.
//
// Mesmas regras do funil do CRM (rd_crm.js): so busca enquanto alguem olha as
// Metricas, o retrato vale 5 minutos, nunca duas buscas a menos de 30 segundos,
// e a tela nunca espera a API — quando o novo retrato chega, o servidor avisa
// pelo assunto "canais" e o bloco se troca sozinho. Fica so na memoria.
//
// Custo de cota: 1 unidade por pagina de 50 videos (lista e estatisticas), ou
// seja ~21 unidades num canal de 500 videos, contra 10.000 por dia.

import { primeiroDoMes } from "../dominio/tempo.js";
import { pedirJson } from "./http.js";
import { inteiro } from "./valores.js";

const API = "https://www.googleapis.com/youtube/v3";
// Teto de videos lidos por busca (10 paginas de 50). Canal maior que isso fica
// com os totais do canal certos e o "mes a mes" so dos 500 mais novos.
const MAX_PAGINAS = 10;
export const VARIAVEIS = ["YOUTUBE_API_KEY", "YOUTUBE_CHANNEL_ID"];
export const VALIDADE_MINUTOS = 5;
export const PISO_SEGUNDOS = 30;
export const MESES = 12;

export const estaLigado = (env) => VARIAVEIS.every((v) => Boolean(env[v]?.trim()));

/**
 * Como perguntar pelo canal: { id: "UC..." } ou { forHandle: "@nome" }.
 * Aceita o ID, o @ e o endereco do canal (youtube.com/@nome ou /channel/UC...).
 */
export function filtroDoCanal(valor) {
  const texto = String(valor ?? "").trim();
  const porId = /(?:^|\/channel\/)(UC[\w-]+)/.exec(texto);
  if (porId) return { id: porId[1] };
  const porArroba = /(?:^|\/)@([\w.-]+)/.exec(texto);
  if (porArroba) return { forHandle: `@${porArroba[1]}` };
  return { forHandle: texto.startsWith("@") ? texto : `@${texto}` };
}

const pedir = (env, caminho, params) =>
  pedirJson(`${API}/${caminho}?${new URLSearchParams({ ...params, key: env.YOUTUBE_API_KEY })}`);

/** Os ultimos `n` meses, do mais velho ao atual, como AAAA-MM-01. */
function ultimosMeses(hoje, n) {
  const [ano, mes] = primeiroDoMes(hoje).split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(ano, mes - 1 - (n - 1 - i), 1));
    return d.toISOString().slice(0, 10);
  });
}

/**
 * Busca o canal e os videos dele. Levanta Error (sem a chave na mensagem) se
 * o canal nao existe ou a API recusa.
 */
export async function resumoDoCanal(env, { hoje, meses = MESES }) {
  const canais = await pedir(env, "channels", {
    part: "snippet,statistics,contentDetails",
    ...filtroDoCanal(env.YOUTUBE_CHANNEL_ID),
  });
  const canal = (canais.items ?? [])[0];
  if (!canal) throw new Error("canal não encontrado — confira o YOUTUBE_CHANNEL_ID");

  // Os envios do canal ficam numa playlist propria, do mais novo ao mais velho.
  const envios = canal.contentDetails?.relatedPlaylists?.uploads;
  const ids = [];
  let pagina;
  let paginas = 0;
  let incompleto = false;
  while (envios) {
    const corpo = await pedir(env, "playlistItems", {
      part: "contentDetails", playlistId: envios, maxResults: "50", ...(pagina ? { pageToken: pagina } : {}),
    });
    for (const item of corpo.items ?? []) {
      if (item.contentDetails?.videoId) ids.push(item.contentDetails.videoId);
    }
    pagina = corpo.nextPageToken;
    paginas += 1;
    if (!pagina) break;
    if (paginas >= MAX_PAGINAS) {
      incompleto = true;
      break;
    }
  }

  const videos = [];
  for (let i = 0; i < ids.length; i += 50) {
    const corpo = await pedir(env, "videos", { part: "snippet,statistics", id: ids.slice(i, i + 50).join(",") });
    for (const v of corpo.items ?? []) {
      const e = v.statistics ?? {};
      // Curtidas e comentarios podem estar desligados no video: a API so omite o campo.
      const curtidas = e.likeCount === undefined ? 0 : inteiro(e.likeCount, "likeCount");
      const comentarios = e.commentCount === undefined ? 0 : inteiro(e.commentCount, "commentCount");
      videos.push({
        id: v.id,
        titulo: String(v.snippet?.title ?? "").slice(0, 200),
        publicado: String(v.snippet?.publishedAt ?? "").slice(0, 10),
        visualizacoes: e.viewCount === undefined ? 0 : inteiro(e.viewCount, "viewCount"),
        curtidas,
        comentarios,
        interacoes: curtidas + comentarios,
      });
    }
  }

  const porMes = new Map(ultimosMeses(hoje, meses).map((m) => [m, { periodo: m, visualizacoes: 0, interacoes: 0, videos: 0 }]));
  for (const v of videos) {
    const m = porMes.get(primeiroDoMes(v.publicado || "0000-01-01"));
    if (!m) continue;
    m.visualizacoes += v.visualizacoes;
    m.interacoes += v.interacoes;
    m.videos += 1;
  }

  const soma = (campo) => videos.reduce((t, v) => t + v[campo], 0);
  const e = canal.statistics ?? {};
  return {
    nome: String(canal.snippet?.title ?? "").slice(0, 120),
    inscritos: e.hiddenSubscriberCount ? null : inteiro(e.subscriberCount ?? 0, "subscriberCount"),
    visualizacoes: inteiro(e.viewCount ?? 0, "viewCount"),
    total_videos: inteiro(e.videoCount ?? 0, "videoCount"),
    curtidas: soma("curtidas"),
    comentarios: soma("comentarios"),
    interacoes: soma("interacoes"),
    // Das visualizacoes dos videos lidos (nao do canal), para a conta fechar.
    visualizacoes_lidas: soma("visualizacoes"),
    meses: [...porMes.values()],
    destaques: [...videos].sort((a, b) => b.visualizacoes - a.visualizacoes).slice(0, 5),
    lidos: videos.length,
    incompleto,
  };
}

/**
 * O servico que a tela usa. `atual()` devolve na hora o que tem e, se o
 * retrato estiver velho, dispara a busca por tras; quando ela termina,
 * `publicar("canais")` faz a tela se atualizar.
 */
export function criarPainelDoYoutube({ env = process.env, hoje, publicar = () => {}, registrar = console, agora = () => Date.now() }) {
  let resumo = null;
  let buscadoEm = null;
  let tentouEm = null;
  let erro = null;
  let emAndamento = null;

  async function buscar() {
    tentouEm = agora();
    try {
      resumo = await resumoDoCanal(env, { hoje: hoje() });
      buscadoEm = agora();
      erro = null;
    } catch (e) {
      erro = e.message;
      registrar.error(`[youtube] busca falhou: ${e.message}`);
    } finally {
      emAndamento = null;
    }
    publicar("canais");
  }

  function precisaBuscar() {
    if (!estaLigado(env) || emAndamento) return false;
    if (tentouEm !== null && agora() - tentouEm < PISO_SEGUNDOS * 1000) return false;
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
