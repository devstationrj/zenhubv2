// O sino guarda alteracoes na agenda compartilhada e, desde 26/10/2026, o que
// acontece com as demandas de que a pessoa participa (dono do quadro, responsavel
// e quem comentou): criacao, atribuicao, conclusao, comentario e mudanca de prazo.
// O chat entra apenas como contagem viva de mensagens nao lidas, sem copiar
// mensagens para esta tabela. Cada notificacao criada tambem vai ao celular
// (push.js), se a pessoa autorizou um aparelho. Eventos antigos de outros tipos
// permanecem no banco, fora da lista/contador.

import { enviarPush } from "./push.js";
import { carregarUsuario } from "./contas.js";
import { agoraParaBanco } from "./tempo.js";
import { pleno, perfilCorporativo } from "./corporativo.js";
import { avisoCorporativoVisivel } from "./avisos-corporativos.js";
import {avisoWikiVisivel} from "./wiki-avisos.js";
import { motivosEscalonamento,papeisTI } from "./chamados.js";
import { abasDaConta,abasLiberadas,veAba } from "./configuracao.js";

const TIPOS_NO_SINO = ["agenda", "demanda", "corp_prazo", "ti_escalonamento", "corp_evento", "wiki_revisao"];
export const tiposVisiveis = req => TIPOS_NO_SINO.filter(t=>t==="wiki_revisao"?Boolean(!req.tvDedicada&&req.veAba("mural")):["corp_prazo","corp_evento"].includes(t)?Boolean(req.corp&&(req.corp.setor||pleno(req.corp))&&!req.tvDedicada):req.veAba(t==="ti_escalonamento"?"chamados":t==="demanda"?"demandas":"agenda"));
/** "tipo IN (...)" so com os tipos pedidos (os que a conta ve); sem nenhum valido, nada. */
const soTipos = (tipos) => {
  const t = (tipos ?? TIPOS_NO_SINO).filter((x) => TIPOS_NO_SINO.includes(x));
  return t.length ? `tipo IN (${t.map((x) => `'${x}'`).join(",")})` : "1 = 0";
};

export const assuntoDe = (usuarioId) => `notificacoes:${usuarioId}`;
export const ehAssuntoDeNotificacao = (assunto) => /^notificacoes:\d+$/.test(assunto);

const cortar = (texto, n) => (texto.length > n ? `${texto.slice(0, n - 1)}…` : texto);

