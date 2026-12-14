import { ROTAS, url } from "../rotas.js";
import { artigosConhecimentoVisiveis } from "./conhecimento.js";
import { registrarAuditoriaPersistente } from "../auditoria.js";
import { exigirLogin, exigirAdministracao } from "../seguranca.js";
import { idDe, naoEncontrado } from "./comum.js";
import { podeMexerNaConta } from "../../dominio/permissoes.js";
import { carregarUsuario } from "../../dominio/contas.js";
import { nomeParaMostrar } from "../uploads.js";
import { CATEGORIAS, IMPACTOS, TRANSICOES_TI, papeisTI, SETORES, ACESSOS, ESTADOS, TIPOS, finalizado, setorValido, atende, podeVer, prioridade, SLA, prazo, filtroVisivel, motivosEscalonamento } from "../../dominio/chamados.js";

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
const dadosComuns={categorias:CATEGORIAS,impactos:IMPACTOS,aba:"chamados",titulo:"Chamados",subtitulo:"Serviços internos, incidentes e acompanhamento de atendimento.",setores:SETORES,estados:ESTADOS,tipos:TIPOS};
const evento=async(tx,id,autor,mensagem,interno=false)=>tx.inserir("core_ti_evento",{chamado_id:id,autor_id:autor,mensagem,interno:interno?1:0,criado_em:agora()});
function enfeitar(c){return {...c,categoria_nome:CATEGORIAS.find(x=>x.id===c.categoria)?.nome||"Outros",impacto_nome:IMPACTOS[c.impacto]||"A classificar",impacto_informado_nome:IMPACTOS[c.impacto_informado]||"Não informado",setor_nome:rotuloSetor(c.setor),status_nome:ESTADOS[c.status]||c.status,tipo_nome:TIPOS[c.tipo],codigo:"TI-"+String(c.id).padStart(5,"0"),finalizado:finalizado(c),atrasado:!finalizado(c)&&!!c.prazo_solucao&&c.prazo_solucao<agora()};}

