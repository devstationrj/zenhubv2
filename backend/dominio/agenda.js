import { podeAdministrar } from "./permissoes.js";

const MODOS_AGENDA = ["pessoal", "equipe", "conjunta"];
export function alcanceDaAgenda(usuario) {
  return { pessoa: usuario?.responsavel?.id ?? 0, todasAsEquipes: podeAdministrar(usuario), conta: usuario?.id ?? 0 };
}

export function filtroDaAgenda(alcance) {
  const { pessoa, todasAsEquipes } = alcance ?? { pessoa: 0, todasAsEquipes: true };
  const membro = "SELECT equipe_id FROM core_equipemembro WHERE pessoa_id = ?";
  const sqlBase = todasAsEquipes
    ? "(i.visibilidade IN ('todos', 'equipe', 'conjunta') OR (i.visibilidade = 'pessoal' AND i.responsavel_id = ?))"
    : `(i.visibilidade = 'todos' OR (i.visibilidade = 'pessoal' AND i.responsavel_id = ?) OR (i.visibilidade = 'equipe' AND i.equipe_id IN (${membro}))
      OR (i.visibilidade = 'conjunta' AND (i.responsavel_id = ? OR i.id IN (SELECT item_id FROM core_agendaequipe WHERE equipe_id IN (${membro})))))`;
  const parametros = todasAsEquipes ? [pessoa] : [pessoa, pessoa, pessoa, pessoa];
  let extra = "";
  if (alcance?.modo === "pessoal") {
    extra = " AND i.visibilidade = 'pessoal' AND i.responsavel_id = ?"; parametros.push(pessoa);
  } else if (alcance?.modo === "equipe" || (alcance?.modo === "conjunta" && alcance.equipes?.length)) {
    const ids = alcance.equipes || [];
    if (!ids.length) return { sql: "1 = 0", parametros: [] };
    const marcas = ids.map(() => "?").join(",");
    // A conjunta reúne calendários e mantém os itens pessoais visíveis só ao próprio dono.
    extra = ` AND (i.visibilidade = 'todos' ${alcance.modo === "conjunta" ? "OR (i.visibilidade = 'pessoal' AND i.responsavel_id = ?)" : ""}
      OR (i.visibilidade = 'equipe' AND i.equipe_id IN (${marcas})) OR (i.visibilidade = 'conjunta' AND i.id IN (SELECT item_id FROM core_agendaequipe WHERE equipe_id IN (${marcas}))))`;
    if (alcance.modo === "conjunta") parametros.push(pessoa);
    parametros.push(...ids, ...ids);
  }
  return { sql: sqlBase + extra, parametros };
}

/** Armazena só vínculos da agenda conjunta, dentro da mesma transação do evento. */
export async function definirEquipesDoItem(tx, id, visibilidade, equipes) {
  const ids = [...new Set(Array.isArray(equipes) ? equipes : [])];
  if (visibilidade === "conjunta") {
    if (!ids.length || ids.length > 100 || ids.some((i) => !Number.isSafeInteger(i) || i <= 0)) throw new Error("Escolha equipes válidas para a agenda conjunta.");
    const existentes = await tx.um(`SELECT COUNT(*) AS n FROM core_equipe WHERE id IN (${ids.map(() => "?").join(",")})`, ids);
    if (Number(existentes.n) !== ids.length) throw new Error("Uma das equipes não existe mais. Confira o compartilhamento.");
  }
  await tx.executar("DELETE FROM core_agendaequipe WHERE item_id = ?", [id]);
  if (visibilidade === "conjunta") for (const equipe_id of ids) await tx.inserir("core_agendaequipe", { item_id: id, equipe_id }, { retorno: null });
}

export async function equipesDoItem(banco, id) {
  return banco.consultar("SELECT e.id, e.nome, e.cor FROM core_agendaequipe a JOIN core_equipe e ON e.id = a.equipe_id WHERE a.item_id = ? ORDER BY e.nome", [id]);
}

/** Opções de visualização não concedem acesso ao calendário interno de outra equipe. */
export async function contextoDaAgenda(banco, usuario, query = {}) {
  const alcance = alcanceDaAgenda(usuario);
  const equipes = await banco.consultar("SELECT id, nome, cor FROM core_equipe ORDER BY nome");
  const minhasIds = new Set((await banco.consultar("SELECT equipe_id FROM core_equipemembro WHERE pessoa_id = ?", [alcance.pessoa])).map((e) => e.equipe_id));
  const minhas = equipes.filter((e) => alcance.todasAsEquipes || minhasIds.has(e.id));
  const modo = MODOS_AGENDA.includes(query.modo) ? query.modo : "conjunta";
  const bruto = query.equipes ?? (modo === "equipe" ? query.equipe : undefined);
  const pedidas = bruto === undefined ? [] : [].concat(bruto).flatMap((s) => String(s).split(","));
  if (pedidas.length > 100 || pedidas.some((s) => !/^\d{1,10}$/.test(s))) return null;
  let ids = [...new Set(pedidas.map(Number))];
  if (ids.some((id) => !equipes.some((e) => e.id === id))) return null;
  if (modo === "equipe") {
    if (ids.length > 1 || ids.some((id) => !minhas.some((e) => e.id === id))) return null;
    if (!ids.length && minhas.length) ids = [minhas[0].id];
  }
  if (modo === "pessoal") ids = [];
  const explicito = query.modo !== undefined || bruto !== undefined;
  const parametros = new URLSearchParams();
  if (explicito) { parametros.set("modo", modo); if (ids.length) parametros.set("equipes", ids.join(",")); }
  return { modo, minhas, equipes, selecionadas: ids, contexto: parametros.toString(), alcance: { ...alcance, modo, equipes: ids } };
}
