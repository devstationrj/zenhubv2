import { ROTAS,url } from "../rotas.js";
import { exigirLogin } from "../seguranca.js";
import { idDe,naoEncontrado,hojeDaEmpresa } from "./comum.js";
import { SETORES,ESTADOS,PRIORIDADES,TRANSICOES,setorValido,nomeSetor,pleno,opera,ve,ativo,indicadores,dataValida } from "../../dominio/corporativo.js";

const texto=(x,n)=>typeof x==="string"?x.trim().slice(0,n):"";
const agora=()=>new Date().toISOString();
const falha=(res,msg,status=400)=>res.status(status).type("text/plain").send(msg);
const baseSql=`SELECT d.*, COALESCE(a.username,'Conta removida') autor,
  COALESCE(r.username,'Sem responsável') responsavel FROM core_corp_demanda d
  LEFT JOIN auth_user a ON a.id=d.autor_id LEFT JOIN auth_user r ON r.id=d.responsavel_id`;
const enfeitar=d=>({...d,origem_nome:nomeSetor(d.origem),destino_nome:nomeSetor(d.destino),estado_nome:ESTADOS[d.estado],prioridade_nome:PRIORIDADES[d.prioridade],ativo:ativo(d)});
const evento=(tx,id,autor,tipo,mensagem)=>tx.inserir("core_corp_evento",{demanda_id:id,autor_id:autor,tipo,mensagem,criado_em:agora()});
const acesso=(req,res,next)=>req.corp&&(req.corp.setor||pleno(req.corp))?next():naoEncontrado(res);
const tabs=[{id:"visao",nome:"Visão geral"},{id:"recebidas",nome:"Demandas da equipe"},{id:"enviadas",nome:"Encaminhamentos"},{id:"nova",nome:"Nova demanda"}];
export function registrarCorporativo(app,{banco,config}){
  const lista=async p=>{
    const sql=pleno(p)?"": " WHERE d.origem=? OR d.destino=?";
    return (await banco.consultar(baseSql+sql+" ORDER BY d.atualizado_em DESC,d.id DESC",pleno(p)?[]:[p.setor,p.setor])).map(enfeitar);
  };
  const comum=(req,aba,titulo)=>({aba,titulo,subtitulo:"Trabalho interno, colaboração e entregas.",setores:SETORES,estados:ESTADOS,prioridades:PRIORIDADES,perfil:req.corp,global:pleno(req.corp),setor_nome:pleno(req.corp)?"Visão corporativa":nomeSetor(req.corp.setor)});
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
    const linhas=tab==="enviadas"?enviadas:recebidas;
    const k=indicadores(recebidas,hoje);
    const status=texto(req.query.estado,25);
    if(status&&!Object.hasOwn(ESTADOS,status))return falha(res,"Estado inválido.");
    return res.renderizar("paginas/corporativo.html",{...comum(req,"corporativo","Área de trabalho"),tab,tabs,linhas:linhas.filter(d=>!status||d.estado===status),recebidas,enviadas,k,filtro,setores_visiveis:setores,status,hoje});
  });
  app.post(ROTAS.corp_nova,exigirLogin,acesso,async(req,res)=>{
    const p=req.corp,origem=pleno(p)?texto(req.body.origem,30):p.setor,destino=texto(req.body.destino,30),titulo=texto(req.body.titulo,140),descricao=texto(req.body.descricao,5000),categoria=texto(req.body.categoria,60),prioridade=texto(req.body.prioridade,15),prazo=texto(req.body.prazo,10);
    if(!setorValido(origem)||!setorValido(destino)||titulo.length<8||descricao.length<15||categoria.length<3||!Object.hasOwn(PRIORIDADES,prioridade)||(prazo&&!dataValida(prazo)))return falha(res,"Preencha origem, destino, assunto, descrição, categoria, prioridade e prazo válido.");
    const stamp=agora();
    const id=await banco.transacao(async tx=>{
      const id=await tx.inserir("core_corp_demanda",{origem,destino,titulo,descricao,categoria,prioridade,prazo:prazo||null,autor_id:req.usuario.id,estado:"recebida",criado_em:stamp,atualizado_em:stamp});
      await evento(tx,id,req.usuario.id,"criacao",origem===destino?"Demanda criada.":"Demanda encaminhada de "+nomeSetor(origem)+" para "+nomeSetor(destino)+".");
      return id;
    });
    return res.redirect(303,url("corp_detalhe",id));
  });
  app.get(ROTAS.corp_detalhe,exigirLogin,acesso,async(req,res)=>{
    const id=idDe(req.params.pk),d=id?await banco.um(baseSql+" WHERE d.id=?",[id]):null;
    if(!d||!ve(req.corp,d))return naoEncontrado(res);
    const operacao=opera(req.corp,d);
    const eventos=await banco.consultar("SELECT e.*,COALESCE(u.username,'Conta removida') autor FROM core_corp_evento e LEFT JOIN auth_user u ON u.id=e.autor_id WHERE e.demanda_id=? ORDER BY e.id",[id]);
    const responsaveis=operacao?await banco.consultar("SELECT u.id,u.username FROM auth_user u JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE u.is_active=1 AND p.setor=? ORDER BY u.username",[d.destino]):[];
    return res.renderizar("paginas/corporativo-detalhe.html",{...comum(req,"corporativo","Demanda interna"),d:enfeitar(d),operacao,eventos,responsaveis,transicoes:(TRANSICOES[d.estado]||[]).map(id=>({id,nome:ESTADOS[id]}))});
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
    if(!opera(req.corp,d))return falha(res,"Somente a equipe de destino pode operar a demanda.",403);
    const versao=Number(req.body.versao);
    if(!Number.isInteger(versao)||versao!==Number(d.versao))return falha(res,"A demanda mudou. Atualize a página e tente novamente.",409);
    const stamp=agora();
    let mudanca;
    if(acao==="estado"){
      const estado=texto(req.body.estado,25);
      if(!TRANSICOES[d.estado]?.includes(estado)||!msg)return falha(res,"Escolha uma transição válida e informe o motivo/resultado.");
      mudanca={sql:"estado=?, concluido_em=?, devolucoes=devolucoes+?",args:[estado,estado==="concluida"?stamp:null,Number(d.estado==="concluida"||d.estado==="validacao"&&estado==="execucao")],mensagem:ESTADOS[d.estado]+" → "+ESTADOS[estado]+": "+msg};
    }else if(acao==="atribuir"){
      if(!ativo(d))return falha(res,"Demanda finalizada.");
      const responsavel=idDe(req.body.responsavel_id);
      const conta=responsavel?await banco.um("SELECT u.id FROM auth_user u JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE u.id=? AND u.is_active=1 AND p.setor=?",[responsavel,d.destino]):null;
      if(!conta)return falha(res,"Responsável não pertence à equipe de destino.");
      mudanca={sql:"responsavel_id=?",args:[responsavel],mensagem:"Responsável atribuído: #"+responsavel};
    }else return falha(res,"Ação inválida.");
    const ok=await banco.transacao(async tx=>{
      const r=await tx.executar("UPDATE core_corp_demanda SET "+mudanca.sql+", atualizado_em=?, versao=versao+1 WHERE id=? AND versao=?",[...mudanca.args,stamp,id,versao]);
      if(!r.alterados)return false;
      await evento(tx,id,req.usuario.id,acao,mudanca.mensagem);
      return true;
    });
    if(!ok)return falha(res,"A demanda mudou; recarregue a página.",409);
    return res.redirect(303,url("corp_detalhe",id));
  });
  app.get(ROTAS.corp_insights,exigirLogin,acesso,async(req,res)=>{
    const global=pleno(req.corp),setores=global?SETORES:SETORES.filter(s=>s.id===req.corp.setor);
    const filtro=texto(req.query.setor,30)||(!global?req.corp.setor:"");
    if(filtro&&!setores.some(s=>s.id===filtro))return naoEncontrado(res);
    const inicio=texto(req.query.inicio,10),fim=texto(req.query.fim,10),hoje=hojeDaEmpresa(config);
    if(inicio&&!dataValida(inicio)||fim&&!dataValida(fim)||inicio&&fim&&inicio>fim)return falha(res,"Período inválido.");
    const all=(await lista(req.corp)).filter(d=>opera(req.corp,d));
    const registros=all.filter(d=>!filtro||d.destino===filtro);
    const paines=setores.filter(s=>!filtro||s.id===filtro).map(s=>({...s,...indicadores(all.filter(d=>d.destino===s.id),hoje,inicio,fim)}));
    return res.renderizar("paginas/corporativo-insights.html",{...comum(req,"insights","Zen Insights"),k:indicadores(registros,hoje,inicio,fim),paines,filtro,setores_visiveis:setores,inicio,fim,hoje});
  });
}
