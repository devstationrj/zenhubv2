// A inicial acompanha o trabalho e o uso de cada conta. Guarda apenas um
// contador por area: sem titulos, enderecos visitados ou dados de outra pessoa.
import { bancoParaDate, instanteParaBanco } from "./tempo.js";

const SECOES = new Set(["demandas", "agenda", "esteira", "mural", "vendas", "anuncios"]);
const ORDEM = {
  diretoria: ["vendas", "anuncios", "agenda", "esteira", "mural", "demandas"],
  marketing: ["esteira", "demandas", "agenda", "mural", "vendas", "anuncios"],
  administracao: ["esteira", "demandas", "vendas", "agenda", "mural", "anuncios"],
};

export function secaoVisitada(aba, fonte) {
  if (["demandas", "agenda", "esteira", "mural"].includes(aba)) return aba;
  if (["pauta", "fluxo"].includes(aba)) return "esteira";
  if (aba === "projetos") return "esteira";
  if (aba === "metricas" && fonte === "rd_crm") return "vendas";
  if (aba === "metricas" && ["meta_ads", "google_ads"].includes(fonte)) return "anuncios";
  return null;
}

/** No maximo um acesso a cada meia hora por area, mesmo ao recarregar a pagina. */
export async function registrarUso(banco, usuarioId, secao, agora = new Date()) {
  if (!usuarioId || !SECOES.has(secao)) return;
  await banco.executar(
    `INSERT INTO core_usosecao (usuario_id, secao, acessos, ultimo_em) VALUES (?, ?, 1, ?)
     ON CONFLICT (usuario_id, secao) DO UPDATE SET
       acessos = CASE WHEN core_usosecao.ultimo_em < ? THEN 1
                      WHEN core_usosecao.acessos < 100 THEN core_usosecao.acessos + 1 ELSE 100 END,
       ultimo_em = excluded.ultimo_em
     WHERE core_usosecao.ultimo_em < ?`,
    [usuarioId, secao, instanteParaBanco(agora), instanteParaBanco(new Date(agora.getTime() - 30 * 86_400_000)), instanteParaBanco(new Date(agora.getTime() - 30 * 60_000))],
  );
}

export async function preferenciasDaVisao(banco, usuarioId) {
  const pref = await banco.um("SELECT prioridade, ordem_inicio FROM core_preferenciavisao WHERE usuario_id = ?", [usuarioId]);
  return {
    prioridade: pref?.prioridade ?? "auto",
    ordemInicio: lerOrdemInicio(pref?.ordem_inicio),
    uso: await banco.consultar("SELECT secao, acessos, ultimo_em FROM core_usosecao WHERE usuario_id = ?", [usuarioId]),
  };
}

/* A ordem dos cards do Início (18/12/2026): chaves curtas separadas por vírgula. Card que a
   conta não arrumou (novo, ou que ela passou a ver depois) entra depois dos arrumados, na
   ordem de sempre; chave que não existe mais é ignorada. Vazio = ordem automática. */
const CHAVE_CARD = /^[a-z0-9-]{1,40}$/;
function lerOrdemInicio(texto) {
  if (typeof texto !== "string" || !texto) return [];
  const chaves = texto.split(",").filter((c) => CHAVE_CARD.test(c));
  return [...new Set(chaves)].slice(0, 30);
}
export function ordenarCardsDoInicio(cards, ordem) {
  if (!ordem?.length) return cards;
  const pos = new Map(ordem.map((c, i) => [c, i]));
  return cards.map((c, i) => ({ c, i })).sort((a, b) => (pos.get(a.c.chave) ?? ordem.length + a.i) - (pos.get(b.c.chave) ?? ordem.length + b.i)).map((x) => x.c);
}
export async function salvarOrdemInicio(banco, usuarioId, texto) {
  const bruto = typeof texto === "string" ? texto : "";
  const ordem = bruto ? lerOrdemInicio(bruto) : [];
  if (bruto && (!ordem.length || ordem.length !== bruto.split(",").length)) return false;
  await banco.executar(
    `INSERT INTO core_preferenciavisao (usuario_id, ordem_inicio) VALUES (?, ?)
     ON CONFLICT (usuario_id) DO UPDATE SET ordem_inicio = excluded.ordem_inicio`, [usuarioId, ordem.join(",")],
  );
  return true;
}

export async function salvarPrioridade(banco, usuarioId, prioridade) {
  if (prioridade !== "auto" && !SECOES.has(prioridade)) return false;
  await banco.executar(
    `INSERT INTO core_preferenciavisao (usuario_id, prioridade) VALUES (?, ?)
     ON CONFLICT (usuario_id) DO UPDATE SET prioridade = excluded.prioridade`, [usuarioId, prioridade],
  );
  return true;
}

/** Urgencia primeiro, depois trabalho existente e frequencia recente; perfil desempata. */
export function organizarVisao({ secoes, perfil, preferencias, demandas, visao, trabalho, avisos, ligada, agora = new Date() }) {
  const atividade = {
    demandas: demandas.n_quadros + demandas.recentes.length,
    agenda: visao.hoje_agenda.length + visao.proximos.length + visao.projetos_ativos,
    esteira: trabalho?.n_abertos ?? 0,
    mural: avisos.length,
    vendas: ligada.vendas ? 1 : 0,
    anuncios: ligada.anuncios ? 1 : 0,
  };
  const urgencia = {
    demandas: demandas.atrasadas * 20 + demandas.vencem_logo * 5,
    esteira: (trabalho?.n_atrasados ?? 0) * 20 + (trabalho?.atencao.length ?? 0) * 5,
    agenda: visao.hoje_agenda.length * 5,
  };
  const frentes = secoes.filter((s) => s.chave !== "tudo").map((s) => {
    const uso = preferencias.uso.find((u) => u.secao === s.chave);
    const ultima = uso && (uso.ultimo_em instanceof Date ? uso.ultimo_em : bancoParaDate(uso.ultimo_em));
    const idade = ultima ? Math.max(0, (agora - ultima) / 86_400_000) : 30;
    const frequencia = uso ? Math.min(Number(uso.acessos), 20) * Math.max(0, 1 - idade / 30) : 0;
    const fixada = preferencias.prioridade === s.chave;
    const n = atividade[s.chave];
    return {
      ...s, ligada: ligada[s.chave] ?? true, mostrar: Boolean(n) || (fixada && (ligada[s.chave] ?? true)), fixada,
      pontos: (fixada ? 1_000_000 : 0) + Math.min(urgencia[s.chave] ?? 0, 100) * 100 + (n ? 20 : 0) + frequencia * 3,
      motivo: fixada ? "Sua prioridade escolhida" : urgencia[s.chave] ? "Há itens para acompanhar agora" : frequencia ? "Entre as áreas que você mais usa" : "Seu trabalho em andamento",
    };
  }).sort((a, b) => b.pontos - a.pontos || ORDEM[perfil].indexOf(a.chave) - ORDEM[perfil].indexOf(b.chave));
  return {
    frentes: Object.fromEntries(frentes.map((s) => [s.chave, s])),
    ordem: Object.fromEntries(frentes.map((s, i) => [s.chave, i])),
    sequencia: frentes.map((s) => s.chave),
    atalhos: frentes.filter((s) => s.mostrar || s.fixada).slice(0, 3),
    tem_atividade: frentes.some((s) => atividade[s.chave] > 0),
    prioridade: preferencias.prioridade,
  };
}
