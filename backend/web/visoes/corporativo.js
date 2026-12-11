import { ROTAS,url } from "../rotas.js";
import { exigirLogin } from "../seguranca.js";
import { idDe,naoEncontrado,hojeDaEmpresa } from "./comum.js";
import { somarDias } from "../../dominio/tempo.js";
import { indicadoresChamados } from "../../dominio/insights-chamados.js";
import { exportarInsights } from "../../dominio/insights-exportacao.js";
import { sugerirResponsaveis, responsavelElegivel } from "../../dominio/distribuicao.js";
import { criarAvisosCorporativos } from "../../dominio/avisos-corporativos.js";
import { assuntoDe } from "../../dominio/notificacoes.js";
import { METAS_PRAZO,podeAprovar,POLITICAS_APROVACAO,etapaInicial,rotuloEtapaAprovacao,perfilCorporativo,SETORES,ESTADOS,PRIORIDADES,TRANSICOES,setorValido,nomeSetor,pleno,opera,ve,ativo,indicadores,dataValida } from "../../dominio/corporativo.js";

const texto=(x,n)=>typeof x==="string"?x.trim().slice(0,n):"";
const agora=()=>new Date().toISOString();
const falha=(res,msg,status=400)=>res.status(status).type("text/plain").send(msg);
const baseSql=`SELECT d.*, COALESCE(a.username,'Conta removida') autor,
  COALESCE(r.username,'Sem responsável') responsavel, ap.estado AS aprovacao_estado,ap.politica AS aprovacao_politica,ap.etapa AS aprovacao_etapa,ap.origem_decisor_id,ap.origem_decidido_em FROM core_corp_demanda d
  LEFT JOIN auth_user a ON a.id=d.autor_id LEFT JOIN auth_user r ON r.id=d.responsavel_id LEFT JOIN core_corp_aprovacao ap ON ap.demanda_id=d.id`;