/** O sino nao preserva uma porta de leitura depois que o acesso ao conteudo foi retirado. */
async function visiveisPara(banco, usuarioId, linhas) {
  if (!linhas.length) return [];
  const usuario = await carregarUsuario(banco, usuarioId);
  if (!usuario?.is_active) return [];
  const acessos = new Map();
  const memoWiki = new Map(); // o perfil da conta na WikiZen, lido uma vez por chamada e nao a cada aviso
  const perfil=linhas.some(n=>["corp_prazo","corp_evento"].includes(n.tipo))?await perfilCorporativo(banco,usuarioId):null;
  const corpPermitido=Boolean(perfil&&(perfil.setor||pleno(perfil))&&!usuario.senha_provisoria&&!(await banco.um("SELECT usuario_id FROM core_insights_tv WHERE usuario_id=?",[usuarioId])));
  const gestao=linhas.some(n=>n.tipo==="ti_escalonamento")&&!usuario.senha_provisoria&&!(await banco.um("SELECT usuario_id FROM core_insights_tv WHERE usuario_id=?",[usuarioId]))&&(await papeisTI(banco,usuario)).includes("gestao_ti")&&veAba(usuario,"chamados",await abasDaConta(banco,usuario,await abasLiberadas(banco)));
  const visiveis = [];
  for (const n of linhas) {
    if(n.tipo==="wiki_revisao"){
      if(n.id&&await avisoWikiVisivel(banco,usuarioId,n,memoWiki))visiveis.push(n);
      continue;
    }
    if(n.tipo==="corp_evento"){
      if(corpPermitido&&n.id&&await avisoCorporativoVisivel(banco,usuarioId,perfil,n))visiveis.push(n);
      continue;
    }
    if(n.tipo==="ti_escalonamento"){
      if(!gestao||!n.id)continue;
      const c=await banco.um("SELECT c.*,e.etapa,e.marco FROM core_ti_escalonamento e JOIN core_ti_chamado c ON c.id=e.chamado_id WHERE e.notificacao_id=? AND e.usuario_id=?",[n.id,usuarioId]);
      if(c&&motivosEscalonamento(c).some(m=>m.etapa===c.etapa&&m.marco===c.marco)&&n.link==="/chamados/"+c.id+"/")visiveis.push(n);
      continue;
    }
    if(n.tipo==="corp_prazo"){
      if(!corpPermitido||!n.id)continue;
      const d=await banco.um("SELECT d.id,d.destino FROM core_corp_lembrete l JOIN core_corp_demanda d ON d.id=l.demanda_id WHERE l.notificacao_id=? AND l.usuario_id=? AND d.responsavel_id=? AND d.prazo=l.prazo AND d.estado NOT IN ('concluida','cancelada') AND NOT EXISTS (SELECT 1 FROM core_corp_aprovacao ap WHERE ap.demanda_id=d.id AND ap.estado IN ('pendente','recusada'))",[n.id,usuarioId,usuarioId]);
      if(d&&(pleno(perfil)||perfil.setor===d.destino)&&n.link==="/trabalho/"+d.id+"/")visiveis.push(n);
      continue;
    }
    const demanda = n.tipo === "demanda" && /^\/demandas\/cartoes\/(\d+)\/$/.exec(n.link);
    const agenda = n.tipo === "agenda" && /^\/agenda\/(\d+)\/$/.exec(n.link);
    const reuniao = n.tipo === "agenda" && /^\/chat\/reunioes\/([0-9a-f-]{36})\/$/.exec(n.link);
    const chave = demanda ? `cartao:${demanda[1]}` : agenda ? `agenda:${agenda[1]}` : reuniao ? `reuniao:${reuniao[1]}` : null;
    if (chave && !acessos.has(chave)) {
      if (demanda) {
        // Carregamento tardio: quadros tambem usa notificarDemanda.
        const { acessoPeloCartao } = await import("./quadros.js");
        acessos.set(chave, Boolean(await acessoPeloCartao(banco, usuario, Number(demanda[1]))));
      } else if(reuniao) {
        acessos.set(chave,Boolean(await banco.um("SELECT a.id FROM core_meet_agenda a WHERE a.id=? AND a.oculta_agenda=0 AND (a.host_id=? OR EXISTS (SELECT 1 FROM core_meet_convite c WHERE c.reuniao_id=a.id AND c.usuario_id=?))",[reuniao[1],usuarioId,usuarioId])));
      } else {
        const { alcanceDaAgenda, detalheDoItem } = await import("./consultas.js");
        acessos.set(chave, Boolean(await detalheDoItem(banco, Number(agenda[1]), alcanceDaAgenda(usuario))));
      }
    }
    if (!chave || acessos.get(chave)) visiveis.push(n);
  }
  return visiveis;
}

/**
 * Cria a mesma notificacao para varias contas (ids repetidos e o autor ficam de fora).
 * `dados` = { tipo, texto, link }. Devolve quantas foram criadas.
 */
export async function notificar(banco, hub, contas, { tipo, texto, link = "" }, { exceto = null } = {}) {
  if (!TIPOS_NO_SINO.includes(tipo)||["corp_prazo","ti_escalonamento","corp_evento","wiki_revisao"].includes(tipo)) return 0;
  const destino = [...new Set(contas.map(Number).filter((id) => Number.isInteger(id) && id > 0 && id !== exceto))];
  if (!destino.length) return 0;
  const agora = agoraParaBanco();
  for (const usuario_id of destino) {
    await banco.inserir("core_notificacao", { usuario_id, tipo, texto: cortar(String(texto), 240), link: String(link).slice(0, 240), lida: 0, criado_em: agora }, { retorno: null });
  }
  if (hub) for (const id of destino) hub.publicar(assuntoDe(id));
  enviarPush(destino, { titulo: tipo === "agenda" ? "Agenda" : "Demandas", texto, link, tag: `${tipo}:${link}` });
  return destino.length;
}

