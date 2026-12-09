import { ROTAS, url } from "../rotas.js";
import { exigirLogin } from "../seguranca.js";
import { hojeDaEmpresa } from "./comum.js";
import { alcanceDaAgenda, listaDaAgenda, arquivos, projetos } from "../../dominio/consultas.js";
import { alcanceDaEquipe } from "../../dominio/alcance-equipe.js";
import { demandasNaVisao, acessoPeloCartao } from "../../dominio/quadros.js";
import { compartilhaveis, contasParaConversar, mensagensNaoLidas } from "../../dominio/chat.js";
import { naoLidas, TIPOS_NO_SINO } from "../../dominio/notificacoes.js";
import { acessosTI, filtroVisivel, finalizado, ESTADOS as ESTADOS_TI } from "../../dominio/chamados.js";
import { convitesDaAgenda } from "../../dominio/agenda-confirmacoes.js";
import { avisos as comunicadosDaEmpresa } from "../../dominio/mural.js";
import { somarDias } from "../../dominio/tempo.js";
import { nomeSetor, pleno, ve, ativo, podeAprovar, ESTADOS as ESTADOS_CORP } from "../../dominio/corporativo.js";

const normal = v => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
export function corresponde(termo, ...campos) {
  const tokens = normal(termo).trim().split(/\s+/).filter(Boolean);
  const texto = normal(campos.join(" "));
  return tokens.length > 0 && tokens.every(t => texto.includes(t));
}
const item = (titulo, detalhe, href) => ({ titulo, detalhe, href });
const linkAgenda = a => a.aniversario ? null : a.reuniao ? a.reuniao_href : a.demanda ? url("cartao_detalhe",a.cartao_id) : url("item_agenda_detalhe",a.id);
const diaItem = a => item(a.titulo,[a.hora||"Sem horário",a.tipo_rotulo].filter(Boolean).join(" · "),linkAgenda(a));
const perfilValido = req => Boolean(req.corp && (req.corp.setor || pleno(req.corp)));
async function demandasCorp(banco,req) {
  if(!perfilValido(req))return [];
  const p=req.corp;
  const rows=await banco.consultar("SELECT id,titulo,categoria,estado,prazo,origem,destino,autor_id,responsavel_id FROM core_corp_demanda"+(pleno(p)?"":" WHERE origem=? OR destino=?")+" ORDER BY atualizado_em DESC,id DESC",pleno(p)?[]:[p.setor,p.setor]);
  return rows.filter(d=>ve(p,d));
}
async function chamadosVisiveis(banco,req) {
  if(!req.veAba("chamados"))return [];
  const roles=pleno(req.corp)?["gestao_ti"]:await acessosTI(banco,req.usuario.id);
  const f=filtroVisivel(req.usuario,roles);
  return banco.consultar("SELECT c.id,c.titulo,c.tipo,c.status,c.solicitante_id,c.responsavel_id,c.setor FROM core_ti_chamado c WHERE ("+f.sql+") ORDER BY c.atualizado_em DESC,c.id DESC",f.args);
}
const protocolo = c => "TI-"+String(c.id).padStart(5,"0");
const chamadoItem = c => item(c.titulo,protocolo(c)+" · "+(ESTADOS_TI[c.status]||c.status),url("chamado_detalhe",c.id));
const corpItem = d => item(d.titulo,(ESTADOS_CORP[d.estado]||d.estado)+" · "+(d.prazo||"Sem prazo"),url("corp_detalhe",d.id));
export function registrarZenUx(app,{banco,config}){
  app.get(ROTAS.zen_meu_dia,exigirLogin,async(req,res)=>{
    const hoje=hojeDaEmpresa(config),u=req.usuario;
    const tipos=TIPOS_NO_SINO.filter(t=>req.veAba(t==="demanda"?"demandas":"agenda"));
    const [agenda,quadros,corp,chamados,mensagens,avisos,convites,comunicados]=await Promise.all([
      req.veAba("agenda")?listaDaAgenda(banco,hoje,{...alcanceDaAgenda(u),modo:"pessoal"}):null,
      req.veAba("demandas")?demandasNaVisao(banco,u,hoje,config.fuso):null,
      demandasCorp(banco,req),chamadosVisiveis(banco,req),
      req.veAba("chat")?mensagensNaoLidas(banco,u):null,
      tipos.length?naoLidas(banco,u.id,{tipos}):0,
      req.veAba("agenda")?convitesDaAgenda(banco,u,config.fuso):[],
      req.veAba("mural")?comunicadosDaEmpresa(banco,u,{limite:4}):[]
    ]);
    const aprovacoes=perfilValido(req)&&["gestor","diretoria"].includes(req.corp.papel)?(await banco.consultar("SELECT d.id FROM core_corp_demanda d JOIN core_corp_aprovacao a ON a.demanda_id=d.id WHERE a.estado=\'pendente\' AND d.estado NOT IN (\'concluida\',\'cancelada\')")).map(r=>corp.find(d=>Number(d.id)===Number(r.id))).filter(d=>d&&podeAprovar(req.corp,u.id,d)):[];
    const minhas=corp.filter(d=>ativo(d)&&Number(d.responsavel_id)===Number(u.id));
    const tickets=chamados.filter(c=>c.tipo!=="problema"&&Number(c.solicitante_id)===Number(u.id)&&(!finalizado(c)||c.status==="resolvido"));
    const dias=agenda?.dias||[],hojeItens=dias.find(d=>d.data===hoje)?.itens||[];
    const compromissos=hojeItens.filter(a=>!a.demanda&&!a.aniversario);
    const aniversarios=hojeItens.filter(a=>a.aniversario);
    const proximos=dias.filter(d=>d.data>hoje).flatMap(d=>d.itens.filter(a=>!a.demanda&&!a.aniversario)).slice(0,5);
    const pendentes=convites.filter(c=>c.estado==="pendente");
    const urgentes=minhas.filter(d=>d.prazo&&d.prazo<=somarDias(hoje,3)).sort((a,b)=>a.prazo.localeCompare(b.prazo));
    const prioridades=[...urgentes.map(corpItem),...tickets.filter(c=>c.status==="resolvido").map(chamadoItem)];
    const resumo=[
      ...(["gestor","diretoria"].includes(req.corp?.papel)?[{rotulo:"Aprovações a decidir",valor:aprovacoes.length,detalhe:"Solicitações autorizadas para sua decisão",href:"/trabalho/?aba=aprovacoes"}]:[]),
      ...(quadros?[{rotulo:"Tarefas em quadros acessíveis",valor:quadros.abertas,detalhe:quadros.atrasadas+" em atraso",href:url("demandas")}]:[]),
      ...(perfilValido(req)?[{rotulo:"Demandas atribuídas a mim",valor:minhas.length,detalhe:urgentes.length+" com prazo próximo ou vencido",href:url("corporativo")+"?aba=recebidas"}]:[]),
      ...(agenda?[{rotulo:"Compromissos de hoje",valor:compromissos.length,detalhe:"Próprios e confirmados",href:url("agenda")+"?modo=pessoal"},{rotulo:"Convites pendentes",valor:pendentes.length>=100?pendentes.length+" (lista)":pendentes.length,detalhe:"Aguardam sua decisão",href:"/agenda/convites/"}]:[]),
      ...(req.veAba("chamados")?[{rotulo:"Meus chamados",valor:tickets.length,detalhe:tickets.filter(c=>c.status==="resolvido").length+" aguardando confirmação",href:url("chamados")+"?aba=meus"}]:[])
    ];
    const prazosVisiveis=[];
    for(const a of quadros?.atencao||[]){const acesso=await acessoPeloCartao(banco,u,a.id);if(acesso)prazosVisiveis.push(item(a.titulo,(a.prazo||"Sem prazo")+(acesso.recebido_no_chat||acesso.lista_restrita?"":" · "+a.quadro_nome),url("cartao_detalhe",a.id)));}
    const blocos=[
      ...(aprovacoes.length?[{titulo:"Aprovações pendentes",total:aprovacoes.length,href:"/trabalho/?aba=aprovacoes",itens:aprovacoes.slice(0,5).map(corpItem),vazio:"Nenhuma aprovação pendente."}]:[]),
      ...(prioridades.length?[{titulo:"Prioridades imediatas",total:prioridades.length,href:null,itens:prioridades.slice(0,8),vazio:"Sem pendências urgentes."}]:[]),
      ...(agenda&&pendentes.length?[{titulo:"Convites aguardando resposta",total:null,href:"/agenda/convites/",itens:pendentes.slice(0,5).map(c=>item(c.titulo,c.data+" · "+(c.hora||"Dia inteiro")+" · "+c.tipo_rotulo,"/agenda/convites/")),vazio:"Nenhum convite pendente."}]:[]),
      ...(agenda?[{titulo:"Hoje na minha agenda",total:compromissos.length,href:url("agenda")+"?modo=pessoal",itens:compromissos.slice(0,8).map(diaItem),vazio:"Nenhum compromisso pessoal ou convite hoje."},{titulo:"Próximos compromissos",total:null,href:url("agenda")+"?modo=pessoal&ver=lista",itens:proximos.map(a=>item(a.titulo,a.data+" · "+(a.hora||"Sem horário"),linkAgenda(a))),vazio:"Sem compromissos pessoais próximos."}]:[]),
      ...(quadros?[{titulo:"Prazos dos meus quadros",total:quadros.atrasadas+quadros.vencem_logo,href:url("demandas"),itens:prazosVisiveis,vazio:"Nenhum prazo urgente nos quadros acessíveis."}]:[]),
      ...(perfilValido(req)?[{titulo:"Demandas internas atribuídas a mim",total:minhas.length,href:url("corporativo")+"?aba=recebidas",itens:[...urgentes,...minhas.filter(d=>!urgentes.includes(d))].slice(0,8).map(corpItem),vazio:"Nenhuma demanda interna atribuída a você."}]:[]),
      ...(req.veAba("chamados")?[{titulo:"Meus chamados e confirmações",total:tickets.length,href:url("chamados")+"?aba=meus",itens:tickets.slice(0,8).map(chamadoItem),vazio:"Nenhum chamado aguardando acompanhamento."}]:[])
    ];
    const hora=Number(new Intl.DateTimeFormat("pt-BR",{timeZone:config.fuso,hour:"numeric",hourCycle:"h23"}).format(new Date()));
    const saudacao=hora<12?"Bom dia":hora<18?"Boa tarde":"Boa noite";
    const setor=req.corp?.setor?nomeSetor(req.corp.setor):pleno(req.corp)?"Visão corporativa":"";
    res.set("Cache-Control","private, no-store");
    return res.renderizar("paginas/zen-meu-dia.html",{aba:"zen_meu_dia",titulo:"Meu dia",subtitulo:"Sua central de produtividade",hoje,blocos,resumo,mensagens,avisos,aniversarios,comunicados,saudacao,setor,perfil_valido:perfilValido(req)});
  });
  app.get(ROTAS.zen_busca,exigirLogin,async(req,res)=>{
    const q=typeof req.query.q==="string"?req.query.q.trim().slice(0,100):"";
    const grupos=[],hoje=hojeDaEmpresa(config),u=req.usuario;
    const add=(nome,rows)=>{if(rows.length)grupos.push({nome,total:rows.length,itens:rows.slice(0,20)});};
    if(q.length>=2){
      if(perfilValido(req))add("Demandas internas",(await demandasCorp(banco,req)).filter(d=>corresponde(q,d.titulo,d.categoria,d.id,ESTADOS_CORP[d.estado])).map(corpItem));
      if(req.veAba("chamados"))add("Chamados",(await chamadosVisiveis(banco,req)).filter(c=>corresponde(q,c.titulo,protocolo(c),ESTADOS_TI[c.status])).map(chamadoItem));
      if(req.veAba("agenda")){
        const a=await listaDaAgenda(banco,hoje,alcanceDaAgenda(u));
        add("Agenda e reuniões · próximos 90 dias",a.dias.flatMap(d=>d.itens).filter(x=>!x.demanda&&(!x.reuniao||x.reuniao_href)&&corresponde(q,x.titulo,x.tipo_rotulo)).map(x=>item(x.titulo,x.data+" · "+(x.hora||"Sem horário"),linkAgenda(x))));
      }
      if(req.veAba("demandas")||req.veAba("projetos")){
        // O mesmo alcance utilizado ao compartilhar cartões. O termo inicial reduz a consulta.
        const termo=q.split(/\s+/)[0].replace(/[%_]/g,"");
        if(termo.length>=2){
          const compartilhados=await compartilhaveis(banco,u,{busca:termo,limite:50});
          if(req.veAba("demandas")){
            const cartoes=[];
            for(const c of compartilhados.cartoes){if(!corresponde(q,c.titulo))continue;const acesso=await acessoPeloCartao(banco,u,c.id);if(acesso)cartoes.push(item(c.titulo,acesso.recebido_no_chat||acesso.lista_restrita?"Demanda compartilhada":c.quadro,url("cartao_detalhe",c.id)));}
            add("Cartões e demandas",cartoes);
          }
          if(req.veAba("projetos"))add("Trabalhos em projetos",compartilhados.trabalhos.filter(x=>corresponde(q,x.titulo)).map(x=>item(x.titulo,x.etapa,url("trabalho_detalhe",x.id))));
        }
      }
      if(req.veAba("arquivos")||req.veAba("projetos")){
        const alcance=await alcanceDaEquipe(banco,u);
        if(req.veAba("projetos"))add("Projetos",(await projetos(banco,alcance)).filter(x=>corresponde(q,x.nome)).map(x=>item(x.nome,x.equipe,url("projeto",x.id))));
        if(req.veAba("arquivos")){
          const a=await arquivos(banco,{alcance});
          add("Arquivos",a.grupos.flatMap(g=>g.arquivos).filter(x=>corresponde(q,x.nome,x.tipo_rotulo,x.projeto,x.arquivo_nome)).map(x=>item(x.nome,x.tipo_rotulo+" · "+(x.projeto||"Sem projeto"),x.arquivo?url("baixar_arquivo",x.id):url("arquivos")+"?tipo="+encodeURIComponent(x.tipo))));
        }
      }
      if(req.veAba("chat"))add("Pessoas",(await contasParaConversar(banco,u)).filter(x=>corresponde(q,x.nome)).map(x=>item(x.nome,"Perfil e conversa",url("perfil_no_chat",x.id))));
    }
    return res.renderizar("paginas/zen-busca.html",{aba:"zen_busca",titulo:"Busca na Central",subtitulo:"Encontre registros aos quais sua conta tem acesso.",q,grupos});
  });
}
