import { autorAtual } from "./autor.js";
import { CORES_EQUIPE } from "./modelos.js";
import { agoraParaBanco } from "./tempo.js";

const cores = new Set([...CORES_EQUIPE.map(([v]) => v), "amarelo"]);
export function etiquetasDoCartao(valor) {
  let lista = valor;
  if (typeof lista === "string") {
    try { lista = JSON.parse(lista); } catch { lista = lista.split(","); }
  }
  if (!Array.isArray(lista)) return [];
  return lista.slice(0, 12).map((e) => ({
    nome: String(typeof e === "string" ? e : e?.nome ?? "").trim().slice(0, 40),
    cor: cores.has(e?.cor) ? e.cor : "azul",
  })).filter((e) => e.nome);
}
export const etiquetasParaBanco = (valor) => JSON.stringify(etiquetasDoCartao(valor));

/** Contadores e pessoas em lote: o kanban nao faz uma consulta por cartao. */
export async function enriquecerCartoes(banco, cartoes) {
  if (!cartoes.length) return cartoes;
  const ids = cartoes.map((c) => c.id);
  const marcas = ids.map(() => "?").join(",");
  const itens = await banco.consultar(`SELECT cartao_id, COUNT(*) AS n, SUM(feito) AS feitos FROM core_cartaoitem WHERE cartao_id IN (${marcas}) GROUP BY cartao_id`, ids);
  const comentarios = await banco.consultar(`SELECT cartao_id, COUNT(*) AS n FROM core_cartaocomentario WHERE cartao_id IN (${marcas}) GROUP BY cartao_id`, ids);
  const responsaveis = await banco.consultar(`SELECT u.id, u.username, r.nome, r.foto FROM auth_user u LEFT JOIN core_responsavel r ON r.usuario_id = u.id WHERE u.id IN (SELECT responsavel_id FROM core_cartao WHERE id IN (${marcas}))`, ids);
  return cartoes.map((c) => {
    let extras_trello = {};
    try { extras_trello = JSON.parse(c.extras_trello || "{}"); } catch { /* dados antigos sem extras */ }
    const check = itens.find((i) => i.cartao_id === c.id);
    const responsavel = responsaveis.find((u) => u.id === c.responsavel_id);
    return { ...c, extras_trello, etiquetas_lista: etiquetasDoCartao(c.etiquetas), checklist_total: Number(check?.n ?? 0), checklist_feitos: Number(check?.feitos ?? 0), comentarios_total: Number(comentarios.find((i) => i.cartao_id === c.id)?.n ?? 0), responsavel_nome: responsavel?.nome || responsavel?.username || "", responsavel_foto: responsavel?.foto || "" };
  });
}

export async function registrarAtividade(banco, cartaoId, texto, usuarioId = autorAtual()?.id ?? null) {
  return banco.inserir("core_cartaoatividade", { cartao_id: cartaoId, usuario_id: usuarioId, texto: String(texto).slice(0, 500), criado_em: agoraParaBanco() });
}

export async function colaboracaoDoCartao(banco, cartaoId) {
  const itens = await banco.consultar("SELECT * FROM core_cartaoitem WHERE cartao_id = ? ORDER BY posicao, id", [cartaoId]);
  const grupos = new Map();
  for (const i of itens) {
    if (!grupos.has(i.grupo)) grupos.set(i.grupo, { nome: i.grupo, itens: [], feitos: 0 });
    const g = grupos.get(i.grupo);
    g.itens.push({ ...i, feito: Boolean(i.feito) });
    if (i.feito) g.feitos++;
  }
  const comAutor = (tabela) => `SELECT x.*, u.username, r.nome, r.foto FROM ${tabela} x LEFT JOIN auth_user u ON u.id = x.usuario_id LEFT JOIN core_responsavel r ON r.usuario_id = u.id WHERE x.cartao_id = ? ORDER BY x.id DESC`;
  const comentarios = await banco.consultar(comAutor("core_cartaocomentario"), [cartaoId]);
  const atividades = await banco.consultar(`${comAutor("core_cartaoatividade")} LIMIT 80`, [cartaoId]);
  const links = await banco.consultar("SELECT * FROM core_cartaolink WHERE cartao_id = ? ORDER BY id", [cartaoId]);
  return { checklists: [...grupos.values()], comentarios, atividades, links };
}

export async function contasDoCartao(banco, cartaoId) {
  const c = await banco.um("SELECT q.id, q.dono_id, l.id AS lista_id FROM core_cartao c JOIN core_lista l ON l.id = c.lista_id JOIN core_quadro q ON q.id = l.quadro_id WHERE c.id = ?", [cartaoId]);
  if (!c) return [];
  const ids = await banco.consultar(`SELECT usuario_id AS id FROM core_quadromembro WHERE quadro_id = ?
    UNION SELECT cm.usuario_id AS id FROM core_mensagem m JOIN core_conversa cv ON cv.id = m.conversa_id JOIN core_conversamembro cm ON cm.conversa_id = cv.id WHERE m.ref_id = ? AND m.tipo = 'cartao' AND cv.tipo = 'direta' AND cm.usuario_id <> m.usuario_id`, [c.id, cartaoId]);
  const listas = await banco.consultar("SELECT usuario_id AS id FROM core_listamembro WHERE lista_id = ?", [c.lista_id]);
  const contas = [...new Set([c.dono_id, ...ids.map((l) => l.id), ...listas.map((l) => l.id)])];
  return banco.consultar(`SELECT u.id, u.username, r.nome, r.foto FROM auth_user u LEFT JOIN core_responsavel r ON r.usuario_id = u.id WHERE u.is_active = 1 AND u.id IN (${contas.map(() => "?").join(",")}) ORDER BY u.username`, contas);
}