export async function preferencias(banco,usuarioId){
 const p=await banco.um("SELECT silencio_ate,agrupar FROM core_notificacao_preferencia WHERE usuario_id=?",[usuarioId]);
 return {silencio_ate:Number(p?.silencio_ate||0),agrupar:p?Boolean(p.agrupar):true};
}
export async function salvarPreferencias(banco,hub,usuarioId,{minutos=null,agrupar=null}){
 const atual=await preferencias(banco,usuarioId),ate=minutos===null?atual.silencio_ate:minutos===0?0:Date.now()+minutos*60000;
 await banco.executar("INSERT INTO core_notificacao_preferencia(usuario_id,silencio_ate,agrupar) VALUES (?,?,?) ON CONFLICT(usuario_id) DO UPDATE SET silencio_ate=excluded.silencio_ate,agrupar=excluded.agrupar",[usuarioId,ate,Number(agrupar??atual.agrupar)]);
 hub?.publicar(assuntoDe(usuarioId));
}
export async function adiar(banco,hub,usuarioId,id,minutos,{tipos=null}={}){
 const n=await banco.um(`SELECT id,tipo,link FROM core_notificacao WHERE usuario_id=? AND id=? AND lida=0 AND ${soTipos(tipos)}`,[usuarioId,id]);
 if(!n||!(await visiveisPara(banco,usuarioId,[n])).length)return false;
 const r=await banco.executar("UPDATE core_notificacao SET adiada_ate=? WHERE usuario_id=? AND id=? AND lida=0",[minutos?Date.now()+minutos*60000:0,usuarioId,id]);
 if(r.alterados)hub?.publicar(assuntoDe(usuarioId));return Boolean(r.alterados);
}
export const categoriasNotificacao={ti_escalonamento:"Escalonamentos de TI",corp_prazo:"Prazos corporativos",corp_evento:"Ações corporativas",wiki_revisao:"WikiZen",demanda:"Demandas",agenda:"Agenda"};
const prioridadeTipo=t=>t==="ti_escalonamento"?0:t==="corp_prazo"?1:t==="corp_evento"?2:3;
export function organizarCentral(linhas,{agrupar=true}={}){
 const ordenadas=[...linhas].sort((a,b)=>Number(a.lida)-Number(b.lida)||prioridadeTipo(a.tipo)-prioridadeTipo(b.tipo)||b.id-a.id);
 const grupos=new Map();
 for(const n of ordenadas){
  // Nunca agrupa avisos genéricos de registros diferentes (ex.: /agenda/).
  const registro=/^\/(?:agenda\/\d+|demandas\/cartoes\/\d+|trabalho\/\d+|chamados\/\d+|chat\/reunioes\/[a-f0-9-]{36})\/$/.test(n.link);
  const chave=agrupar&&registro?n.tipo+":"+n.link+":"+Number(n.lida):String(n.id);
  if(!grupos.has(chave))grupos.set(chave,{id:n.id,nome:categoriasNotificacao[n.tipo],urgente:prioridadeTipo(n.tipo)<=1,lida:n.lida,itens:[]});
  grupos.get(chave).itens.push(n);
 }
 return [...grupos.values()];
}
/** As ultimas notificacoes da conta (nao lidas primeiro). */
export async function listar(banco, usuarioId, { limite = 30, tipos = null, estado = "todos" } = {}) {
  const max=Number(limite);
  if(!Number.isSafeInteger(max)||max<=0)return [];
  const filtro=estado==="adiadas"?"adiada_ate > ? AND lida=0":"adiada_ate <= ?"+(estado==="nao_lidas"?" AND lida=0":estado==="lidas"?" AND lida=1":"");
  const base=`SELECT * FROM core_notificacao WHERE usuario_id = ? AND ${soTipos(tipos)} AND ${filtro}`;
  const instante=Date.now(),lote=Math.min(128,Math.max(32,max)),visiveis=[];
  let cursor=null;
  // Limitar candidatos, não avisos autorizados. Continuar depois de uma página
  // inteiramente revogada; preservar a ordem lida,id sem OFFSET nem teto de histórico.
  while(visiveis.length<max){
    const linhas=await banco.consultar(base+(cursor?" AND (lida > ? OR (lida = ? AND id < ?))":"")+" ORDER BY lida, id DESC LIMIT ?",[usuarioId,instante,...(cursor?[cursor.lida,cursor.lida,cursor.id]:[]),lote]);
    if(!linhas.length)break;
    visiveis.push(...await visiveisPara(banco,usuarioId,linhas));
    cursor=linhas.at(-1);
    if(linhas.length<lote)break;
  }
  return visiveis.slice(0,max).map(n=>({...n,lida:Boolean(n.lida),adiada_ate:Number(n.adiada_ate||0)}));
}

