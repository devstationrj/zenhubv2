import { ROTAS, url } from "../rotas.js";
import { artigosConhecimentoVisiveis } from "./conhecimento.js";
import { onboardingPessoal } from "../../dominio/onboarding.js";
import { exigirLogin } from "../seguranca.js";
import { hojeDaEmpresa } from "./comum.js";
import { alcanceDaAgenda, listaDaAgenda, arquivos, projetos } from "../../dominio/consultas.js";
import { alcanceDaEquipe } from "../../dominio/alcance-equipe.js";
import { preferenciasDaVisao, organizarVisao, ordenarCardsDoInicio, salvarOrdemInicio } from "../../dominio/visao-pessoal.js";
import { esteiraNaVisao, alcanceNaEsteira } from "../../dominio/esteira.js";
import { demandasNaVisao, acessoPeloCartao } from "../../dominio/quadros.js";
import { compartilhaveis, contasParaConversar, mensagensNaoLidas } from "../../dominio/chat.js";
import { naoLidas, tiposVisiveis } from "../../dominio/notificacoes.js";
import { papeisTI, filtroVisivel, finalizado, ESTADOS as ESTADOS_TI } from "../../dominio/chamados.js";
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
// A chave de cada card do Início, para guardar a ordem que a conta arrumou: o título sem acento.
const chaveDoCard = titulo => normal(titulo).replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,40);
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
  const roles=await papeisTI(banco,req.usuario);
  const f=filtroVisivel(req.usuario,roles);
  return banco.consultar("SELECT c.id,c.titulo,c.tipo,c.status,c.solicitante_id,c.responsavel_id,c.setor FROM core_ti_chamado c WHERE ("+f.sql+") ORDER BY c.atualizado_em DESC,c.id DESC",f.args);
}
const protocolo = c => "TI-"+String(c.id).padStart(5,"0");
const chamadoItem = c => item(c.titulo,protocolo(c)+" · "+(ESTADOS_TI[c.status]||c.status),url("chamado_detalhe",c.id));
const corpItem = d => item(d.titulo,(ESTADOS_CORP[d.estado]||d.estado)+" · "+(d.prazo||"Sem prazo"),url("corp_detalhe",d.id));
export function registrarZenUx(app,{banco,config}){
  app.get(ROTAS.zen_meu_dia,exigirLogin,async(req,res)=>{
    const hoje=hojeDaEmpresa(config),u=req.usuario;
    const tipos=tiposVisiveis(req);
    const [agenda,quadros,corp,chamados,mensagens,avisos,convites,comunicados,projetosVisiveis,esteira,preferencias]=await Promise.all([
      req.veAba("agenda")?listaDaAgenda(banco,hoje,{...alcanceDaAgenda(u),modo:"pessoal"}):null,
      req.veAba("demandas")?demandasNaVisao(banco,u,hoje,config.fuso):null,
      demandasCorp(banco,req),chamadosVisiveis(banco,req),
      req.veAba("chat")?(req.resumoSino?.chat??mensagensNaoLidas(banco,u)):null,
      req.resumoSino?.agenda??(tipos.length?naoLidas(banco,u.id,{tipos}):0),
      req.veAba("agenda")?convitesDaAgenda(banco,u,config.fuso):[],
      req.veAba("mural")?comunicadosDaEmpresa(banco,u,{limite:4}):[],
      req.veAba("projetos")?alcanceDaEquipe(banco,u).then(a=>projetos(banco,a)):[],
      req.veAba("esteira")?alcanceNaEsteira(banco,u).then(a=>esteiraNaVisao(banco,hoje,a)):null,
      preferenciasDaVisao(banco,u.id)
    ]);
    const aprovacoes=perfilValido(req)&&["gestor","diretoria"].includes(req.corp.papel)?(await banco.consultar("SELECT d.id,a.etapa AS aprovacao_etapa,a.origem_decisor_id FROM core_corp_demanda d JOIN core_corp_aprovacao a ON a.demanda_id=d.id WHERE a.estado=\'pendente\' AND d.estado NOT IN (\'concluida\',\'cancelada\')")).flatMap(r=>{const d=corp.find(d=>Number(d.id)===Number(r.id));return d?[{...d,...r}]:[];}).filter(d=>podeAprovar(req.corp,u.id,d)):[];
    const minhas=corp.filter(d=>ativo(d)&&Number(d.responsavel_id)===Number(u.id));
    const tickets=chamados.filter(c=>c.tipo!=="problema"&&Number(c.solicitante_id)===Number(u.id)&&(!finalizado(c)||c.status==="resolvido"));
    const dias=agenda?.dias||[],hojeItens=dias.find(d=>d.data===hoje)?.itens||[];
    const compromissos=hojeItens.filter(a=>!a.demanda&&!a.aniversario);
    const aniversarios=hojeItens.filter(a=>a.aniversario);
    const proximos=dias.filter(d=>d.data>hoje).flatMap(d=>d.itens.filter(a=>!a.demanda&&!a.aniversario)).slice(0,5);
    const pendentes=convites.filter(c=>c.estado==="pendente");
    const urgentes=minhas.filter(d=>d.prazo&&d.prazo<=somarDias(hoje,3)).sort((a,b)=>a.prazo.localeCompare(b.prazo));
    const prioridades=[...urgentes.map(corpItem),...tickets.filter(c=>c.status==="resolvido").map(chamadoItem)];
    const ativosProjeto=projetosVisiveis.filter(p=>p.status==="andamento");
    const resumo=[
      ...(["gestor","diretoria"].includes(req.corp?.papel)?[{rotulo:"Aprovações a decidir",valor:aprovacoes.length,detalhe:"Solicitações autorizadas para sua decisão",href:"/trabalho/?aba=aprovacoes"}]:[]),
      ...(quadros?[{rotulo:"Tarefas em quadros acessíveis",valor:quadros.abertas,detalhe:quadros.atrasadas+" em atraso",href:url("demandas")}]:[]),
      ...(perfilValido(req)?[{rotulo:"Demandas atribuídas a mim",valor:minhas.length,detalhe:urgentes.length+" com prazo próximo ou vencido",href:url("corporativo")+"?aba=recebidas"}]:[]),
      ...(agenda?[{rotulo:"Compromissos de hoje",valor:compromissos.length,detalhe:"Próprios e confirmados",href:url("agenda")+"?modo=pessoal"},{rotulo:"Convites pendentes",valor:pendentes.length>=100?pendentes.length+" (lista)":pendentes.length,detalhe:"Aguardam sua decisão",href:"/agenda/convites/"}]:[]),
      ...(req.veAba("chamados")?[{rotulo:"Meus chamados",valor:tickets.length,detalhe:tickets.filter(c=>c.status==="resolvido").length+" aguardando confirmação",href:url("chamados")+"?aba=meus"}]:[])
    ];
    const prazosVisiveis=[];
    for(const a of quadros?.atencao||[]){const acesso=await acessoPeloCartao(banco,u,a.id);if(acesso)prazosVisiveis.push(item(a.titulo,(a.prazo||"Sem prazo")+(acesso.recebido_no_chat||acesso.lista_restrita?"":" · "+a.quadro_nome),url("cartao_detalhe",a.id)));}
    const recentes=[];
    for(const a of (quadros?.recentes||[]).slice(0,8)){const acesso=await acessoPeloCartao(banco,u,a.id);if(acesso)recentes.push(item(a.titulo,acesso.recebido_no_chat||acesso.lista_restrita?"Demanda compartilhada":[a.quadro_nome,a.lista_nome].filter(Boolean).join(" · "),url("cartao_detalhe",a.id)));}
    const blocos=[
      ...(aprovacoes.length?[{titulo:"Aprovações pendentes",total:aprovacoes.length,href:"/trabalho/?aba=aprovacoes",itens:aprovacoes.slice(0,5).map(corpItem),vazio:"Nenhuma aprovação pendente."}]:[]),
      ...(prioridades.length?[{titulo:"Prioridades imediatas",total:prioridades.length,href:null,itens:prioridades.slice(0,8),vazio:"Sem pendências urgentes."}]:[]),
      ...(agenda&&pendentes.length?[{titulo:"Convites aguardando resposta",total:null,href:"/agenda/convites/",itens:pendentes.slice(0,5).map(c=>item(c.titulo,c.data+" · "+(c.hora||"Dia inteiro")+" · "+c.tipo_rotulo,"/agenda/convites/")),vazio:"Nenhum convite pendente."}]:[]),
      ...(agenda?[{titulo:"Hoje na minha agenda",total:compromissos.length,href:url("agenda")+"?modo=pessoal",itens:compromissos.slice(0,8).map(diaItem),vazio:"Nenhum compromisso pessoal ou convite hoje."},{titulo:"Próximos compromissos",total:null,href:url("agenda")+"?modo=pessoal&ver=lista",itens:proximos.map(a=>item(a.titulo,a.data+" · "+(a.hora||"Sem horário"),linkAgenda(a))),vazio:"Sem compromissos pessoais próximos."}]:[]),
      ...(quadros?[{titulo:"Prazos dos meus quadros",total:quadros.atrasadas+quadros.vencem_logo,href:url("demandas"),itens:prazosVisiveis,vazio:"Nenhum prazo urgente nos quadros acessíveis."}]:[]),
      ...(perfilValido(req)?[{titulo:"Demandas internas atribuídas a mim",total:minhas.length,href:url("corporativo")+"?aba=recebidas",itens:[...urgentes,...minhas.filter(d=>!urgentes.includes(d))].slice(0,8).map(corpItem),vazio:"Nenhuma demanda interna atribuída a você."}]:[]),
      ...(req.veAba("chamados")?[{titulo:"Meus chamados e confirmações",total:tickets.length,href:url("chamados")+"?aba=meus",itens:tickets.slice(0,8).map(chamadoItem),vazio:"Nenhum chamado aguardando acompanhamento."}]:[]),
      ...(quadros?[{titulo:"Atividade recente dos quadros",total:null,href:url("demandas"),itens:recentes,vazio:"Nenhum cartão recente."}]:[]),
      ...(req.veAba("projetos")?[{titulo:"Projetos em andamento",total:ativosProjeto.length,href:url("projetos"),itens:ativosProjeto.slice(0,5).map(p=>item(p.nome,p.equipe||"Projeto compartilhado",url("projeto",p.id))),vazio:"Nenhum projeto em andamento no seu alcance."}]:[]),
      ...(esteira?[{titulo:"Produção dos projetos",total:esteira.n_meus,href:url("projetos"),itens:esteira.meus.map(p=>item(p.titulo,[p.etapa,p.prazo].filter(Boolean).join(" · "),url("trabalho_detalhe",p.id))),vazio:"Nenhum trabalho em aberto."}]:[])
    ];
    const secoes=[{chave:"demandas",nome:"Tarefas",aba:"demandas",href:url("demandas")},{chave:"agenda",nome:"Agenda",aba:"agenda",href:url("agenda")+"?modo=pessoal"},{chave:"esteira",nome:"Projetos",aba:"projetos",href:url("projetos")},{chave:"mural",nome:"Comunicados",aba:"mural",href:url("mural")},{chave:"vendas",nome:"Vendas",aba:"metricas",href:url("metricas")+"?fonte=rd_crm"},{chave:"anuncios",nome:"Anúncios",aba:"metricas",href:url("metricas")+"?fonte=meta_ads"}].filter(s=>req.veAba(s.aba));
    const pessoal=organizarVisao({secoes,perfil:req.corp?.papel==="diretoria"?"diretoria":u.is_superuser?"administracao":"marketing",preferencias,demandas:quadros||{n_quadros:0,recentes:[],atrasadas:0,vencem_logo:0},visao:{hoje_agenda:compromissos,proximos,projetos_ativos:ativosProjeto.length},trabalho:esteira,avisos:comunicados,ligada:{vendas:false,anuncios:false}});
    const areaBloco=b=>b.titulo.includes("agenda")||b.titulo.includes("compromissos")||b.titulo.includes("Convites")?"agenda":b.titulo.includes("quadros")?"demandas":b.titulo.includes("projetos")||b.titulo.includes("Projetos")?"esteira":null;
    const criticos=blocos.filter(b=>["Aprovações pendentes","Prioridades imediatas"].includes(b.titulo));
    const demais=blocos.filter(b=>!criticos.includes(b)).sort((a,b)=>(pessoal.ordem[areaBloco(a)]??99)-(pessoal.ordem[areaBloco(b)]??99));
    const hora=Number(new Intl.DateTimeFormat("pt-BR",{timeZone:config.fuso,hour:"numeric",hourCycle:"h23"}).format(new Date()));
    const saudacao=hora<12?"Bom dia":hora<18?"Boa tarde":"Boa noite";
    const setor=req.corp?.setor?nomeSetor(req.corp.setor):pleno(req.corp)?"Visão corporativa":"";
    // Todos os cards numa lista só, para a conta arrumar a ordem arrastando (inicio-ordem.js).
    const cartoes=ordenarCardsDoInicio([
      ...[...criticos,...demais].map(b=>({...b,tipo:"bloco",chave:chaveDoCard(b.titulo),urgente:criticos.includes(b)})),
      ...(req.veAba("mural")?[{tipo:"comunicados",chave:"comunicados",titulo:"Comunicados da empresa"}]:[]),
      ...(aniversarios.length?[{tipo:"aniversarios",chave:"aniversarios",titulo:"Aniversariantes de hoje"}]:[]),
      {tipo:"comunicacao",chave:"comunicacao",titulo:"Comunicação"}
    ],preferencias.ordemInicio);
    res.set("Cache-Control","private, no-store");
    return res.renderizar("paginas/zen-meu-dia.html",{aba:"zen_meu_dia",titulo:"Início",subtitulo:"Seu espaço de trabalho",onboarding:await onboardingPessoal(banco,req,{resumo:true}),hoje,cartoes,ordem_personalizada:preferencias.ordemInicio.length>0,resumo,mensagens,avisos,aniversarios,comunicados,saudacao,setor,perfil_valido:perfilValido(req),secoes,preferencia:preferencias.prioridade,atalhos:pessoal.atalhos,primeiro_compromisso:compromissos[0]?diaItem(compromissos[0]):proximos[0]?diaItem(proximos[0]):null});
  });
  // Guarda a ordem dos cards do Início. Vazio volta à ordem automática.
  app.post(ROTAS.ordem_inicio,exigirLogin,async(req,res)=>{
    const ok=await salvarOrdemInicio(banco,req.usuario.id,req.body.ordem);
    if(req.get("X-Requested-With")==="fetch")return res.sendStatus(ok?204:400);
    if(!ok)return res.status(400).type("text/plain").send("Ordem inválida.");
    return res.redirect(303,url("zen_meu_dia"));
  });
  app.get(ROTAS.zen_busca,exigirLogin,async(req,res)=>{
    const q=typeof req.query.q==="string"?req.query.q.trim().slice(0,100):"";
    const grupos=[],hoje=hojeDaEmpresa(config),u=req.usuario;
    const modulos=[
      {id:"demandas",nome:"Demandas",permitido:perfilValido(req)||req.veAba("demandas")},
      {id:"chamados",nome:"Chamados",permitido:req.veAba("chamados")},
      {id:"wiki",nome:"WikiZen",permitido:req.veAba("mural")},
      {id:"agenda",nome:"Agenda e reuniões",permitido:req.veAba("agenda")},
      {id:"projetos",nome:"Projetos",permitido:req.veAba("projetos")},
      {id:"arquivos",nome:"Documentos",permitido:req.veAba("arquivos")},
      {id:"pessoas",nome:"Pessoas",permitido:req.veAba("chat")}
    ].filter(m=>m.permitido).map(({id,nome})=>({id,nome}));
    const pedido=typeof req.query.modulo==="string"?req.query.modulo:"";
    const modulo=pedido&&pedido!=="todos"?pedido:"todos";
    const quer=id=>modulos.some(m=>m.id===id)&&(modulo==="todos"||modulo===id);
    const add=(id,nome,rows)=>{if(rows.length){
      const n=normal(q),score=x=>normal(x.titulo)===n?0:normal(x.titulo).startsWith(n)?1:normal(x.titulo).includes(n)?2:3;
      const unicos=[...new Map(rows.map(x=>[x.href||x.titulo+" "+x.detalhe,x])).values()].sort((a,b)=>score(a)-score(b));
      grupos.push({id,nome,total:unicos.length,itens:unicos.slice(0,20)});
    }};
    if(q.length>=2){
      if(quer("demandas")&&perfilValido(req))add("demandas","Demandas internas",(await demandasCorp(banco,req)).filter(d=>corresponde(q,d.titulo,d.categoria,d.id,ESTADOS_CORP[d.estado])).map(corpItem));
      if(quer("chamados"))add("chamados","Chamados",(await chamadosVisiveis(banco,req)).filter(c=>corresponde(q,c.titulo,protocolo(c),ESTADOS_TI[c.status])).map(chamadoItem));
      if(quer("wiki")){
        const rows=await artigosConhecimentoVisiveis(banco,req.corp,{incluirConteudo:true});
        add("wiki","WikiZen",rows.filter(x=>corresponde(q,x.titulo,x.categoria_nome,x.conteudo)).map(x=>item(x.titulo,x.categoria_nome+" · "+x.setor_nome+" · Versão "+x.versao,"/conhecimento/"+x.id+"/")));
      }
      if(quer("agenda")){
        const a=await listaDaAgenda(banco,hoje,alcanceDaAgenda(u));
        add("agenda","Agenda e reuniões · próximos 90 dias",a.dias.flatMap(d=>d.itens).filter(x=>!x.demanda&&(!x.reuniao||x.reuniao_href)&&corresponde(q,x.titulo,x.tipo_rotulo)).map(x=>item(x.titulo,x.data+" · "+(x.hora||"Sem horário"),linkAgenda(x))));
      }
      const cartoesPermitidos=quer("demandas")&&req.veAba("demandas"),trabalhosPermitidos=quer("projetos");
      if(cartoesPermitidos||trabalhosPermitidos){
        // O mesmo alcance utilizado ao compartilhar cartões; só consulta os tipos solicitados.
        const termo=q.split(/\s+/)[0].replace(/[%_]/g,"");
        if(termo.length>=2){
          const compartilhados=await compartilhaveis(banco,u,{busca:termo,limite:50,tipos:[...(cartoesPermitidos?["cartoes"]:[]),...(trabalhosPermitidos?["trabalhos"]:[])]});
          if(cartoesPermitidos){
            const cartoes=[];
            for(const c of compartilhados.cartoes){if(!corresponde(q,c.titulo))continue;const acesso=await acessoPeloCartao(banco,u,c.id);if(acesso)cartoes.push(item(c.titulo,acesso.recebido_no_chat||acesso.lista_restrita?"Demanda compartilhada":c.quadro,url("cartao_detalhe",c.id)));}
            add("demandas","Cartões e demandas",cartoes);
          }
          if(trabalhosPermitidos)add("projetos","Trabalhos em projetos",compartilhados.trabalhos.filter(x=>corresponde(q,x.titulo)).map(x=>item(x.titulo,x.etapa,url("trabalho_detalhe",x.id))));
        }
      }
      if(quer("arquivos")||quer("projetos")){
        const alcance=await alcanceDaEquipe(banco,u);
        if(quer("projetos"))add("projetos","Projetos",(await projetos(banco,alcance)).filter(x=>corresponde(q,x.nome)).map(x=>item(x.nome,x.equipe,url("projeto",x.id))));
        if(quer("arquivos")){
          const a=await arquivos(banco,{alcance});
          add("arquivos","Arquivos",a.grupos.flatMap(g=>g.arquivos).filter(x=>corresponde(q,x.nome,x.tipo_rotulo,x.projeto,x.arquivo_nome)).map(x=>item(x.nome,x.tipo_rotulo+" · "+(x.projeto||"Sem projeto"),x.arquivo?url("baixar_arquivo",x.id):url("arquivos")+"?tipo="+encodeURIComponent(x.tipo))));
        }
      }
      if(quer("pessoas"))add("pessoas","Pessoas",(await contasParaConversar(banco,u)).filter(x=>corresponde(q,x.nome)).map(x=>item(x.nome,"Perfil e conversa",url("perfil_no_chat",x.id))));
    }
    res.set("Cache-Control","private, no-store");
    if(req.query.formato==="json")return res.json({q,grupos:grupos.map(g=>({...g,itens:g.itens.slice(0,3)}))});
    return res.renderizar("paginas/zen-busca.html",{aba:"zen_busca",titulo:"Busca na Central",subtitulo:"Encontre registros aos quais sua conta tem acesso.",q,grupos,modulos,modulo});
  });
}