export function registrarChamados(app,{banco,registrar}){
  const acesso=req=>papeisTI(banco,req.usuario);
  const porId=async(id,tx=banco)=>id?tx.um(baseSql+" WHERE c.id = ?",[id]):null;
  const listar=async(req,roles,fila)=>{
    const f=fila?{sql:"c.setor IN ("+SETORES.filter(s=>atende(roles,s.id)).map(()=>"?").join(",")+")",args:SETORES.filter(s=>atende(roles,s.id)).map(s=>s.id)}:filtroVisivel(req.usuario,[]);
    return (await banco.consultar(baseSql+" WHERE ("+f.sql+") ORDER BY c.atualizado_em DESC, c.id DESC",f.args)).map(enfeitar);
  };
  const abas=(req,roles,lista,operacao)=>{
    const setor=(c)=>atende(roles,c.setor);
    const meus=lista.filter(c=>Number(c.solicitante_id)===Number(req.usuario.id)&&c.tipo!=="problema"&&(!c.finalizado||c.status==="resolvido"));
    const fila=lista.filter(c=>setor(c)&&c.tipo!=="problema"&&!c.finalizado);
    const pendentes=fila.filter(c=>!c.responsavel_id);
    const andamento=fila.filter(c=>c.responsavel_id);
    const escalonados=fila.map(c=>({...c,escalonamento:motivosEscalonamento(c)})).filter(c=>c.escalonamento.length).sort((a,b)=>String(a.prioridade).localeCompare(String(b.prioridade))||b.escalonamento.length-a.escalonamento.length||a.criado_em.localeCompare(b.criado_em));
    const resolvidos=lista.filter(c=>c.status==="resolvido"&&c.tipo!=="problema");
    pendentes.sort((a,b)=>String(a.prioridade).localeCompare(String(b.prioridade))||a.criado_em.localeCompare(b.criado_em));
    const problemas=lista.filter(c=>setor(c)&&c.tipo==="problema"&&!c.finalizado);
    const historico=lista.filter(c=>c.finalizado);
    return {
      tabs:[...(operacao?[{id:"pendentes",nome:"Pendentes",total:pendentes.length},{id:"andamento",nome:"Em atendimento",total:andamento.length},{id:"escalonados",nome:"Escalonados",total:escalonados.length},{id:"problemas",nome:"Problemas",total:problemas.length}]:[{id:"visao",nome:"Resumo"},{id:"novo",nome:"Novo chamado"},{id:"meus",nome:"Meus chamados",total:meus.length}]),
        {id:"resolvidos",nome:"Aguardando fechamento",total:resolvidos.length},{id:"historico",nome:"Histórico",total:historico.length},
        ...(operacao?[{id:"indicadores",nome:"Indicadores"}]:[]),
        ...(operacao&&req.usuario.is_superuser?[{id:"permissoes",nome:"Permissões"}]:[])],
      meus,pendentes,andamento,escalonados,problemas,historico,resolvidos,fila
    };
  };
  // Rotas independentes; as abas operacionais antigas continuam compatíveis.
  const abasOperacionais=["pendentes","andamento","escalonados","problemas","indicadores","permissoes"];
  const painel=operacao=>async(req,res)=>{
    const roles=await acesso(req);
    if(operacao&&!roles.length)return negado(res);
    const tab=texto(req.query.aba,30)||(operacao?"pendentes":"visao");
    const lista=await listar(req,roles,operacao);
    const a=abas(req,roles,lista,operacao);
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
      atrasados:a.fila.filter(c=>c.setor===s.id&&c.atrasado).length,concluidos:a.historico.filter(c=>c.setor===s.id&&c.tipo!=="problema"&&c.status==="fechado").length,
      aguardando_fechamento:a.historico.filter(c=>c.setor===s.id&&c.tipo!=="problema"&&c.status==="resolvido").length,
      cancelados:a.historico.filter(c=>c.setor===s.id&&c.tipo!=="problema"&&c.status==="cancelado").length}));
    return res.renderizar("paginas/chamados.html",{...dadosComuns,...a,tab,linhas,roles,areas,contas,indicadores,acessos:ACESSOS,prestador:roles.length>0,operacao_chamados:operacao,
      titulo:operacao?"Fila de atendimento":"Meus chamados",subtitulo:operacao?"Triagem e operação das filas autorizadas.":"Abra e acompanhe seus próprios chamados.",
      total_proprios_finalizados:a.historico.filter(c=>Number(c.solicitante_id)===Number(req.usuario.id)&&c.tipo!=="problema").length});
  };
  app.get(ROTAS.chamados,exigirLogin,(req,res)=>painel(abasOperacionais.includes(req.query.aba))(req,res));
  app.get(ROTAS.chamados_fila,exigirLogin,painel(true));
  app.post(ROTAS.chamados_permissoes,exigirAdministracao,async(req,res)=>{
    if(!req.usuario.is_superuser)return negado(res);
    const id=idDe(req.body.usuario_id),setor=texto(req.body.setor,30),acao=texto(req.body.acao,20);
    if(!id||!ACESSOS.some(s=>s.id===setor)||!["conceder","revogar"].includes(acao))return invalido(res,"Permissão inválida.");
    const alvo=await carregarUsuario(banco,id);
    if(!alvo||!alvo.is_active||!podeMexerNaConta(req.usuario,alvo))return negado(res);
    await banco.transacao(async tx=>{
      if(acao==="conceder"){
        await tx.executar("INSERT INTO core_ti_acesso(usuario_id,setor) VALUES (?,?) ON CONFLICT(usuario_id,setor) DO NOTHING",[id,setor]);
      }else{
        await tx.executar("DELETE FROM core_ti_acesso WHERE usuario_id=? AND setor=?",[id,setor]);
        const restantes=await papeisTI(tx,alvo);
        for(const s of SETORES.filter(s=>!atende(restantes,s.id))){
          await tx.executar("UPDATE core_ti_chamado SET responsavel_id=NULL, status=CASE WHEN status='resolvido' THEN status ELSE 'triagem' END, atualizado_em=? WHERE responsavel_id=? AND setor=? AND status IN ('triagem','em_atendimento','aguardando_usuario','resolvido')",[agora(),id,s.id]);
        }
      }
    });
    await registrarAuditoriaPersistente(banco,registrar??console,"chamados",acao==="conceder"?"permissao_ti_concedida":"permissao_ti_revogada",req.usuario.id,id);
    return res.redirect(url("chamados_fila")+"?aba=permissoes");
  });
  app.post(ROTAS.criar_chamado,exigirLogin,async(req,res)=>{
    const roles=await acesso(req),tipo=texto(req.body.tipo,20),categoria=texto(req.body.categoria,30)||"outros",cat=CATEGORIAS.find(x=>x.id===categoria),setor=req.body.categoria?cat?.setor:texto(req.body.setor,30),titulo=texto(req.body.titulo,140),descricao=texto(req.body.descricao,5000);
    const impacto=texto(req.body.impacto_informado,15)||"baixo",urgencia=tipo==="incidente"?"alto":"baixo";
    if(!cat||!Object.hasOwn(IMPACTOS,impacto))return invalido(res,"Selecione categoria e alcance do impacto.");
    if(req.arquivoRecusado)return invalido(res,req.arquivoRecusado);
    const arquivos=req.arquivos||[],evidencias=[];
    if(arquivos.length>3)return invalido(res,"Envie até três prints.");
    for(const a of arquivos){
      const buf=a.buffer;
      if(!Buffer.isBuffer(buf)||buf.length>2*1024*1024||buf.length<16)return invalido(res,"Cada print deve ter até 2 MB.");
      const mime=buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?"image/png":buf[0]===255&&buf[1]===216&&buf[2]===255?"image/jpeg":buf.toString("ascii",0,4)==="RIFF"&&buf.toString("ascii",8,12)==="WEBP"?"image/webp":null;
      if(!mime)return invalido(res,"Apenas prints PNG, JPEG e WebP.");
      evidencias.push({nome:nomeParaMostrar(a.nome),mime,conteudo:buf.toString("base64"),tamanho:buf.length});
    }
    const p=prioridade(impacto,urgencia);
    if(!["solicitacao","incidente","problema"].includes(tipo)||!setorValido(setor)||titulo.length<8||descricao.length<15)return invalido(res,"Informe um tipo, setor, título (8+) e descrição (15+).");
    if(tipo==="problema"&&!atende(roles,setor))return negado(res);
    const stamp=agora();
    const id=await banco.transacao(async tx=>{
      const id=await tx.inserir("core_ti_chamado",{tipo,setor,titulo,descricao,solicitante_id:req.usuario.id,status:"triagem",categoria,impacto_informado:impacto,impacto,urgencia,prioridade:p,criado_em:stamp,atualizado_em:stamp,prazo_resposta:prazo(stamp,SLA[p][0]),prazo_solucao:prazo(stamp,SLA[p][1])});
      for(const a of evidencias)await tx.inserir("core_ti_evidencia",{...a,chamado_id:id});
      await evento(tx,id,req.usuario.id,tipo==="problema"?"Problema registrado pela equipe de TI.":"Chamado aberto.",tipo==="problema");
      return id;
    });
    return res.redirect(url(tipo==="problema"?"chamado_fila_detalhe":"chamado_detalhe",id));
  });
  const detalhe=forcarFila=>async(req,res)=>{
    const roles=await acesso(req),c=await porId(idDe(req.params.pk));
    if(!c||!podeVer(req.usuario,roles,c))return naoEncontrado(res);
    const proprio=c.tipo!=="problema"&&Number(c.solicitante_id)===Number(req.usuario.id);
    const operar=atende(roles,c.setor)&&(forcarFila||!proprio);
    if(forcarFila&&!operar)return naoEncontrado(res);
    const eventos=await banco.consultar(`SELECT e.*,COALESCE(p.nome,u.username,'Usuário excluído') autor
      FROM core_ti_evento e LEFT JOIN auth_user u ON u.id=e.autor_id
      LEFT JOIN core_responsavel p ON p.usuario_id=u.id WHERE e.chamado_id=?`+(operar?"":" AND e.interno=0")+" ORDER BY e.id",[c.id]);
    const problemas=operar&&c.tipo==="incidente"?await banco.consultar("SELECT id,titulo,status FROM core_ti_chamado WHERE setor=? AND tipo='problema' ORDER BY atualizado_em DESC",[c.setor]):[];
    const relacionados=operar&&c.tipo==="problema"?(await banco.consultar(baseSql+" WHERE c.problema_id=? AND c.setor=? AND c.tipo='incidente' ORDER BY c.id",[c.id,c.setor])).map(enfeitar):[];
    const incidentes=operar&&c.tipo==="problema"&&!finalizado(c)?(await banco.consultar(baseSql+" WHERE c.setor=? AND c.tipo='incidente' AND c.problema_id IS NULL ORDER BY c.id",[c.setor])).map(enfeitar):[];
    const evidencias=await banco.consultar("SELECT id,nome,tamanho FROM core_ti_evidencia WHERE chamado_id=? ORDER BY id",[c.id]);
    const responsavel=Number(c.responsavel_id)===Number(req.usuario.id),gestao=roles.includes("gestao_ti");
    const podeVincular=operar&&(responsavel||gestao)&&["resolvido","fechado"].includes(c.status)&&req.veAba("mural");
    const artigos=req.veAba("mural")&&(c.artigo_conhecimento_id||podeVincular)?await artigosConhecimentoVisiveis(banco,req.corp):[];
    const artigo=artigos.find(a=>Number(a.id)===Number(c.artigo_conhecimento_id))||null;
    res.set("Cache-Control","private, no-store");
    return res.renderizar("paginas/chamado-detalhe.html",{artigo,pode_vincular_artigo:podeVincular,artigos_vinculo:podeVincular?artigos.map(a=>({id:a.id,titulo:a.titulo,setor:a.setor_nome})):[],...dadosComuns,titulo:operar?"Fila de atendimento":"Meus chamados",operacao_chamados:operar,c:enfeitar(c),operar,evidencias,responsavel,gestao,pode_tratar:operar&&(responsavel||gestao)&&Boolean(c.responsavel_id),transicoes:(TRANSICOES_TI[c.status]||[]).map(id=>({id,nome:ESTADOS[id]})),eventos,problemas,relacionados,incidentes,niveis,prestador:roles.length>0,finalizado:finalizado(c)});
  };
  app.get(ROTAS.chamado_fila_detalhe,exigirLogin,detalhe(true));
  app.get(ROTAS.chamado_detalhe,exigirLogin,detalhe(false));
  app.post(ROTAS.chamado_conhecimento,exigirLogin,async(req,res)=>{
    const id=idDe(req.params.pk),c=await porId(id),roles=await acesso(req);
    if(!c||!podeVer(req.usuario,roles,c))return naoEncontrado(res);
    if(!req.veAba("mural")||!atende(roles,c.setor)||!(roles.includes("gestao_ti")||Number(c.responsavel_id)===Number(req.usuario.id))||!["resolvido","fechado"].includes(c.status))return negado(res);
    const raw=req.body.artigo_id,artigoId=idDe(raw);
    if(raw!==""&&!artigoId)return invalido(res,"Artigo inválido.");
    if(artigoId&&!(await artigosConhecimentoVisiveis(banco,req.corp)).some(a=>Number(a.id)===artigoId))return naoEncontrado(res);
    const ok=await banco.transacao(async tx=>{
      const r=await tx.executar("UPDATE core_ti_chamado SET artigo_conhecimento_id=?,atualizado_em=? WHERE id=? AND status=? AND "+(c.responsavel_id?"responsavel_id=?":"responsavel_id IS NULL"),[artigoId||null,agora(),id,c.status,...(c.responsavel_id?[c.responsavel_id]:[])]);
      if(r.alterados)await evento(tx,id,req.usuario.id,artigoId?"Referência de conhecimento vinculada.":"Referência de conhecimento removida.",true);
      return Boolean(r.alterados);
    });
    if(!ok)return res.sendStatus(409);
    return res.redirect(303,url("chamado_fila_detalhe",id));
  });
  app.get("/chamados/:pk/evidencia/:arquivo/",exigirLogin,async(req,res)=>{
    const c=await porId(idDe(req.params.pk)),roles=await acesso(req);
    if(!c||!podeVer(req.usuario,roles,c))return naoEncontrado(res);
    const a=await banco.um("SELECT mime,conteudo FROM core_ti_evidencia WHERE chamado_id=? AND id=?",[c.id,idDe(req.params.arquivo)||0]);
    if(!a||!["image/png","image/jpeg","image/webp"].includes(a.mime))return naoEncontrado(res);
    res.set({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Disposition":"attachment; filename=print."+({"image/png":"png","image/jpeg":"jpg","image/webp":"webp"}[a.mime])});
    return res.type(a.mime).send(Buffer.from(a.conteudo,"base64"));
  });
  app.post(ROTAS.chamado_atualizar,exigirLogin,async(req,res)=>{
    const roles=await acesso(req),id=idDe(req.params.pk),c=await porId(id);
    if(!c||!podeVer(req.usuario,roles,c))return naoEncontrado(res);
    const op=texto(req.body.acao,30),operar=atende(roles,c.setor),contexto=texto(req.query.contexto,10);
    if(contexto==="meus"&&(!["avaliar","confirmar","reabrir"].includes(op)||Number(c.solicitante_id)!==Number(req.usuario.id)))return negado(res);
    if(contexto==="fila"&&(!operar||["avaliar","confirmar","reabrir"].includes(op)))return negado(res);
    const destino=()=>url(contexto==="fila"?"chamado_fila_detalhe":"chamado_detalhe",id);
    if(op==="avaliar"){
      if(c.tipo==="problema"||Number(c.solicitante_id)!==Number(req.usuario.id)||c.status!=="fechado")return negado(res);
      if(typeof req.body.avaliacao!=="string"||! /^[1-5]$/.test(req.body.avaliacao))return invalido(res,"Selecione uma nota de 1 a 5.");
      const nota=Number(req.body.avaliacao);
      const r=await banco.executar("UPDATE core_ti_chamado SET avaliacao=?,avaliado_em=? WHERE id=? AND solicitante_id=? AND tipo<>'problema' AND status='fechado' AND avaliacao IS NULL",[nota,agora(),id,req.usuario.id]);
      if(!r.alterados)return res.status(409).send("Avaliação já registrada ou chamado alterado.");
      return res.redirect(destino());
    }
    if(op==="confirmar"||op==="reabrir"){
      if(c.tipo==="problema"||Number(c.solicitante_id)!==Number(req.usuario.id)||c.status!=="resolvido")return negado(res);
      const feedback=texto(req.body.feedback,3000);
      if(op==="reabrir"&&feedback.length<10)return invalido(res,"Explique por que a solução não resolveu o chamado.");
      const ok=await banco.transacao(async tx=>{
        // Decida a reabertura com o responsável atual na mesma instrução SQL.
        // A revogação de acesso pode ter removido o responsável após a leitura inicial.
        const r=await tx.executar("UPDATE core_ti_chamado SET status=CASE WHEN ? = 'confirmar' THEN 'fechado' WHEN responsavel_id IS NULL THEN 'triagem' ELSE 'em_atendimento' END,feedback=?,resolvido_em=CASE WHEN ? = 'confirmar' THEN resolvido_em ELSE NULL END,reaberturas=reaberturas+CASE WHEN ? = 'reabrir' THEN 1 ELSE 0 END,atualizado_em=? WHERE id=? AND status='resolvido' AND solicitante_id=?",[op,feedback,op,op,agora(),id,req.usuario.id]);
        if(r.alterados)await evento(tx,id,req.usuario.id,(op==="confirmar"?"Solicitante confirmou a solução.":"Solicitante reabriu o chamado.")+(feedback?" "+feedback:""));
        return Boolean(r.alterados);
      });
      if(!ok)return res.status(409).send("Chamado atualizado. Recarregue.");
      return res.redirect(destino());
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
      return res.redirect(destino());
    }
    if(["fechado","cancelado"].includes(c.status))return invalido(res,"Chamado encerrado.");
    const stamp=agora(),gestao=roles.includes("gestao_ti"),responsavel=Number(c.responsavel_id)===Number(req.usuario.id);
    if(op==="assumir"&&c.responsavel_id)return res.status(409).send("Este chamado já tem responsável.");
    if(c.responsavel_id&&!responsavel&&!gestao)return negado(res);
    if(op==="classificar"){
      const impacto=texto(req.body.impacto,15),urgencia=texto(req.body.urgencia,15),motivo=texto(req.body.motivo,500);
      if(!niveis.includes(impacto)||!niveis.includes(urgencia)||motivo.length<10)return invalido(res,"Classifique impacto e urgência e justifique em pelo menos 10 caracteres.");
      const calculada=prioridade(impacto,urgencia),p=texto(req.body.prioridade,5)||calculada;
      if(!Object.hasOwn(SLA,p))return invalido(res,"Prioridade inválida.");
      const ok=await banco.transacao(async tx=>{
        const r=await tx.executar("UPDATE core_ti_chamado SET impacto=?,urgencia=?,prioridade=?,prazo_resposta=?,prazo_solucao=?,atualizado_em=? WHERE id=? AND status=? AND "+(c.responsavel_id?"responsavel_id=?":"responsavel_id IS NULL"),[impacto,urgencia,p,prazo(c.criado_em,SLA[p][0]),prazo(c.criado_em,SLA[p][1]),stamp,id,c.status,...(c.responsavel_id?[c.responsavel_id]:[])]);
        if(r.alterados)await evento(tx,id,req.usuario.id,"Classificação: "+p+" (sugerida "+calculada+"), impacto "+IMPACTOS[impacto]+", urgência "+urgencia+". "+motivo,true);
        return Boolean(r.alterados);
      });
      if(!ok)return res.status(409).send("Chamado atualizado. Recarregue.");
    }else if(op==="assumir"){
      if(finalizado(c))return invalido(res,"Chamado já resolvido ou encerrado.");
      const ok=await banco.transacao(async tx=>{
        // Serializa a atribuição com a suspensão da conta responsável.
        const ativo=await tx.executar("UPDATE auth_user SET versao_passe=versao_passe WHERE id=? AND is_active=?",[req.usuario.id,true]);
        if(!Number(ativo.alterados)||!atende(await papeisTI(tx,req.usuario),c.setor))return false;
        const r=await tx.executar("UPDATE core_ti_chamado SET responsavel_id=?,status='em_atendimento',atualizado_em=?,primeira_resposta_em=COALESCE(primeira_resposta_em,?) WHERE id=? AND responsavel_id IS NULL AND status IN ('triagem','em_atendimento','aguardando_usuario')",[req.usuario.id,stamp,stamp,id]);
        if(r.alterados)await evento(tx,id,req.usuario.id,"Atendimento assumido; status: Em atendimento.");
        return Boolean(r.alterados);
      });
      if(!ok)return res.status(409).send("Este chamado já tem responsável. Atualize a página.");
    }else if(op==="devolver"){
      if(!c.responsavel_id||finalizado(c))return invalido(res,"Chamado não pode voltar à fila.");
      const motivo=texto(req.body.motivo,500);if(motivo.length<10)return invalido(res,"Justifique a devolução.");
      const ok=await banco.transacao(async tx=>{
        const r=await tx.executar("UPDATE core_ti_chamado SET responsavel_id=NULL,status='triagem',atualizado_em=? WHERE id=? AND responsavel_id=? AND status=?",[stamp,id,c.responsavel_id,c.status]);
        if(r.alterados)await evento(tx,id,req.usuario.id,"Devolvido à fila: "+motivo,true);
        return Boolean(r.alterados);
      });
      if(!ok)return res.status(409).send("Chamado atualizado. Recarregue.");
    }else if(op==="status"){
      const status=texto(req.body.status,30),solucao=texto(req.body.solucao,3000);
      if(!TRANSICOES_TI[c.status]?.includes(status)||status==="resolvido"&&solucao.length<10)return invalido(res,"Escolha uma transição válida e informe a solução ao resolver.");
      if(!c.responsavel_id)return invalido(res,"Assuma o atendimento primeiro.");
      if(status==="cancelado"&&solucao.length<10)return invalido(res,"Informe o motivo do cancelamento.");
      const ok=await banco.transacao(async tx=>{
        const r=await tx.executar("UPDATE core_ti_chamado SET status=?,solucao=?,resolvido_em=?,reaberturas=reaberturas+CASE WHEN status='resolvido' AND ?='em_atendimento' THEN 1 ELSE 0 END,atualizado_em=?,primeira_resposta_em=COALESCE(primeira_resposta_em,?) WHERE id=? AND status=? AND responsavel_id=?",[status,status==="resolvido"?solucao:c.solucao,["resolvido","fechado"].includes(status)?(c.resolvido_em||stamp):null,status,stamp,stamp,id,c.status,c.responsavel_id]);
        if(r.alterados)await evento(tx,id,req.usuario.id,"Status: "+ESTADOS[status]+"."+(status==="resolvido"||status==="cancelado"?" "+solucao:""));
        return Boolean(r.alterados);
      });
      if(!ok)return res.status(409).send("Chamado atualizado. Recarregue.");
    }else return invalido(res,"Ação inválida.");
    return res.redirect(destino());
  });
  app.post(ROTAS.chamado_mensagem,exigirLogin,async(req,res)=>{
    const roles=await acesso(req),id=idDe(req.params.pk),c=await porId(id);
    if(!c||!podeVer(req.usuario,roles,c))return naoEncontrado(res);
    if(["fechado","cancelado"].includes(c.status))return invalido(res,"Chamado encerrado.");
    const mensagem=texto(req.body.mensagem,3000),interno=req.body.interno==="1";
    const contexto=texto(req.query.contexto,10);
    if(contexto==="meus"&&(interno||c.tipo==="problema"||Number(c.solicitante_id)!==Number(req.usuario.id)))return negado(res);
    if(contexto==="fila"&&!atende(roles,c.setor))return negado(res);
    if(interno&&!atende(roles,c.setor))return negado(res);
    if(mensagem.length<2)return invalido(res,"Escreva uma mensagem.");
    const stamp=agora();
    await banco.transacao(async tx=>{
      await evento(tx,id,req.usuario.id,mensagem,interno);
      if(contexto!=="meus"&&atende(roles,c.setor)&&!interno)await tx.executar("UPDATE core_ti_chamado SET atualizado_em=?,primeira_resposta_em=COALESCE(primeira_resposta_em,?) WHERE id=?",[stamp,stamp,id]);
      else await tx.executar("UPDATE core_ti_chamado SET atualizado_em=? WHERE id=?",[stamp,id]);
    });
    return res.redirect(url(contexto==="fila"?"chamado_fila_detalhe":"chamado_detalhe",id));
  });
}