export async function naoLidas(banco, usuarioId, { tipos = null } = {}) {
  const linhas = await banco.consultar(`SELECT id, tipo, link FROM core_notificacao WHERE usuario_id = ? AND ${soTipos(tipos)} AND lida = 0 AND adiada_ate<=?`, [usuarioId,Date.now()]);
  return (await visiveisPara(banco, usuarioId, linhas)).length;
}

/** Marca somente avisos ainda visíveis no escopo atual (uma ou todas). */
export async function marcarLidas(banco, hub, usuarioId, id = null, { tipos = null } = {}) {
  const filtro = soTipos(tipos);
  const linhas = await banco.consultar(
    `SELECT id,tipo,link FROM core_notificacao WHERE usuario_id = ? AND lida = 0 AND ${filtro}` + (id !== null ? " AND id = ?" : " AND adiada_ate<=?"),
    id !== null ? [usuarioId,id] : [usuarioId,Date.now()],
  );
  const ids = (await visiveisPara(banco, usuarioId, linhas)).map(n=>n.id);
  if (!ids.length) return;
  // Evita limites de parâmetros e não marca avisos que chegaram após a seleção.
  await banco.transacao(async tx=>{
    for(let i=0;i<ids.length;i+=200){
      const lote=ids.slice(i,i+200);
      await tx.executar(`UPDATE core_notificacao SET lida = 1, adiada_ate=0 WHERE usuario_id = ? AND lida = 0 AND ${filtro} AND id IN (${lote.map(()=>"?").join(",")})`,[usuarioId,...lote]);
    }
  });
  if (hub) hub.publicar(assuntoDe(usuarioId));
}

/** Abre uma notificacao: marca como lida e devolve o link (ou null se nao e desta conta). */
export async function abrir(banco, hub, usuarioId, id, { tipos = null } = {}) {
  const n = await banco.um(`SELECT id, tipo, link FROM core_notificacao WHERE usuario_id = ? AND id = ? AND ${soTipos(tipos)}`, [usuarioId, id]);
  if (!n || !(await visiveisPara(banco, usuarioId, [n])).length) return null;
  await marcarLidas(banco, hub, usuarioId, id, { tipos });
  return n.link || "/";
}

// ------------------------------------------------------------ destinatarios

/** As contas ativas das pessoas de uma equipe. */
export async function contasDaEquipe(banco, equipeId) {
  const linhas = await banco.consultar(
    `SELECT r.usuario_id FROM core_equipemembro m JOIN core_responsavel r ON r.id = m.pessoa_id
       JOIN auth_user u ON u.id = r.usuario_id AND u.is_active = 1
      WHERE m.equipe_id = ? AND r.usuario_id IS NOT NULL`,
    [equipeId],
  );
  return linhas.map((l) => l.usuario_id);
}

/** Todas as contas ativas. */
export async function todasAsContas(banco) {
  return (await banco.consultar("SELECT id FROM auth_user WHERE is_active = 1")).map((l) => l.id);
}