const enfeitar=d=>({...d,origem_nome:nomeSetor(d.origem),destino_nome:nomeSetor(d.destino),estado_nome:ESTADOS[d.estado],prioridade_nome:PRIORIDADES[d.prioridade],ativo:ativo(d),aprovacao_etapa_nome:rotuloEtapaAprovacao(d),aprovacao_politica_nome:POLITICAS_APROVACAO[d.aprovacao_politica]});
const evento=(tx,id,autor,tipo,mensagem)=>tx.inserir("core_corp_evento",{demanda_id:id,autor_id:autor,tipo,mensagem,criado_em:agora()});
const acesso=(req,res,next)=>req.corp&&(req.corp.setor||pleno(req.corp))?next():naoEncontrado(res);
const tabs=[{id:"visao",nome:"Visão geral"},{id:"recebidas",nome:"Demandas da equipe"},{id:"enviadas",nome:"Encaminhamentos"},{id:"aprovacoes",nome:"Aprovações"},{id:"nova",nome:"Nova solicitação"}];
export function registrarCorporativo(app,{banco,config,hub}){
  const publicar=ids=>{for(const id of ids)hub?.publicar(assuntoDe(id));};
  const eventoComAvisos=async(tx,ids,id,autor,tipo,mensagem,opcoes)=>{
    const ev=await evento(tx,id,autor,tipo,mensagem);
    for(const uid of await criarAvisosCorporativos(tx,{eventoId:ev,demandaId:id,autor,...opcoes}))ids.add(uid);
  };
  const lista=async p=>{
    const sql=pleno(p)?"": " WHERE d.origem=? OR d.destino=?";
    return (await banco.consultar(baseSql+sql+" ORDER BY d.atualizado_em DESC,d.id DESC",pleno(p)?[]:[p.setor,p.setor])).map(enfeitar);
  };
  const comum=(req,aba,titulo)=>({aba,titulo,subtitulo:"Trabalho interno, colaboração e entregas.",setores:SETORES,estados:ESTADOS,prioridades:PRIORIDADES,politicas_aprovacao:POLITICAS_APROVACAO,perfil:req.corp,global:pleno(req.corp),setor_nome:pleno(req.corp)?"Visão corporativa":nomeSetor(req.corp.setor)});
  app.get(ROTAS.corporativo,exigirLogin,acesso,async(req,res)=>{
    const tab=texto(req.query.aba,25)||"visao";
    if(!tabs.some(t=>t.id===tab))return naoEncontrado(res);
    const all=await lista(req.corp),hoje=hojeDaEmpresa(config),global=pleno(req.corp);
    const setores=global?SETORES:SETORES.filter(s=>s.id===req.corp.setor);
    const escolhido=texto(req.query.setor,30);
    if(escolhido&&!setores.some(s=>s.id===escolhido))return naoEncontrado(res);
    const filtro=escolhido||(!global?req.corp.setor:"");
    const recebidas=all.filter(d=>(!filtro||d.destino===filtro)&&opera(req.corp,d));
    const enviadas=all.filter(d=>(!filtro||d.origem===filtro)&&d.origem!==d.destino);
    const aprovacoes=all.filter(d=>d.aprovacao_estado==="pendente"&&podeAprovar(req.corp,req.usuario.id,d)&&ativo(d)&&(!filtro||d.origem===filtro));
    const linhas=tab==="aprovacoes"?aprovacoes:tab==="enviadas"?enviadas:recebidas;
    const k=indicadores(recebidas,hoje);
    const status=texto(req.query.estado,25),prazoFiltro=texto(req.query.prazo,20);
    if(prazoFiltro&&!["vencido","proximo","sem_prazo"].includes(prazoFiltro))return falha(res,"Filtro de prazo inválido.");
    const porPrazo=d=>!prazoFiltro||(ativo(d)&&(prazoFiltro==="vencido"?d.prazo&&d.prazo<hoje:prazoFiltro==="proximo"?d.prazo&&d.prazo>=hoje&&d.prazo<=somarDias(hoje,3):!d.prazo));
    if(status&&!Object.hasOwn(ESTADOS,status))return falha(res,"Estado inválido.");
    const setor_atual=SETORES.find(s=>s.id===filtro)||null;
    const membros=setor_atual?await banco.consultar("SELECT u.id,COALESCE(r.nome,u.username) nome,p.papel FROM core_corp_perfil p JOIN auth_user u ON u.id=p.usuario_id LEFT JOIN core_responsavel r ON r.usuario_id=u.id WHERE p.setor=? AND u.is_active=1 ORDER BY p.papel,u.username",[setor_atual.id]):[];
    const equipes=req.usuario.responsavel?.id?await banco.consultar("SELECT e.id,e.nome FROM core_equipemembro m JOIN core_equipe e ON e.id=m.equipe_id WHERE m.pessoa_id=? ORDER BY e.nome",[req.usuario.responsavel.id]):[];
    return res.renderizar("paginas/corporativo.html",{setor_atual,membros,equipes,metas:METAS_PRAZO,aprovacoes,...comum(req,"corporativo","Área de trabalho"),tab,tabs,linhas:linhas.filter(d=>(!status||d.estado===status)&&porPrazo(d)),prazo_filtro:prazoFiltro,recebidas,enviadas,k,filtro,setores_visiveis:setores,status,hoje});
  });
  app.post(ROTAS.corp_nova,exigirLogin,acesso,async(req,res)=>{
    const p=req.corp,origem=pleno(p)?texto(req.body.origem,30):p.setor,destino=texto(req.body.destino,30),titulo=texto(req.body.titulo,140),descricao=texto(req.body.descricao,5000),categoria=texto(req.body.categoria,60),prioridade=texto(req.body.prioridade,15);let prazo=texto(req.body.prazo,10);
    if(!prazo&&req.body.meta_prazo==="1"&&Object.hasOwn(METAS_PRAZO,prioridade))prazo=somarDias(hojeDaEmpresa(config),METAS_PRAZO[prioridade]);
    const politica=req.body.politica_aprovacao===undefined?(req.body.exige_aprovacao==="1"?"unica":"nenhuma"):req.body.politica_aprovacao;
    if(typeof politica!=="string"||(politica!=="nenhuma"&&!Object.hasOwn(POLITICAS_APROVACAO,politica)))return falha(res,"Política de aprovação inválida.");
    if(!setorValido(origem)||!setorValido(destino)||titulo.length<8||descricao.length<15||categoria.length<3||!Object.hasOwn(PRIORIDADES,prioridade)||(prazo&&!dataValida(prazo)))return falha(res,"Preencha origem, destino, assunto, descrição, categoria, prioridade e prazo válido.");
    const stamp=agora();
    const avisados=new Set();
    const id=await banco.transacao(async tx=>{
      const id=await tx.inserir("core_corp_demanda",{origem,destino,titulo,descricao,categoria,prioridade,prazo:prazo||null,autor_id:req.usuario.id,estado:"recebida",criado_em:stamp,atualizado_em:stamp});
      if(politica!=="nenhuma")await tx.executar("INSERT INTO core_corp_aprovacao(demanda_id,estado,politica,etapa) VALUES (?,?,?,?)",[id,"pendente",politica,etapaInicial(politica)]);
      await eventoComAvisos(tx,avisados,id,req.usuario.id,"criacao",origem===destino?"Demanda criada.":"Demanda encaminhada de "+nomeSetor(origem)+" para "+nomeSetor(destino)+".",{gatilho:"entrada"});
      return id;
    });
    publicar(avisados);
    return res.redirect(303,url("corp_detalhe",id));
  });
  app.get(ROTAS.corp_detalhe,exigirLogin,acesso,async(req,res)=>{
    const id=idDe(req.params.pk),d=id?await banco.um(baseSql+" WHERE d.id=?",[id]):null;
    if(!d||!ve(req.corp,d))return naoEncontrado(res);
    const operacao=opera(req.corp,d);
    const eventos=await banco.consultar("SELECT e.*,COALESCE(u.username,'Conta removida') autor FROM core_corp_evento e LEFT JOIN auth_user u ON u.id=e.autor_id WHERE e.demanda_id=? ORDER BY e.id",[id]);
    const distribuivel=operacao&&ativo(d)&&!["pendente","recusada"].includes(d.aprovacao_estado);
    const responsaveis=distribuivel?await sugerirResponsaveis(banco,d,hojeDaEmpresa(config)):[];
    const anterior=await banco.um("SELECT anterior_id FROM core_corp_etapa WHERE demanda_id=?",[id]);
    const seguinte=await banco.um("SELECT demanda_id FROM core_corp_etapa WHERE anterior_id=?",[id]);
    const relacionados=[];
    for(const ref of [{id:anterior?.anterior_id,rotulo:"Etapa anterior"},{id:seguinte?.demanda_id,rotulo:"Próxima etapa"}]){
      if(!ref.id)continue;
      const outro=await banco.um(baseSql+" WHERE d.id=?",[ref.id]);
      if(outro&&ve(req.corp,outro))relacionados.push({...ref,titulo:outro.titulo,estado:ESTADOS[outro.estado]});
    }
    const pendente=d.aprovacao_estado==="pendente";
    return res.renderizar("paginas/corporativo-detalhe.html",{relacionados,pode_aprovar:pendente&&ativo(d)&&podeAprovar(req.corp,req.usuario.id,d),pode_encaminhar:operacao&&d.estado==="concluida"&&!seguinte,...comum(req,"corporativo","Demanda interna"),d:enfeitar(d),operacao,eventos,responsaveis,distribuivel,transicoes:(pendente||d.aprovacao_estado==="recusada"?[]:TRANSICOES[d.estado]||[]).map(id=>({id,nome:ESTADOS[id]}))});
  });
  app.post(ROTAS.corp_atualizar,exigirLogin,acesso,async(req,res)=>{
    const id=idDe(req.params.pk),d=id?await banco.um(baseSql+" WHERE d.id=?",[id]):null;
    if(!d||!ve(req.corp,d))return naoEncontrado(res);
    const acao=texto(req.body.acao,25),msg=texto(req.body.mensagem,3000);
    if(acao==="comentar"){
      if(!msg)return falha(res,"Escreva uma mensagem.");
      await evento(banco,id,req.usuario.id,"comentario",msg);
      return res.redirect(303,url("corp_detalhe",id));
    }
    if(acao==="aprovar"||acao==="recusar"){
      if(!ativo(d)||!podeAprovar(req.corp,req.usuario.id,d)||d.aprovacao_estado!=="pendente")return falha(res,"Aprovação não autorizada.",403);
      if(!msg)return falha(res,"Informe a justificativa.");
      if(d.aprovacao_politica!=="unica"&&(req.body.etapa_aprovacao!==d.aprovacao_etapa||String(req.body.versao)!==String(d.versao)))return falha(res,"A etapa de aprovação mudou. Atualize a página.",409);
      if(req.body.versao!==undefined&&String(req.body.versao)!==String(d.versao))return falha(res,"A demanda mudou. Atualize a página.",409);
      const stamp=agora(),uid=req.usuario.id,avisados=new Set();
      const resultado=await banco.transacao(async tx=>{
        const lock=await tx.executar("UPDATE core_corp_demanda SET id=id WHERE id=? AND versao=?",[id,d.versao]);
        if(!lock.alterados)return "conflito";
        const atual=await tx.um(baseSql+" WHERE d.id=?",[id]),perfil=await perfilCorporativo(tx,uid);
        const conta=await tx.um("SELECT id FROM auth_user WHERE id=? AND is_active=1 AND senha_provisoria=0 AND NOT EXISTS (SELECT 1 FROM core_insights_tv WHERE usuario_id=?)",[uid,uid]);
        if(!conta||!atual||!ativo(atual)||!podeAprovar(perfil,uid,atual))return "negado";
        if(atual.aprovacao_estado!=="pendente"||atual.aprovacao_etapa!==d.aprovacao_etapa)return "conflito";
        const intermediaria=acao==="aprovar"&&atual.aprovacao_politica==="dupla"&&atual.aprovacao_etapa==="origem",decisao=acao==="aprovar"?"aprovada":"recusada";
        const a=intermediaria?
          await tx.executar("UPDATE core_corp_aprovacao SET etapa='diretoria',origem_decisor_id=?,origem_motivo=?,origem_decidido_em=? WHERE demanda_id=? AND estado='pendente' AND etapa='origem'",[uid,msg,stamp,id]):
          await tx.executar("UPDATE core_corp_aprovacao SET estado=?,decisor_id=?,motivo=?,decidido_em=? WHERE demanda_id=? AND estado='pendente' AND etapa=?",[decisao,uid,msg,stamp,id,atual.aprovacao_etapa]);
        if(!a.alterados)return "conflito";
        await tx.executar("UPDATE core_corp_demanda SET estado=?,atualizado_em=?,versao=versao+1 WHERE id=?",[acao==="recusar"?"cancelada":atual.estado,stamp,id]);
        await eventoComAvisos(tx,avisados,id,uid,"aprovacao",rotuloEtapaAprovacao(atual)+": "+(intermediaria?"aprovada; aguardando Diretoria":decisao)+". "+msg,{gatilho:"decisao"});
        return "ok";
      });
      if(resultado==="negado")return falha(res,"Aprovação não autorizada.",403);
      if(resultado!=="ok")return falha(res,"Decisão já registrada ou etapa atualizada.",409);
      publicar(avisados);
      return res.redirect(303,url("corp_detalhe",id));
    }
    if(!opera(req.corp,d))return falha(res,"Somente a equipe de destino pode operar a demanda.",403);
    if(d.aprovacao_estado==="pendente"||d.aprovacao_estado==="recusada")return falha(res,"A solicitação não está aprovada para execução.",409);
    if(acao==="encaminhar"){
      if(d.estado!=="concluida")return falha(res,"Conclua esta etapa antes de encaminhar.",409);
      const destino=texto(req.body.destino,30),titulo=texto(req.body.titulo,140),descricao=texto(req.body.descricao,5000),categoria=texto(req.body.categoria,60),prazo=texto(req.body.prazo,10);
      const politica=req.body.politica_aprovacao??"nenhuma";
      if(typeof politica!=="string"||(politica!=="nenhuma"&&!Object.hasOwn(POLITICAS_APROVACAO,politica)))return falha(res,"Política de aprovação inválida.");
      if(!setorValido(destino)||destino===d.destino||titulo.length<8||descricao.length<15||categoria.length<3||(prazo&&!dataValida(prazo)))return falha(res,"Informe uma nova equipe e os dados mínimos da próxima etapa.");
      const stamp=agora();
      const avisados=new Set();
      const novo=await banco.transacao(async tx=>{
        const lock=await tx.executar("UPDATE core_corp_demanda SET versao=versao+1,atualizado_em=? WHERE id=? AND estado='concluida' AND versao=?",[stamp,id,d.versao]);
        if(!lock.alterados||await tx.um("SELECT demanda_id FROM core_corp_etapa WHERE anterior_id=?",[id]))return null;
        const novo=await tx.inserir("core_corp_demanda",{origem:d.destino,destino,titulo,descricao,categoria,prioridade:d.prioridade,prazo:prazo||null,autor_id:req.usuario.id,estado:"recebida",criado_em:stamp,atualizado_em:stamp});
        if(politica!=="nenhuma")await tx.executar("INSERT INTO core_corp_aprovacao(demanda_id,estado,politica,etapa) VALUES (?,?,?,?)",[novo,"pendente",politica,etapaInicial(politica)]);
        await tx.executar("INSERT INTO core_corp_etapa(demanda_id,anterior_id) VALUES (?,?)",[novo,id]);
        // Não propagar título, descrição nem identificador de registro restrito no histórico de outro setor.
        await evento(tx,id,req.usuario.id,"encaminhamento","Próxima etapa registrada.");
        await eventoComAvisos(tx,avisados,novo,req.usuario.id,"encaminhamento","Etapa originada em processo interno.",{gatilho:"entrada"});
        return novo;
      });
      if(novo)publicar(avisados);
      return novo?res.redirect(303,url("corp_detalhe",novo)):falha(res,"Etapa já encaminhada ou atualizada.",409);
    }
    const versao=Number(req.body.versao);
    if(!Number.isInteger(versao)||versao!==Number(d.versao))return falha(res,"A demanda mudou. Atualize a página e tente novamente.",409);
    const stamp=agora();
    let mudanca;
    if(acao==="estado"){
      const estado=texto(req.body.estado,25);
      if(d.estado==="concluida"&&await banco.um("SELECT demanda_id FROM core_corp_etapa WHERE anterior_id=?",[id]))return falha(res,"Etapa já encaminhada; trate ajustes na próxima etapa.",409);
      if(!TRANSICOES[d.estado]?.includes(estado)||!msg)return falha(res,"Escolha uma transição válida e informe o motivo/resultado.");
      mudanca={sql:"estado=?, concluido_em=?, devolucoes=devolucoes+?",args:[estado,estado==="concluida"?stamp:null,Number(d.estado==="concluida"||d.estado==="validacao"&&estado==="execucao")],mensagem:ESTADOS[d.estado]+" → "+ESTADOS[estado]+": "+msg};
    }else if(acao==="atribuir"){
      if(!ativo(d))return falha(res,"Demanda finalizada.");
      const responsavel=idDe(req.body.responsavel_id);
      const conta=responsavel?await responsavelElegivel(banco,responsavel,d.destino):false;
      if(!conta)return falha(res,"Responsável não pertence à equipe de destino.");
      mudanca={sql:"responsavel_id=?",args:[responsavel],responsavel,mensagem:"Responsável atribuído: #"+responsavel};
    }else return falha(res,"Ação inválida.");
    const avisados=new Set();
    const ok=await banco.transacao(async tx=>{
      if(mudanca.responsavel){
        const atual=await tx.um(baseSql+" WHERE d.id=?",[id]);
        const perfil=await perfilCorporativo(tx,req.usuario.id);
        const conta=await tx.um("SELECT id FROM auth_user WHERE id=? AND is_active=1 AND senha_provisoria=0 AND NOT EXISTS (SELECT 1 FROM core_insights_tv WHERE usuario_id=?)",[req.usuario.id,req.usuario.id]);
        if(!conta||!atual||!opera(perfil,atual)||!ativo(atual)||["pendente","recusada"].includes(atual.aprovacao_estado)||!await responsavelElegivel(tx,mudanca.responsavel,atual.destino))return false;
      }
      const r=await tx.executar("UPDATE core_corp_demanda SET "+mudanca.sql+", atualizado_em=?, versao=versao+1 WHERE id=? AND versao=?",[...mudanca.args,stamp,id,versao]);
      if(!r.alterados)return false;
      await eventoComAvisos(tx,avisados,id,req.usuario.id,acao,mudanca.mensagem,{gatilho:acao==="atribuir"&&Number(d.responsavel_id)!==Number(mudanca.responsavel)?"atribuicao":acao==="estado"?"andamento":null});
      return true;
    });
    if(!ok)return falha(res,"A demanda mudou; recarregue a página.",409);
    publicar(avisados);
    return res.redirect(303,url("corp_detalhe",id));
  });
  app.get(ROTAS.corp_insights,exigirLogin,acesso,async(req,res)=>{
    if(["setor","inicio","fim","modo","exportar"].some(k=>req.query[k]!==undefined&&typeof req.query[k]!=="string"))return falha(res,"Filtro inválido.");
    if(["inicio","fim"].some(k=>req.query[k]&& !dataValida(req.query[k])))return falha(res,"Período inválido.");
    const formato=req.query.exportar;
    if(req.tvDedicada&&formato!==undefined)return falha(res,"Conta TV não exporta relatórios.",403);
    if(formato!==undefined&&(!["csv","xlsx"].includes(formato)||req.query.modo==="tv"))return falha(res,"Formato de exportação inválido.");
    const global=pleno(req.corp),setores=global?SETORES:SETORES.filter(s=>s.id===req.corp.setor);
    const filtro=texto(req.query.setor,30)||(!global?req.corp.setor:"");
    if(filtro&&!setores.some(s=>s.id===filtro))return req.tvDedicada?res.status(404).type("text/plain").send("Setor não autorizado."):naoEncontrado(res);
    const inicio=texto(req.query.inicio,10),fim=texto(req.query.fim,10),hoje=hojeDaEmpresa(config);
    if(inicio&&!dataValida(inicio)||fim&&!dataValida(fim)||inicio&&fim&&inicio>fim)return falha(res,"Período inválido.");
    const all=(await lista(req.corp)).filter(d=>opera(req.corp,d));
    const registros=all.filter(d=>!filtro||d.destino===filtro);
    const paines=setores.filter(s=>!filtro||s.id===filtro).map(s=>({...s,...indicadores(all.filter(d=>d.destino===s.id),hoje,inicio,fim)}));
    const criticas=registros.filter(d=>ativo(d)&&d.prazo&&d.prazo<hoje).sort((a,b)=>a.prazo.localeCompare(b.prazo)).slice(0,10);
    const chamados=await indicadoresChamados(banco,req.usuario,req.corp,{inicio,fim,setor:req.tvDedicada?filtro:texto(req.query.setor,30),tvDedicada:Boolean(req.tvDedicada)});
    res.set("Cache-Control","private, no-store");
    const k=indicadores(registros,hoje,inicio,fim);
    const alertasDemandas=[
      {id:"demanda-vencida",nivel:"critico",titulo:"Demandas vencidas",total:k.vencidas,acao:"Revisar prioridades e impedimentos."},
      {id:"demanda-proxima",nivel:"atencao",titulo:"Demandas vencem em até 3 dias",total:k.aVencer,acao:"Planejar entregas próximas."},
      {id:"demanda-sem-prazo",nivel:"atencao",titulo:"Demandas sem prazo",total:k.semPrazo,acao:"Definir metas de entrega."},
      {id:"aprovacao",nivel:"atencao",titulo:"Aprovações pendentes",total:k.aprovacaoPendente,acao:"Revisar decisões pendentes."},
      {id:"dependencias",nivel:"atencao",titulo:"Dependências ativas",total:k.dependencias,acao:"Coordenar os setores envolvidos."}
    ].filter(s=>s.total>0);
    if(formato){
      const arquivo=exportarInsights(formato,{k,chamados,paines,alertasDemandas,inicio,fim,setor:filtro?nomeSetor(filtro):"Todos os setores permitidos",gerado:agora()});
      res.set({"Cache-Control":"private, no-store","Content-Disposition":"attachment; filename=zen-insights."+formato,"Content-Type":formato==="csv"?"text/csv; charset=utf-8":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
      return res.send(arquivo);
    }
    const parametros=new URLSearchParams();
    for(const [chave,valor] of [["setor",texto(req.query.setor,30)],["inicio",inicio],["fim",fim]])if(valor)parametros.set(chave,valor);
    const volta=url("corp_insights")+(parametros.size?"?"+parametros:"");
    const exportarCsv=new URLSearchParams(parametros);exportarCsv.set("exportar","csv");
    const exportarXlsx=new URLSearchParams(parametros);exportarXlsx.set("exportar","xlsx");
    const csv_url=url("corp_insights")+"?"+exportarCsv,xlsx_url=url("corp_insights")+"?"+exportarXlsx;
    parametros.set("modo","tv");
    const tv_url=url("corp_insights")+"?"+parametros;
    const pode_tv=chamados.painel.modo!=="individual";
    if(req.query.modo==="tv"){
      if(!pode_tv)return falha(res,"Modo TV restrito à gestão e aos prestadores autorizados.",403);
      // Tela independente: nunca renderiza a lista de demandas, conta ou notificações.
      return res.renderizar("paginas/insights-tv.html",{titulo:"Zen Insights · TV",aba:"insights",chamados,k,volta,tv_dedicada:Boolean(req.tvDedicada),atualizado:new Date().toISOString(),periodo:(inicio||"Início")+" a "+(fim||"Hoje"),setor_nome:filtro?nomeSetor(filtro):"Visão corporativa"});
    }
    return res.renderizar("paginas/corporativo-insights.html",{chamados,criticas,alertasDemandas,...comum(req,"insights","Zen Insights"),k,paines,filtro,setores_visiveis:setores,inicio,fim,hoje,pode_tv,tv_url,csv_url,xlsx_url});
  });
}
