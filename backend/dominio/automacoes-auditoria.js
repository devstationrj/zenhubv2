// 08.9 — consulta somente leitura sobre registros persistidos; sem duplicar o histórico.
// Não confundir aviso registrado com entrega/visualização, nem simulação com ação real.
import {bancoParaDate} from "./tempo.js";
const TIPOS={todos:"Todos os registros",regra:"Regras e arquivamentos",simulacao:"Simulações",rotina:"Configuração de rotinas",ocorrencia:"Ocorrências recorrentes",lembrete:"Lembretes de prazo",escalonamento:"Escalonamentos de TI",aviso:"Notificações condicionais"};
const LIMITE=100;
const fontes=[
 {tipo:"regra",sql:"SELECT id,nome,criado AS instante,criado_por AS ator FROM core_automacao_regra ORDER BY criado DESC,id DESC LIMIT 101",map:r=>({referencia:"Regra "+r.id,nome:r.nome,resultado:"Rascunho criado",ator:r.ator})},
 {tipo:"regra",sql:"SELECT id,nome,arquivado AS instante,arquivado_por AS ator FROM core_automacao_regra WHERE arquivado IS NOT NULL ORDER BY arquivado DESC,id DESC LIMIT 101",map:r=>({referencia:"Regra "+r.id,nome:r.nome,resultado:"Arquivada",ator:r.ator})},
 {tipo:"simulacao",sql:"SELECT s.id,s.regra_id,s.criado AS instante,s.ator_id AS ator,s.corresponde,r.nome FROM core_automacao_simulacao s JOIN core_automacao_regra r ON r.id=s.regra_id ORDER BY s.criado DESC,s.id DESC LIMIT 101",map:r=>({referencia:"Regra "+r.regra_id,nome:r.nome,resultado:Number(r.corresponde)===1?"Condição correspondente — simulação":"Condição não correspondente — simulação",ator:r.ator})},
 {tipo:"rotina",sql:"SELECT id,titulo,criado AS instante,autor_id AS ator,responsavel_id FROM core_automacao_recorrencia ORDER BY criado DESC,id DESC LIMIT 101",map:r=>({referencia:"Rotina "+r.id,nome:r.titulo,resultado:"Rotina cadastrada",ator:r.ator})},
 {tipo:"rotina",sql:"SELECT id,titulo,pausado AS instante,pausado_por AS ator,motivo_pausa FROM core_automacao_recorrencia WHERE pausado IS NOT NULL ORDER BY pausado DESC,id DESC LIMIT 101",map:r=>({referencia:"Rotina "+r.id,nome:r.titulo,resultado:r.motivo_pausa==="acesso_revogado"?"Pausada — acesso revogado":"Pausada",ator:r.ator,sistema:r.motivo_pausa==="acesso_revogado"})},
 {tipo:"ocorrencia",sql:"SELECT o.rotina_id,o.data,o.demanda_id,o.resultado,o.acumuladas,o.criado AS instante,r.titulo FROM core_automacao_ocorrencia o JOIN core_automacao_recorrencia r ON r.id=o.rotina_id ORDER BY o.criado DESC,o.rotina_id DESC,o.data DESC LIMIT 101",map:r=>({referencia:"Rotina "+r.rotina_id,nome:r.titulo,resultado:({criada:"Demanda criada",ignorada:"Ocorrência ignorada",bloqueada:"Ocorrência bloqueada"})[r.resultado],detalhe:"Ocorrência "+r.data+" · anteriores acumuladas: "+r.acumuladas+(r.demanda_id?" · Demanda #"+r.demanda_id:""),sistema:true})},
 {tipo:"lembrete",sql:"SELECT demanda_id,usuario_id,etapa,prazo,criado AS instante,notificacao_id FROM core_corp_lembrete ORDER BY criado DESC,demanda_id DESC,usuario_id DESC,prazo DESC,etapa DESC LIMIT 101",map:r=>({referencia:"Demanda #"+r.demanda_id,resultado:({proximo:"Prazo próximo",hoje:"Vence hoje",vencido:"Prazo vencido"})[r.etapa],detalhe:"Prazo "+r.prazo,destinatario:r.usuario_id,sistema:true,aviso:true,notificacao:r.notificacao_id})},
 {tipo:"escalonamento",sql:"SELECT chamado_id,usuario_id,etapa,marco,criado AS instante,notificacao_id FROM core_ti_escalonamento ORDER BY criado DESC,chamado_id DESC,usuario_id DESC,etapa DESC,marco DESC LIMIT 101",map:r=>({referencia:"Chamado #"+r.chamado_id,resultado:({p1:"P1 crítico",resposta:"Primeira resposta vencida",solucao:"Solução vencida"})[r.etapa],destinatario:r.usuario_id,sistema:true,aviso:true,notificacao:r.notificacao_id})},
 {tipo:"aviso",texto:true,sql:"SELECT a.evento_id,a.demanda_id,a.usuario_id,a.motivo,a.etapa,a.notificacao_id,e.autor_id AS ator,e.criado_em AS instante FROM core_corp_aviso a JOIN core_corp_evento e ON e.id=a.evento_id ORDER BY e.criado_em DESC,a.evento_id DESC,a.usuario_id DESC,a.motivo DESC LIMIT 101",map:r=>({referencia:"Demanda #"+r.demanda_id,resultado:({aprovar:"Aprovação pendente",receber:"Demanda liberada",atribuicao:"Atribuição",decisao:"Decisão registrada",andamento:"Mudança de estado"})[r.motivo],detalhe:"Evento #"+r.evento_id+(r.etapa?" · Etapa "+r.etapa:""),ator:r.ator,destinatario:r.usuario_id,aviso:true,notificacao:r.notificacao_id})}
];
export async function auditoriaAutomacoes(banco,ator,tipo="todos",fuso="America/Sao_Paulo"){
 if(!Number.isSafeInteger(ator)||ator<=0||!await banco.um("SELECT u.id FROM auth_user u WHERE u.id=? AND u.is_active=1 AND u.is_superuser=1 AND u.senha_provisoria=0 AND NOT EXISTS (SELECT 1 FROM core_insights_tv t WHERE t.usuario_id=u.id)",[ator]))return {negado:true};
 if(typeof tipo!=="string"||!Object.hasOwn(TIPOS,tipo))return {invalido:true};
 const registros=[];
 for(const f of fontes.filter(f=>tipo==="todos"||tipo===f.tipo)){
  const rows=await banco.consultar(f.sql);
  for(const r of rows){
   const ts=f.texto?bancoParaDate(r.instante)?.getTime():Number(r.instante);
   registros.push({...f.map(r),tipo:f.tipo,tipo_nome:TIPOS[f.tipo],ts:Number.isFinite(ts)?ts:null});
  }
 }
 registros.sort((a,b)=>(b.ts??-Infinity)-(a.ts??-Infinity)||a.tipo.localeCompare(b.tipo)||a.referencia.localeCompare(b.referencia));
 const linhas=registros.slice(0,LIMITE),ids=[...new Set(linhas.flatMap(r=>[r.ator,r.destinatario]).filter(id=>id!=null).map(Number))];
 const contas=ids.length?await banco.consultar("SELECT id,username FROM auth_user WHERE id IN ("+ids.map(()=>"?").join(",")+")",ids):[];
 const nomes=new Map(contas.map(c=>[Number(c.id),c.username]));
 const conta=id=>id==null?"Conta excluída ou não registrada":(nomes.get(Number(id))??"Conta não encontrada")+" (#"+id+")";
 const formato=new Intl.DateTimeFormat("pt-BR",{timeZone:fuso,dateStyle:"short",timeStyle:"medium"});
 return {tipo,tipos:Object.entries(TIPOS),limite:LIMITE,mais:registros.length>LIMITE,linhas:linhas.map(r=>({...r,horario:r.ts==null?"Horário indisponível":formato.format(new Date(r.ts)),ator_nome:r.sistema?"Sistema":conta(r.ator),destinatario_nome:r.destinatario==null?null:conta(r.destinatario),estado_aviso:r.aviso?(r.notificacao==null?"Vínculo da notificação indisponível":"Aviso registrado"):null}))};
}