/** Notifica somente quem ve a agenda compartilhada; nunca revela um item pessoal. */
export async function notificarAgenda(banco, hub, { antes = null, depois = null, autor, acao = "alterou" }) {
  if (!autor) return;
  const destinatarios = async (item) => {
    if (item?.visibilidade === "todos") return todasAsContas(banco);
    if (item?.visibilidade === "equipe" && item.equipe_id) return contasDaEquipe(banco, item.equipe_id);
    if(item?.visibilidade==="grupo"){
      const ids=item.colaboradores||[];
      const dono=await banco.um("SELECT u.id FROM core_responsavel r JOIN auth_user u ON u.id=r.usuario_id WHERE r.id=? AND u.is_active=1",[item.responsavel_id]);
      const ativos=ids.length?await banco.consultar(`SELECT id FROM auth_user WHERE is_active=1 AND id IN (${ids.map(()=>"?").join(",")})`,ids):[];
      return [...new Set([...ativos.map(u=>u.id),...(dono?[dono.id]:[])])];
    }
    if (item?.visibilidade === "conjunta") {
      const contas = (await Promise.all((item.equipes || []).map((id) => contasDaEquipe(banco, id)))).flat();
      const dono = await banco.um("SELECT u.id FROM core_responsavel r JOIN auth_user u ON u.id = r.usuario_id WHERE r.id = ? AND u.is_active = 1", [item.responsavel_id]);
      if (dono) contas.push(dono.id);
      return [...new Set(contas)];
    }
    return [];
  };
  const anteriores = await destinatarios(antes);
  const atuais = await destinatarios(depois);
  const item = depois ?? antes;
  if (!item) return;
  const link = `/agenda/${item.id}/`;
  const mesmasEquipes = JSON.stringify([...(antes?.equipes || [])].sort((a, b) => a - b)) === JSON.stringify([...(depois?.equipes || [])].sort((a, b) => a - b));
  const mesmasPessoas=JSON.stringify([...(antes?.colaboradores||[])].sort((a,b)=>a-b))===JSON.stringify([...(depois?.colaboradores||[])].sort((a,b)=>a-b));
  const mudouAlcance = antes && (!depois || antes.visibilidade !== depois.visibilidade || antes.equipe_id !== depois.equipe_id || !mesmasEquipes || !mesmasPessoas);
  if (mudouAlcance) {
    // Um titulo antigo nao pode continuar no sino de quem perdeu o acesso.
    await banco.executar(`DELETE FROM core_notificacao WHERE tipo = 'agenda' AND link = ?${atuais.length ? ` AND usuario_id NOT IN (${atuais.map(() => "?").join(",")})` : ""}`, [link, ...atuais]);
    for (const id of anteriores) hub?.publicar(assuntoDe(id));
  }
  if (antes && depois) {
    const campos = ["titulo", "data", "hora", "tipo", "canal", "observacoes", "visibilidade", "equipe_id"];
    if (acao === "alterou" && mesmasEquipes && mesmasPessoas && campos.every((c) => antes[c] === depois[c])) return;
    const retiradas = anteriores.filter((id) => !atuais.includes(id));
    await notificar(banco, hub, retiradas, { tipo: "agenda", texto: `${autor.nome || autor.username} retirou um item da agenda compartilhada.`, link: "/agenda/" }, { exceto: autor.id });
    // Fecha também a assinatura de presença/detalhe já aberta antes da retirada.
    if (retiradas.length) hub?.recarregarContas(retiradas);
  }
  const [ano, mes, dia] = String(item.data).split("-");
  const quando = `${dia}/${mes}/${ano}${item.hora ? ` às ${String(item.hora).slice(0, 5)}` : ""}`;
  await notificar(banco, hub, depois ? atuais : anteriores, {
    tipo: "agenda", texto: `${autor.nome || autor.username} ${acao} na agenda: ${item.titulo} (${quando})`,
    link: depois ? link : "/agenda/",
  }, { exceto: autor.id });
}

// ------------------------------------------------------------- demandas

/**
 * Quem acompanha uma demanda: o dono do quadro, o responsavel do cartao e quem ja
 * comentou nele — nao o quadro inteiro, para dez pessoas nao virarem spam.
 */
async function contasQueAcompanhamADemanda(banco, cartaoId) {
  const c = await banco.um("SELECT c.responsavel_id, q.dono_id FROM core_cartao c JOIN core_lista l ON l.id = c.lista_id JOIN core_quadro q ON q.id = l.quadro_id WHERE c.id = ?", [cartaoId]);
  if (!c) return [];
  const comentaram = await banco.consultar("SELECT DISTINCT usuario_id FROM core_cartaocomentario WHERE cartao_id = ? AND usuario_id IS NOT NULL", [cartaoId]);
  const ids = [c.dono_id, c.responsavel_id, ...comentaram.map((l) => l.usuario_id)].filter(Boolean);
  if (!ids.length) return [];
  return (await banco.consultar(`SELECT id FROM auth_user WHERE is_active = 1 AND id IN (${ids.map(() => "?").join(",")})`, ids)).map((l) => l.id);
}

/**
 * Avisa quem acompanha a demanda (menos quem fez): "Ana comentou em “X”".
 * `contas` troca a lista de destino (a atribuicao avisa so o novo responsavel).
 */
export async function notificarDemanda(banco, hub, { cartaoId, autor, frase, contas = null }) {
  if (!autor || !cartaoId) return 0;
  const destino = contas ?? await contasQueAcompanhamADemanda(banco, cartaoId);
  const dados = { tipo: "demanda", texto: `${autor.nome || autor.username} ${frase}`, link: `/demandas/cartoes/${cartaoId}/` };
  const permitidas = [];
  for (const conta of [...new Set(destino)]) {
    if ((await visiveisPara(banco, conta, [dados])).length) permitidas.push(conta);
  }
  return notificar(banco, hub, permitidas, dados, { exceto: autor.id });
}
