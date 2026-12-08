import { randomUUID } from "node:crypto";
import { somarDias } from "./tempo.js";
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
  const base = `(${sqlBase} OR (i.visibilidade = 'grupo' AND (i.responsavel_id = ? OR EXISTS (SELECT 1 FROM core_agendacolaborador ac WHERE ac.item_id=i.id AND ac.usuario_id=?))))`;
  parametros.push(pessoa, alcance?.conta ?? 0);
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
  const pessoas=alcance?.colaboradores||[];
  if(alcance?.modo==="conjunta"&&pessoas.length){
    const marcas=pessoas.map(()=>"?").join(",");
    extra += ` AND (i.visibilidade='todos' OR (i.visibilidade='pessoal' AND i.responsavel_id=?) OR (i.visibilidade<>'pessoal' AND (i.responsavel_id IN (SELECT id FROM core_responsavel WHERE usuario_id IN (${marcas})) OR EXISTS (SELECT 1 FROM core_agendacolaborador ac WHERE ac.item_id=i.id AND ac.usuario_id IN (${marcas})))))`;
    parametros.push(pessoa,...pessoas,...pessoas);
  }
  return { sql: base + extra, parametros };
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
  const colaboradores=modo==="conjunta"?await colaboradoresDisponiveis(banco):[];
  const grupos=modo==="conjunta"?await gruposDaAgenda(banco,alcance.conta):[];
  let grupo=null, pessoas=[];
  if(modo==="conjunta"){
    if(query.grupo!==undefined){
      if(typeof query.grupo!=="string")return null;
      grupo=grupos.find(g=>g.id===query.grupo);
      if(!grupo)return null;
      pessoas=grupo.colaboradores;
    }else if(query.colaboradores!==undefined){
      pessoas=idsColaboradores(query.colaboradores);
      if(!pessoas||pessoas.some(id=>!colaboradores.some(c=>c.id===id)))return null;
    }
  }
  const explicito = query.modo !== undefined || bruto !== undefined || pessoas.length || grupo;
  const parametros = new URLSearchParams();
  if (explicito) { parametros.set("modo", modo); if (ids.length) parametros.set("equipes", ids.join(",")); }
  if(grupo)parametros.set("grupo",grupo.id);
  else if(pessoas.length)parametros.set("colaboradores",pessoas.join(","));
  return { modo,minhas,equipes,selecionadas:ids,colaboradores,grupos,grupo,pessoas,contexto:parametros.toString(),alcance:{...alcance,modo,equipes:ids,colaboradores:pessoas} };
}

export function idsColaboradores(bruto){
 const lista=bruto===undefined?[]:[].concat(bruto).flatMap(x=>String(x).split(","));
 if(lista.length>100||lista.some(x=>!/^\d{1,10}$/.test(x)||Number(x)<=0))return null;
 return [...new Set(lista.map(Number))];
}
export async function colaboradoresDisponiveis(banco){
 return banco.consultar("SELECT u.id,r.nome FROM auth_user u JOIN core_responsavel r ON r.usuario_id=u.id WHERE u.is_active=1 ORDER BY r.nome,u.id");
}
export async function colaboradoresDoItem(banco,id){
 return banco.consultar("SELECT u.id,r.nome FROM core_agendacolaborador a JOIN auth_user u ON u.id=a.usuario_id JOIN core_responsavel r ON r.usuario_id=u.id WHERE a.item_id=? ORDER BY r.nome,u.id",[id]);
}
export async function definirColaboradoresDoItem(tx,id,visibilidade,pessoas){
 const ids=idsColaboradores(pessoas);
 if(visibilidade==="grupo"){
  if(!ids?.length)throw new Error("Escolha colaboradores válidos.");
  const ativos=await colaboradoresDisponiveis(tx);
  if(ids.some(uid=>!ativos.some(c=>c.id===uid)))throw new Error("Colaborador indisponível.");
 }
 await tx.executar("DELETE FROM core_agendacolaborador WHERE item_id=?",[id]);
 if(visibilidade==="grupo")for(const uid of ids)await tx.executar("INSERT INTO core_agendacolaborador(item_id,usuario_id) VALUES (?,?)",[id,uid]);
}
export async function gruposDaAgenda(banco,conta){
 if(!conta)return [];
 const rows=await banco.consultar("SELECT g.id,g.nome,m.usuario_id FROM core_agendagrupo g LEFT JOIN core_agendagrupomembro m ON m.grupo_id=g.id LEFT JOIN auth_user u ON u.id=m.usuario_id WHERE g.dono_id=? AND (m.usuario_id IS NULL OR u.is_active=1) ORDER BY g.nome,g.id,m.usuario_id",[conta]);
 const grupos=new Map();
 for(const r of rows){if(!grupos.has(r.id))grupos.set(r.id,{id:r.id,nome:r.nome,colaboradores:[]});if(r.usuario_id)grupos.get(r.id).colaboradores.push(r.usuario_id);}
 return [...grupos.values()].filter(g=>g.colaboradores.length);
}
export async function salvarGrupoAgenda(banco,conta,nome,ids){
 const id=randomUUID();
 await banco.transacao(async tx=>{
  const n=await tx.um("SELECT COUNT(*) AS n FROM core_agendagrupo WHERE dono_id=?",[conta]);
  if(Number(n.n)>=30)throw new Error("Limite de 30 grupos.");
  await tx.executar("INSERT INTO core_agendagrupo(id,dono_id,nome) VALUES (?,?,?)",[id,conta,nome]);
  for(const uid of ids)await tx.executar("INSERT INTO core_agendagrupomembro(grupo_id,usuario_id) VALUES (?,?)",[id,uid]);
 });
 return id;
}
export function linkGoogleAgenda({titulo,data,hora,inicio,fim}){
 const u=new URL("https://calendar.google.com/calendar/r/eventedit");
 u.searchParams.set("action","TEMPLATE");u.searchParams.set("text",String(titulo));
 const stamp=ms=>new Date(Number(ms)).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
 if(inicio!=null&&fim!=null)u.searchParams.set("dates",stamp(inicio)+"/"+stamp(fim));
 else if(hora){
  const start=Date.parse(String(data).slice(0,10)+"T"+String(hora).slice(0,5)+":00-03:00");
  u.searchParams.set("dates",stamp(start)+"/"+stamp(start+3600000));
 }else u.searchParams.set("dates",String(data).replace(/-/g,"")+"/"+somarDias(data,1).replace(/-/g,""));
 u.searchParams.set("ctz","America/Sao_Paulo");
 return u.toString();
}
