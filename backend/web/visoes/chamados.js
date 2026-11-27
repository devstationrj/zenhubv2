import { ROTAS, url } from "../rotas.js";
import { exigirLogin, exigirAdministracao } from "../seguranca.js";
import { idDe, naoEncontrado } from "./comum.js";
import { podeAdministrar, podeMexerNaConta } from "../../dominio/permissoes.js";
import { carregarUsuario } from "../../dominio/contas.js";
import { SETORES, ACESSOS, ESTADOS, TIPOS, finalizado, setorValido, atende, podeVer, prioridade, SLA, prazo, acessosTI, filtroVisivel } from "../../dominio/chamados.js";

const texto=(v,n)=>typeof v==="string"?v.trim().slice(0,n):"";
const agora=()=>new Date().toISOString();
const niveis=["baixo","medio","alto"];
const baseSql=`SELECT c.*, COALESCE(p.nome,u.username,'Usuário excluído') solicitante,
  COALESCE(r.nome,a.username,'') responsavel
  FROM core_ti_chamado c
  LEFT JOIN auth_user u ON u.id=c.solicitante_id
  LEFT JOIN core_responsavel p ON p.usuario_id=u.id
  LEFT JOIN auth_user a ON a.id=c.responsavel_id
  LEFT JOIN core_responsavel r ON r.usuario_id=a.id`;
const negado=(res)=>res.status(403).renderizar("paginas/403.html",{titulo:"Sem permissão",mensagem:"A fila e a operação são exclusivas dos prestadores de suporte autorizados para este setor."});
const invalido=(res,m)=>res.status(400).type("text/plain").send(m);
const rotuloSetor=s=>ACESSOS.find(x=>x.id===s)?.nome||s;
const dadosComuns={aba:"chamados",titulo:"Chamados",subtitulo:"Serviços internos, incidentes e acompanhamento de atendimento.",setores:SETORES,estados:ESTADOS,tipos:TIPOS};
const evento=async(tx,id,autor,mensagem,interno=false)=>tx.inserir("core_ti_evento",{chamado_id:id,autor_id:autor,mensagem,interno:interno?1:0,criado_em:agora()});
function enfeitar(c){return {...c,setor_nome:rotuloSetor(c.setor),status_nome:ESTADOS[c.status]||c.status,tipo_nome:TIPOS[c.tipo],codigo:"TI-"+String(c.id).padStart(5,"0"),finalizado:finalizado(c),atrasado:!finalizado(c)&&!!c.prazo_solucao&&c.prazo_solucao<agora()};}

export function registrarChamados(app,{banco,registrar}){
  const acesso=async(req)=>["diretoria","desenvolvimento"].includes(req.corp?.papel)?["gestao_ti"]:acessosTI(banco,req.usuario.id);
  const porId=async(id,tx=banco)=>id?tx.um(baseSql+" WHERE c.id = ?",[id]):null;
  const listar=async(req,roles)=>{
    const f=filtroVisivel(req.usuario,roles);
    return (await banco.consultar(baseSql+" WHERE ("+f.sql+") ORDER BY c.atualizado_em DESC, c.id DESC",f.args)).map(enfeitar);
  };
  const abas=(req,roles,lista)=>{
    const setor=(c)=>atende(roles,c.setor);
    const meus=lista.filter(c=>Number(c.solicitante_id)===Number(req.usuario.id)&&c.tipo!=="problema"&&!c.finalizado);
    const fila=lista.filter(c=>setor(c)&&c.tipo!=="problema"&&!c.finalizado);
    const pendentes=fila.filter(c=>c.status==="triagem");
    const andamento=fila.filter(c=>c.status!=="triagem");
    const problemas=lista.filter(c=>setor(c)&&c.tipo==="problema"&&!c.finalizado);
    const historico=lista.filter(c=>c.finalizado);
    return {
      tabs:[{id:"visao",nome:"Visão geral"},{id:"novo",nome:"Novo chamado"},{id:"meus",nome:"Meus chamados",total:meus.length},
        ...(roles.length?[{id:"pendentes",nome:"Pendentes",total:pendentes.length},{id:"andamento",nome:"Em atendimento",total:andamento.length},{id:"problemas",nome:"Problemas",total:problemas.length}]:[]),
        {id:"historico",nome:"Histórico",total:historico.length},
        ...(roles.length?[{id:"indicadores",nome:"Indicadores"}]:[]),
        ...(podeAdministrar(req.usuario)?[{id:"permissoes",nome:"Permissões"}]:[])],
      meus,pendentes,andamento,problemas,historico,fila
    };
  };
  app.get(ROTAS.chamados,exigirLogin,async(req,res)=>{
    const roles=await acesso(req);
    const lista=await listar(req,roles);
    const a=abas(req,roles,lista),tab=texto(req.query.aba,30)||"visao";
    if(!a.tabs.some(x=>x.id===tab))return negado(res);
    const areas=SETORES.filter(s=>atende(roles,s.id));
    let contas=[], grants=[];
    if(tab==="permissoes"){
      contas=await banco.consultar(`SELECT u.id,u.username,u.is_superuser,COALESCE(p.nome,u.username) nome,COALESCE(p.area,'') area
       FROM auth_user u LEFT JOIN core_responsavel p ON p.usuario_id=u.id WHERE u.is_active=1 ORDER BY nome`);
      contas=contas.filter(x=>podeMexerNaConta(req.usuario,x));
      grants=await banco.consultar("SELECT usuario_id,setor FROM core_ti_acesso");
      contas=contas.map(u=>({...u,perfis:ACESSOS.map(s=>({...s,marcado:grants.some(g=>Number(g.usuario_id)===Number(u.id)&&g.setor===s.id)}))}));
    }
    const linhas=tab==="visao"?a.meus.slice(0,8):a[tab]||[];
    const indicadores=areas.map(s=>({nome:s.nome,ativos:a.fila.filter(c=>c.setor===s.id).length,pendentes:a.pendentes.filter(c=>c.setor===s.id).length,
      atrasados:a.fila.filter(c=>c.setor===s.id&&c.atrasado).length,concluidos:a.historico.filter(c=>c.setor===s.id&&c.tipo!=="problema").length}));
    return res.renderizar("paginas/chamados.html",{...dadosComuns,...a,tab,linhas,roles,areas,contas,indicadores,acessos:ACESSOS,prestador:roles.length>0,
      total_proprios_finalizados:a.historico.filter(c=>Number(c.solicitante_id)===Number(req.usuario.id)&&c.tipo!=="problema").length});
  });
  app.post(ROTAS.chamados_permissoes,exigirAdministracao,async(req,res)=>{
    const id=idDe(req.body.usuario_id),setor=texto(req.body.setor,30),acao=texto(req.body.acao,20);
    if(!id||!ACESSOS.some(s=>s.id===setor)||!["conceder","revogar"].includes(acao))return invalido(res,"Permissão inválida.");
    const alvo=await carregarUsuario(banco,id);
    if(!alvo||!alvo.is_active||!podeMexerNaConta(req.usuario,alvo))return negado(res);
    await banco.transacao(async tx=>{
      if(acao==="conceder"){
        await tx.executar("INSERT INTO core_ti_acesso(usuario_id,setor) VALUES (?,?) ON CONFLICT(usuario_id,setor) DO NOTHING",[id,setor]);
      }else{
        await tx.executar("DELETE FROM core_ti_acesso WHERE usuario_id=? AND setor=?",[id,setor]);
        const restantes=await acessosTI(tx,id);
        for(const s of SETORES.filter(s=>!atende(restantes,s.id))){
          await tx.executar("UPDATE core_ti_chamado SET responsavel_id=NULL, atualizado_em=? WHERE responsavel_id=? AND setor=? AND status IN ('triagem','em_atendimento','aguardando_usuario')",[agora(),id,s.id]);
        }
      }
    });
    registrar?.log?.("[chamados] alteração de permissão TI: conta "+id+" / "+setor+" / "+acao+" por "+req.usuario.id);
    return res.redirect(url("chamados")+"?aba=permissoes");
  });
  app.post(ROTAS.criar_chamado,exigirLogin,async(req,res)=>{
    const roles=await acesso(req),tipo=texto(req.body.tipo,20),setor=texto(req.body.setor,30),titulo=texto(req.body.titulo,140),descricao=texto(req.body.descricao,5000);
    if(!["solicitacao","incidente","problema"].includes(tipo)||!setorValido(setor)||titulo.length<8||descricao.length<15)return invalido(res,"Informe um tipo, setor, título (8+) e descrição (15+).");
    if(tipo==="problema"&&!atende(roles,setor))return negado(res);
    const stamp=agora();
    const id=await banco.transacao(async tx=>{
      const id=await tx.inserir("core_ti_chamado",{tipo,setor,titulo,descricao,solicitante_id:req.usuario.id,status:"triagem",criado_em:stamp,atualizado_em:stamp,prazo_resposta:prazo(stamp,4)});
      await evento(tx,id,req.usuario.id,tipo==="problema"?"Problema registrado pela equipe de TI.":"Chamado aberto.",tipo==="problema");
      return id;
    });
    return res.redirect(url("chamado_detalhe",id));
  });
  app.get(ROTAS.chamado_detalhe,exigirLogin,async(req,res)=>{
    const roles=await acesso(req),c=await porId(idDe(req.params.pk));
    if(!c||!podeVer(req.usuario,roles,c))return naoEncontrado(res);
    const operar=atende(roles,c.setor);
    const eventos=await banco.consultar(`SELECT e.*,COALESCE(p.nome,u.username,'Usuário excluído') autor
      FROM core_ti_evento e LEFT JOIN auth_user u ON u.id=e.autor_id
      LEFT JOIN core_responsavel p ON p.usuario_id=u.id WHERE e.chamado_id=?`+(operar?"":" AND e.interno=0")+" ORDER BY e.id",[c.id]);
    const problemas=operar&&c.tipo==="incidente"?await banco.consultar("SELECT id,titulo,status FROM core_ti_chamado WHERE setor=? AND tipo='problema' ORDER BY atualizado_em DESC",[c.setor]):[];
    const relacionados=operar&&c.tipo==="problema"?(await banco.consultar(baseSql+" WHERE c.problema_id=? AND c.setor=? AND c.tipo='incidente' ORDER BY c.id",[c.id,c.setor])).map(enfeitar):[];
    const incidentes=operar&&c.tipo==="problema"&&!finalizado(c)?(await banco.consultar(baseSql+" WHERE c.setor=? AND c.tipo='incidente' AND c.problema_id IS NULL ORDER BY c.id",[c.setor])).map(enfeitar):[];
    return res.renderizar("paginas/chamado-detalhe.html",{...dadosComuns,c:enfeitar(c),operar,eventos,problemas,relacionados,incidentes,niveis,prestador:roles.length>0,finalizado:finalizado(c)});
  });
  app.post(ROTAS.chamado_atualizar,exigirLogin,async(req,res)=>{
    const roles=await acesso(req),id=idDe(req.params.pk),c=await porId(id);
    if(!c||!podeVer(req.usuario,roles,c))return naoEncontrado(res);
    const op=texto(req.body.acao,30),operar=atende(roles,c.setor);
    if(op==="confirmar"){
      if(c.tipo==="problema"||Number(c.solicitante_id)!==Number(req.usuario.id)||c.status!=="resolvido")return negado(res);
      await banco.transacao(async tx=>{
        const r=await tx.executar("UPDATE core_ti_chamado SET status='fechado', atualizado_em=? WHERE id=? AND status='resolvido'",[agora(),id]);
        if(r.alterados)await evento(tx,id,req.usuario.id,"Solicitante confirmou a solução.");
      });
      return res.redirect(url("chamado_detalhe",id));
    }
    if(!operar)return negado(res);
    if(op==="vincular"){
      const incidente=c.tipo==="problema"?await porId(idDe(req.body.incidente_id)):c;
      const problema=c.tipo==="problema"?c:(req.body.problema_id?await porId(idDe(req.body.problema_id)):null);
      if(!incidente||incidente.tipo!=="incidente"||incidente.setor!==c.setor||
        (problema&&(problema.tipo!=="problema"||problema.setor!==c.setor||finalizado(problema)))||
        (c.tipo==="problema"&&!problema)||(req.body.problema_id&&!problema))return invalido(res,"Vínculo inválido ou fora do setor.");
      await banco.transacao(async tx=>{
        await tx.executar("UPDATE core_ti_chamado SET problema_id=?,atualizado_em=? WHERE id=?",[problema?.id??null,agora(),incidente.id]);
        await evento(tx,incidente.id,req.usuario.id,problema?"Incidente vinculado ao problema TI-"+String(problema.id).padStart(5,"0")+".":"Vínculo com problema removido.",true);
      });
      return res.redirect(url("chamado_detalhe",id));
    }
    if(["fechado","cancelado"].includes(c.status))return invalido(res,"Chamado encerrado.");
    const stamp=agora();
    if(op==="classificar"){
      const impacto=texto(req.body.impacto,15),urgencia=texto(req.body.urgencia,15),motivo=texto(req.body.motivo,500);
      if(!niveis.includes(impacto)||!niveis.includes(urgencia)||motivo.length<10)return invalido(res,"Classifique impacto e urgência e justifique em pelo menos 10 caracteres.");
      const p=prioridade(impacto,urgencia);
      await banco.transacao(async tx=>{
        await tx.executar("UPDATE core_ti_chamado SET impacto=?,urgencia=?,prioridade=?,prazo_resposta=?,prazo_solucao=?,atualizado_em=?,primeira_resposta_em=COALESCE(primeira_resposta_em,?) WHERE id=?",[impacto,urgencia,p,prazo(c.criado_em,SLA[p][0]),prazo(c.criado_em,SLA[p][1]),stamp,stamp,id]);
        await evento(tx,id,req.usuario.id,"Classificação "+p+": "+motivo,true);
      });
    }else if(op==="assumir"){
      await banco.transacao(async tx=>{
        await tx.executar("UPDATE core_ti_chamado SET responsavel_id=?,atualizado_em=? WHERE id=?",[req.usuario.id,stamp,id]);
        await evento(tx,id,req.usuario.id,"Atendimento assumido.");
      });
    }else if(op==="status"){
      const status=texto(req.body.status,30),solucao=texto(req.body.solucao,3000);
      if(!Object.hasOwn(ESTADOS,status)||status==="fechado"&&c.status!=="resolvido"||!["triagem","cancelado"].includes(status)&&c.prioridade==="Pendente"||status==="resolvido"&&solucao.length<10)return invalido(res,"Classifique antes de atender; informe a solução ao resolver e resolva antes de fechar.");
      if(status!=="triagem"&&status!=="cancelado"&&status!=="fechado"&&!c.responsavel_id)return invalido(res,"Assuma o atendimento primeiro.");
      await banco.transacao(async tx=>{
        await tx.executar("UPDATE core_ti_chamado SET status=?,solucao=?,resolvido_em=?,atualizado_em=?,primeira_resposta_em=COALESCE(primeira_resposta_em,?) WHERE id=?",[status,status==="resolvido"?solucao:c.solucao,["resolvido","fechado"].includes(status)?(c.resolvido_em||stamp):null,stamp,stamp,id]);
        await evento(tx,id,req.usuario.id,"Status: "+ESTADOS[status]+".");
      });
    }else return invalido(res,"Ação inválida.");
    return res.redirect(url("chamado_detalhe",id));
  });
  app.post(ROTAS.chamado_mensagem,exigirLogin,async(req,res)=>{
    const roles=await acesso(req),id=idDe(req.params.pk),c=await porId(id);
    if(!c||!podeVer(req.usuario,roles,c))return naoEncontrado(res);
    if(["fechado","cancelado"].includes(c.status))return invalido(res,"Chamado encerrado.");
    const mensagem=texto(req.body.mensagem,3000),interno=req.body.interno==="1";
    if(interno&&!atende(roles,c.setor))return negado(res);
    if(mensagem.length<2)return invalido(res,"Escreva uma mensagem.");
    const stamp=agora();
    await banco.transacao(async tx=>{
      await evento(tx,id,req.usuario.id,mensagem,interno);
      if(atende(roles,c.setor)&&!interno)await tx.executar("UPDATE core_ti_chamado SET atualizado_em=?,primeira_resposta_em=COALESCE(primeira_resposta_em,?) WHERE id=?",[stamp,stamp,id]);
      else await tx.executar("UPDATE core_ti_chamado SET atualizado_em=? WHERE id=?",[stamp,id]);
    });
    return res.redirect(url("chamado_detalhe",id));
  });
}
