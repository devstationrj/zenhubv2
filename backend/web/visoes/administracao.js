// Administracao — pessoas, contas e niveis.
//
// Existe para o dia a dia de quem entra e sai da equipe nao depender de
// ferramenta de programador: as acoes sao poucas e explicadas.
//
// Toda rota daqui usa exigirAdministracao: quem edita demanda nao mexe em quem
// tem login. Conta de SUPERUSUARIO so e gerenciada por superusuario; o vinculo
// de identidade nao pode ser substituido pelo cadastro.

import { estaAberta as pesquisaAberta } from "../../dominio/pesquisa.js";
import { ABAS_OCULTAVEIS, abasLiberadas, liberarAba, acessosDaEquipe, salvarAbasDaEquipe, soDaAdministracao } from "../../dominio/configuracao.js";
import * as contas from "../../dominio/contas.js";
import { revogarTodosAcessos, mudarEstadoDaConta } from "../../dominio/gestao-sessoes.js";
import { SETORES,pleno,nomeSetor } from "../../dominio/corporativo.js";
import { aplicarRegraDoSetor, SETOR_SUPERUSUARIO } from "../../dominio/superusuario-setor.js";
import { ABAS_DO_PAINEL, fontesDaConta } from "../../dominio/configuracao.js";
import { papeisTI } from "../../dominio/chamados.js";
import { carregarAcessoEfetivo } from "../acesso-efetivo.js";
import { resumoGovernanca,perfilEditorial,vincularSetorOficial } from "../../dominio/governanca.js";
import { podeGerirEstrutura } from "../../dominio/organograma.js";
import * as equipes from "../../dominio/equipes.js";
import { NIVEIS, podeMexerNaConta } from "../../dominio/permissoes.js";
import { listaDePessoas } from "../../dominio/lista-pessoas.js";
import { pessoasEContas } from "../../dominio/consultas.js";
import { contasDaEquipe, todasAsContas } from "../../dominio/notificacoes.js";
import { aceitarPedidoDeAcesso, excluirPessoaEConta, oQueSaiComAPessoa, salvarPessoaComConta } from "../../dominio/pessoas.js";
import * as quadros from "../../dominio/quadros.js";
import { apagarImagem } from "../uploads.js";
import { DEFINICAO_TROCAR_SENHA, definicaoDeEquipe, definicaoDePessoa } from "../definicoes.js";
import { Formulario } from "../formulario.js";
import { registrarAuditoriaPersistente, consultarAuditoria } from "../auditoria.js";
import { preverRetencao } from "../../dominio/retencao.js";
import { caminhoSeguro, ROTAS, url } from "../rotas.js";
import { ehChamadaDeFundo, exigirAdministracao, exigirOrganograma } from "../seguranca.js";
import { agoraParaBanco } from "../../dominio/tempo.js";
import { podeAdministrar } from "../../dominio/permissoes.js";
import { destinoSeguro, idDe, naoEncontrado } from "./comum.js";
import { registrarFotoDePessoa } from "./foto-pessoa.js";
import { coresPersonalizadas } from "../../dominio/paleta.js";

const MENSAGEM_DE_SUPERUSUARIO = "Só um superusuário mexe na conta de outro superusuário.";

export function registrarAdministracao(app, ctx) {
  const { banco, hub, config } = ctx;
  registrarFotoDePessoa(app, ctx);
  const gravarQuadros = quadros.criarGravacoesDosQuadros({ banco, hub });
  const anotar = (req, evento, alvoId = null) => registrarAuditoriaPersistente(banco,ctx.registrar, "administracao", evento, req.usuario.id, alvoId);

  async function pessoaDaRota(req) {
    const id = idDe(req.params.pk);
    return id ? banco.um("SELECT * FROM core_responsavel WHERE id = ?", [id]) : null;
  }

  async function derrubarAcesso(contaId, { exceto = null } = {}) {
    await revogarTodosAcessos(banco, contaId, exceto);
    hub.fecharDaConta(contaId, { exceto });
  }

  // Atribuição explicitamente administrativa, sem inferir setores do nome da equipe
  // e sem conceder papéis plenos. Não altera pertencimento nem permissões legadas.
  // A exceção é o setor de T.I.: quem entra nele vira superusuário e vê todos os setores.
  app.get("/administracao/perfis-setoriais/",exigirAdministracao,async(req,res)=>{
    if(!req.usuario.is_superuser)return res.sendStatus(403);
    const usuarios=await banco.consultar("SELECT u.id,u.username,COALESCE(r.nome,u.username) nome,c.setor,c.papel FROM auth_user u LEFT JOIN core_responsavel r ON r.usuario_id=u.id LEFT JOIN core_corp_perfil c ON c.usuario_id=u.id WHERE u.is_active=1 AND (u.is_superuser=0 OR EXISTS (SELECT 1 FROM core_superusuario_setor m WHERE m.usuario_id=u.id)) AND (c.papel IS NULL OR c.papel IN ('colaborador','gestor')) ORDER BY u.username");
    const candidatos=await banco.consultar("SELECT u.id,u.username,t.setor,t.ativo,c.papel FROM auth_user u LEFT JOIN core_insights_tv t ON t.usuario_id=u.id LEFT JOIN core_corp_perfil c ON c.usuario_id=u.id WHERE u.is_active=1 AND u.is_superuser=0 ORDER BY u.username");
    const televisores=[];
    for(const u of candidatos){
      if(u.ativo!=null||(!u.papel||u.papel==="colaborador")&&!podeAdministrar(await contas.carregarUsuario(banco,u.id))&&!(await banco.um("SELECT usuario_id FROM core_ti_acesso WHERE usuario_id=? LIMIT 1",[u.id])))televisores.push(u);
    }
    const oficiais=await banco.consultar("SELECT setor,equipe_id FROM core_org_setor_oficial");
    const equipesOficiais=await equipes.listarEquipes(banco);
    const setoresOficiais=SETORES.map(s=>({...s,vinculo:oficiais.find(v=>v.setor===s.id)}));
    res.set("Cache-Control","private, no-store");
    return res.renderizar("paginas/perfis-setoriais.html",{aba:"administracao",titulo:"Perfis setoriais",usuarios,setores:SETORES,televisores,setoresOficiais,equipesOficiais});
  });
  app.post("/administracao/perfis-setoriais/oficial/",exigirAdministracao,async(req,res)=>{
    if(!req.usuario.is_superuser)return res.sendStatus(403);
    const {setor,acao}=req.body;
    if(typeof setor!=="string"||!["vincular","suspender"].includes(acao)||req.body.confirmar!=="1")return res.sendStatus(400);
    const id=acao==="vincular"?idDe(req.body.equipe_id):null;
    if(acao==="vincular"&&!id)return res.sendStatus(400);
    try{await vincularSetorOficial(banco,setor,id);}
    catch(erro){if(!erro.status)throw erro;return res.status(erro.status).type("text/plain").send(erro.message);}
    await anotar(req,acao==="vincular"?"setor_oficial_vinculado":"setor_oficial_suspenso",id);
    hub.publicarVarios(["equipe","administracao"]);
    return res.redirect(303,"/administracao/perfis-setoriais/");
  });
  app.post("/administracao/perfis-setoriais/",exigirAdministracao,async(req,res)=>{
    if(!req.usuario.is_superuser)return res.sendStatus(403);
    const id=idDe(req.body.usuario_id),setor=String(req.body.setor||""),papel=String(req.body.papel||"");
    if(!id||Number(id)===Number(req.usuario.id)||!SETORES.some(s=>s.id===setor)||!["colaborador","gestor"].includes(papel))return res.sendStatus(400);
    const ok=await banco.transacao(async tx=>{
      // Conta de socorro (superusuária sem ser pelo setor) não passa por aqui; a que é superusuária por estar em T.I., sim: é o caminho para tirá-la do setor.
      const alvo=await tx.um("SELECT u.id,c.papel FROM auth_user u LEFT JOIN core_corp_perfil c ON c.usuario_id=u.id WHERE u.id=? AND u.is_active=1 AND (u.is_superuser=0 OR EXISTS (SELECT 1 FROM core_superusuario_setor m WHERE m.usuario_id=u.id))",[id]);
      if(!alvo||(alvo.papel&&!["colaborador","gestor"].includes(alvo.papel)))return false;
      const r=await tx.executar("INSERT INTO core_corp_perfil(usuario_id,setor,papel) VALUES (?,?,?) ON CONFLICT(usuario_id) DO UPDATE SET setor=excluded.setor,papel=excluded.papel WHERE core_corp_perfil.papel IN ('colaborador','gestor')",[id,setor,papel]);
      if(!r.alterados)return false;
      // T.I. é superusuário: entrar no setor concede o nível, sair retira (superusuario-setor.js).
      return {regra:await aplicarRegraDoSetor(tx,id)};
    });
    if(!ok)return res.sendStatus(403);
    await anotar(req,"perfil_setorial_alterado",id);
    if(ok.regra)await anotar(req,ok.regra==="promovida"?"superusuario_por_setor_concedido":"superusuario_por_setor_retirado",id);
    await derrubarAcesso(id);hub.publicarVarios(["equipe","administracao","agenda"]);
    return res.redirect(303,"/administracao/perfis-setoriais/");
  });

  app.post("/administracao/perfis-setoriais/tv/",exigirAdministracao,async(req,res)=>{
    if(!req.usuario.is_superuser)return res.sendStatus(403);
    const id=idDe(req.body.usuario_id),setor=String(req.body.setor||""),acao=String(req.body.acao||"");
    if(!id||id===Number(req.usuario.id)||!["ativar","revogar"].includes(acao)||acao==="ativar"&&!SETORES.some(s=>s.id===setor))return res.sendStatus(400);
    const ok=await banco.transacao(async tx=>{
      const alvo=await contas.carregarUsuario(tx,id);
      if(acao==="revogar")return Boolean((await tx.executar("UPDATE core_insights_tv SET ativo=0,atualizado_em=? WHERE usuario_id=?",[new Date().toISOString(),id])).alterados);
      if(!alvo||!alvo.is_active||alvo.is_superuser||podeAdministrar(alvo))return false;
      const perfil=await tx.um("SELECT papel FROM core_corp_perfil WHERE usuario_id=?",[id]);
      if(perfil&&perfil.papel!=="colaborador"||await tx.um("SELECT usuario_id FROM core_ti_acesso WHERE usuario_id=? LIMIT 1",[id]))return false;
      await tx.executar("INSERT INTO core_insights_tv(usuario_id,setor,ativo,atualizado_em) VALUES (?,?,1,?) ON CONFLICT(usuario_id) DO UPDATE SET setor=excluded.setor,ativo=1,atualizado_em=excluded.atualizado_em",[id,setor,new Date().toISOString()]);
      return true;
    });
    if(!ok)return res.sendStatus(403);
    await derrubarAcesso(id);
    await anotar(req,"perfil_tv_"+acao,id);
    return res.redirect(303,"/administracao/perfis-setoriais/");
  });

  // Inspeção de acesso, não impersonação: nenhuma sessão ou permissão é alterada.
  app.get(ROTAS.acesso_efetivo,exigirAdministracao,async(req,res)=>{
    if(!req.usuario.is_superuser||req.usuario.senha_provisoria)return res.sendStatus(403);
    res.set("Cache-Control","private, no-store");
    const q=req.query.conta;
    if(q!==undefined&&(typeof q!=="string"||!/^\d{1,10}$/.test(q)||Number(q)<=0))return res.sendStatus(400);
    const usuarios=await banco.consultar("SELECT id,username,is_active FROM auth_user ORDER BY username,id LIMIT 201");
    const alvo=q===undefined?null:await contas.carregarUsuario(banco,Number(q));
    if(q!==undefined&&!alvo)return res.sendStatus(404);
    let consulta=null;
    if(alvo){
      const acesso=await carregarAcessoEfetivo(banco,alvo);
      const modulos=ABAS_DO_PAINEL.map(a=>({...a,...acesso.decidir(a.aba)}));
      consulta={id:alvo.id,username:alvo.username,grupos:alvo.grupos,superusuario:alvo.is_superuser,
        governanca:resumoGovernanca(alvo,await perfilEditorial(banco,acesso.corp,alvo.id),{bloqueado:Boolean(acesso.bloqueado),moduloWiki:acesso.ve("mural")}),
        bloqueio:acesso.bloqueado,perfil:acesso.corp?.papel??null,setor:acesso.corp?.setor?nomeSetor(acesso.corp.setor):null,
        corporativo:!acesso.bloqueado&&Boolean(acesso.corp&&(acesso.corp.setor||pleno(acesso.corp))),
        pleno:!acesso.bloqueado&&pleno(acesso.corp),organograma:acesso.organograma,
        fontes:acesso.ve("metricas")?[...await fontesDaConta(banco,alvo)].sort():[],
        filas:acesso.ve("chamados")?await papeisTI(banco,alvo):[],modulos};
    }
    return res.renderizar("paginas/acesso-efetivo.html",{aba:"administracao",titulo:"Acesso efetivo",usuarios:usuarios.slice(0,200),mais:usuarios.length>200,consulta});
  });
  app.get(ROTAS.retencao_dados,exigirAdministracao,async(req,res)=>{
    if(!req.usuario.is_superuser||req.usuario.senha_provisoria)return res.sendStatus(403);
    const dias=req.query.dias??"365";
    if(typeof dias!=="string"||!["90","180","365","730"].includes(dias))return res.sendStatus(400);
    res.set("Cache-Control","private, no-store");
    const dados=await preverRetencao(banco,Number(dias));
    return res.renderizar("paginas/retencao-dados.html",{aba:"administracao",titulo:"Retenção de dados",...dados});
  });
  app.get(ROTAS.auditoria_corporativa,exigirAdministracao,async(req,res)=>{
    if(!req.usuario.is_superuser)return res.sendStatus(403);
    const {categoria="",antes}=req.query;
    if(typeof categoria!=="string"||antes!==undefined&&typeof antes!=="string")return res.sendStatus(400);
    const dados=await consultarAuditoria(banco,categoria,antes);
    if(!dados)return res.sendStatus(400);
    res.set("Cache-Control","private, no-store");
    await registrarAuditoriaPersistente(banco,ctx.registrar,"auditoria","consulta",req.usuario.id);
    return res.renderizar("paginas/auditoria-corporativa.html",{aba:"administracao",titulo:"Auditoria corporativa",categoria,...dados});
  });
  app.get(ROTAS.administracao, exigirAdministracao, async (req, res) => {
    const secoes_admin=[{id:"pessoas",nome:"Pessoas e acessos"},{id:"pedidos",nome:"Solicitações"},{id:"equipes",nome:"Equipes e organograma"},{id:"permissoes",nome:"Permissões"},{id:"configuracoes",nome:"Configurações"}];
    const secao_admin=secoes_admin.some(s=>s.id===req.query.secao)?req.query.secao:"pessoas";
    const { pessoas, soltas } = await pessoasEContas(banco);
    const pedidos = await contas.listarPedidos(banco);
    const lista = await equipes.listarEquipes(banco);
    const raiz = await equipes.raizDoOrganograma(banco);
    // Quem esta em alguma equipe; quem nao esta aparece como "sem equipe" no organograma.
    const alocadas = new Set(lista.flatMap((e) => [e.lider?.id, ...e.membros.map((m) => m.id)]).filter(Boolean));
    const semEquipe = (await equipes.pessoasElegiveis(banco)).filter((p) => !alocadas.has(p.id));
    const liberadas = await abasLiberadas(banco);
    const { linhas, usuarios } = listaDePessoas(pessoas, lista, req.usuario, req.query);
    const endereco = (pagina) => {
      const consulta = new URLSearchParams({secao:"pessoas"});
      if (usuarios.busca) consulta.set("q", usuarios.busca);
      consulta.set("situacao", usuarios.situacao);
      consulta.set("por_pagina", String(usuarios.por_pagina));
      consulta.set("pagina", String(pagina));
      return `${url("administracao")}?${consulta}#pessoas-acessos`;
    };
    usuarios.volta = endereco(usuarios.pagina);
    usuarios.paginacao = usuarios.paginacao.map((p) => ({ ...p, perto: p.numero !== null && Math.abs(p.numero - usuarios.pagina) <= 1, url: p.numero ? endereco(p.numero) : "" }));
    usuarios.primeira_url = usuarios.pagina > 1 ? endereco(1) : "";
    usuarios.anterior_url = usuarios.pagina > 1 ? endereco(usuarios.pagina - 1) : "";
    usuarios.proxima_url = usuarios.pagina < usuarios.paginas ? endereco(usuarios.pagina + 1) : "";
    usuarios.ultima_url = usuarios.pagina < usuarios.paginas ? endereco(usuarios.paginas) : "";
    return res.renderizar("paginas/administracao.html", {
      aba: "administracao",
      titulo: "Administração",
      foto_atualizada: req.query.foto === "salva",
      subtitulo: "Gerencie pessoas, equipes e configurações em seções independentes.",
      secoes_admin,secao_admin,
      linhas,
      usuarios,
      soltas,
      pedidos,
      niveis: NIVEIS,
      equipes: equipes.niveisDaArvore(equipes.arvoreDeEquipes(lista)),
      equipes_lista: lista,
      raiz,
      sem_equipe: semEquipe,
      cores: await coresPersonalizadas(banco),
      pesquisa_aberta: await pesquisaAberta(banco),
      // So o superusuario libera abas: e a conta de desenvolvimento.
      abas: req.usuario.is_superuser ? ABAS_OCULTAVEIS.map(([aba, rotulo]) => ({ aba, rotulo, liberada: liberadas[aba], so_administracao: soDaAdministracao(aba, liberadas) })) : [],
    });
  });

  // --------------------------------------------------------------- equipes
  //
  // Equipe = setor ou grupo de trabalho, com lider e membros (dominio/equipes.js).
  // Quem administra cria, edita e apaga; o organograma da tela mostra o resultado.

  async function equipeDaRota(req) {
    const id = idDe(req.params.pk);
    return id ? equipes.equipePorId(banco, id) : null;
  }

  const estrutura = req => req.path.startsWith("/equipe/estrutura/");
  const voltaEquipe = req => estrutura(req) ? url("equipe")+"?ver=empresa" : url("administracao")+"?secao=equipes";
  const formularioDeEquipe = async (req, res, equipe) => {
    const enviado = req.method === "POST";
    const atuais = equipe ? [equipe.lider?.id, ...equipe.membros.map((m) => m.id)].filter(Boolean) : [];
    const pessoas = await equipes.pessoasElegiveis(banco, { incluir: atuais });
    // A equipe de cima: qualquer outra, menos a propria e as que ja estao abaixo dela.
    const todas = await equipes.listarEquipes(banco);
    const abaixo = new Set();
    if (equipe) { const pilha = [equipe.id]; while (pilha.length) { const id = pilha.pop(); abaixo.add(id); for (const e of todas) if (e.pai_id === id && !abaixo.has(e.id)) pilha.push(e.id); } }
    const pais = todas.filter((e) => !abaixo.has(e.id)).map((e) => [String(e.id), e.nome]);
    const definicao=definicaoDeEquipe(pessoas,pais);
    // Permissão de publicação no Mural continua administrativa.
    if(!podeAdministrar(req.usuario))definicao.campos=definicao.campos.filter(c=>c.nome!=="edita_mural");
    const form = new Formulario(banco, definicao, {
      dados: enviado ? req.body : null,
      usuario: req.usuario,
      instancia: equipe ? { id: equipe.id, nome: equipe.nome, cor: equipe.cor, descricao: equipe.descricao, lider_id: equipe.lider?.id ?? null, sem_lider: Boolean(equipe.sem_lider), edita_mural: Boolean(equipe.edita_mural), pai: equipe.pai_id ? String(equipe.pai_id) : "", membros: atuais } : null,
    });
    await form.carregar(); // as cores da paleta no campo cor

    if (enviado && (await form.validar())) {
      const contasAntes = equipe ? await contasDaEquipe(banco, equipe.id) : [];
      if(!podeAdministrar(req.usuario))form.valores.edita_mural=Boolean(equipe?.edita_mural);
      let r;
      try{r=await equipes.salvarEquipe(banco, form.valores, equipe,{autorizarOficial:podeGerirEstrutura(req.usuario,req.corp)});}
      catch(erro){if(!erro.status)throw erro;return res.status(erro.status).type("text/plain").send(erro.message);}
      hub.recarregarContas([...new Set([...contasAntes, ...await contasDaEquipe(banco, r.id)])], { exceto: req.usuario.id });
      await anotar(req, equipe ? "equipe_alterada" : "equipe_criada", r.id);
      hub.publicarVarios(["equipe", "administracao"]);
      return res.redirect(voltaEquipe(req));
    }
    return res.renderizar("paginas/formulario.html", {
      aba: estrutura(req) ? "equipe" : "administracao",
      titulo: equipe ? "Editar equipe" : "Nova equipe",
      subtitulo: equipe ? equipe.nome : "um setor ou grupo de trabalho, com líder e membros",
      form,
      campos: form.campos(),
      objeto: equipe,
      url_excluir: equipe ? url(estrutura(req)?"org_excluir":"excluir_equipe", equipe.id) : null,
      voltar_para: voltaEquipe(req),
    });
  };

  // Alternativas ao arraste: formulários nativos para teclado, mouse e toque.
  app.get(ROTAS.org_mover_equipe, exigirOrganograma, async(req,res)=>{
    const equipe=await equipeDaRota(req);
    if(!equipe)return naoEncontrado(res,"Esta equipe não existe.");
    const todas=await equipes.listarEquipes(banco);
    const abaixo=new Set([equipe.id]), pilha=[equipe.id];
    while(pilha.length){
      const id=pilha.pop();
      for(const e of todas)if(e.pai_id===id&&!abaixo.has(e.id)){abaixo.add(e.id);pilha.push(e.id);}
    }
    return res.renderizar("paginas/organograma-mover.html",{aba:"equipe",titulo:"Mover equipe",subtitulo:equipe.nome,equipe,destinos:todas.filter(e=>!abaixo.has(e.id)),pai:todas.find(e=>e.id===equipe.pai_id),tipo:"equipe"});
  });
  app.get(ROTAS.org_mover_pessoa, exigirOrganograma, async(req,res)=>{
    const id=idDe(req.params.pk),de=req.query.de?idDe(req.query.de):null;
    if(!id||req.query.de&&!de)return naoEncontrado(res);
    const pessoa=await banco.um("SELECT id,nome,ativo FROM core_responsavel WHERE id=?",[id]);
    if(!pessoa)return naoEncontrado(res);
    const vinculos=await equipes.equipesDaPessoa(banco,id);
    const origem=de?vinculos.find(e=>e.id===de):null;
    if(de&&!origem)return res.status(409).type("text/plain").send("A pessoa não está mais nesta equipe. Volte ao organograma.");
    if(!de&&vinculos.length)return res.status(409).type("text/plain").send("Escolha a pessoa dentro de uma equipe de origem.");
    const destinos=(await equipes.listarEquipes(banco)).filter(e=>e.id!==de);
    return res.renderizar("paginas/organograma-mover.html",{aba:"equipe",titulo:"Mover pessoa",subtitulo:pessoa.nome,pessoa,origem,vinculos,destinos:pessoa.ativo?destinos:[],tipo:"pessoa"});
  });

  // Arrastar uma pessoa no organograma (tela Equipe > Empresa e Administracao):
  // pessoa, de (equipe de origem ou vazio), para (destino ou vazio), modo = mover | clonar.
  // Quem administra move; a tela dos outros so mostra. Pelo fetch responde 204/erro em
  // JSON; sem JavaScript, volta para a tela de origem (next).
  app.post(ROTAS.mover_pessoa_equipe, exigirOrganograma, async (req, res) => {
    const pessoa = idDe(req.body.pessoa);
    const de = req.body.de ? idDe(req.body.de) : null;
    const para = req.body.para ? idDe(req.body.para) : null;
    const clonar = req.body.modo === "clonar";
    const fundo = ehChamadaDeFundo(req);
    const volta = caminhoSeguro(req.body.next, `${url("equipe")}?ver=empresa`);
    const recusar = (status, erro) => (fundo ? res.status(status).json({ ok: false, erro }) : res.status(status).renderizar("paginas/404.html", { titulo: "Não deu para mover", mensagem: erro }));
    if (!pessoa || (req.body.de && !de) || (req.body.para && !para) || !["mover","clonar"].includes(req.body.modo) || (clonar && (!de||!para)) || (de&&de===para)) return recusar(400, "Escolha uma origem, um destino diferente ou desvincule a pessoa.");
    try {
      const afetadas = new Set([...(de ? await contasDaEquipe(banco, de) : []), ...(para ? await contasDaEquipe(banco, para) : [])]);
      const conta=await banco.um("SELECT usuario_id FROM core_responsavel WHERE id=?",[pessoa]);
      if(conta?.usuario_id)afetadas.add(conta.usuario_id);
      await equipes.moverPessoa(banco, { pessoa, de, para, clonar,autorizarOficial:podeGerirEstrutura(req.usuario,req.corp) });
      hub.recarregarContas([...afetadas], { exceto: req.usuario.id });
      await anotar(req, clonar ? "pessoa_incluida_em_equipe" : "pessoa_movida_de_equipe", pessoa);
      hub.publicarVarios(["equipe", "administracao"]);
    } catch (erro) {
      if (!erro.status) throw erro;
      return recusar(erro.status, erro.message);
    }
    return fundo ? res.status(204).end() : res.redirect(303, volta);
  });

  // Arrastar uma equipe no organograma: dentro de outra, ou antes/depois de uma irma.
  app.post(ROTAS.mover_equipe, exigirOrganograma, async (req, res) => {
    const equipe = idDe(req.body.equipe);
    const alvo = req.body.alvo ? idDe(req.body.alvo) : null;
    const modo = req.body.modo;
    const fundo = ehChamadaDeFundo(req);
    const recusar = (status, erro) => (fundo ? res.status(status).json({ ok: false, erro }) : res.status(status).renderizar("paginas/404.html", { titulo: "Não deu para mover", mensagem: erro }));
    if (!equipe || (req.body.alvo && !alvo) || !["dentro","antes","depois"].includes(modo) || (!alvo&&modo!=="dentro")) return recusar(400, "Escolha uma equipe de referência ou o primeiro nível.");
    try {
      await equipes.moverEquipe(banco, { equipe, alvo, modo });
      await anotar(req, "equipe_movida", equipe);
      hub.publicarVarios(["equipe", "administracao"]);
    } catch (erro) {
      if (!erro.status) throw erro;
      return recusar(erro.status, erro.message);
    }
    return fundo ? res.status(204).end() : res.redirect(303, caminhoSeguro(req.body.next, `${url("equipe")}?ver=empresa`));
  });

  app.route(ROTAS.criar_equipe)
    .get(exigirAdministracao, (req, res) => formularioDeEquipe(req, res, null))
    .post(exigirAdministracao, (req, res) => formularioDeEquipe(req, res, null));

  app.route(ROTAS.org_nova)
    .get(exigirOrganograma,(req,res)=>formularioDeEquipe(req,res,null))
    .post(exigirOrganograma,(req,res)=>formularioDeEquipe(req,res,null));

  app.route(ROTAS.abas_equipe).get(exigirAdministracao, abasDaEquipe).post(exigirAdministracao, abasDaEquipe);
  async function abasDaEquipe(req, res) {
    if (!req.usuario.is_superuser) return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: "Só o superusuário define as abas de cada equipe." });
    const id = idDe(req.params.pk);
    let dados = id && await acessosDaEquipe(banco, id), erro = "";
    if (!dados) return naoEncontrado(res);
    if (req.method === "POST") {
      const permitidas = req.body.abas === undefined ? [] : [].concat(req.body.abas);
      // As fontes das Metricas vem no mesmo formulario (o campo oculto "fontes_enviadas" diz que a lista veio).
      const fontes = req.body.fontes_enviadas === "1" ? (req.body.fontes === undefined ? [] : [].concat(req.body.fontes)) : null;
      const r = await salvarAbasDaEquipe(banco, id, permitidas, String(req.body.versao ?? ""), req.body.acao === "restaurar", fontes);
      if (r.inexistente) return naoEncontrado(res);
      if (r.ok) {
        await anotar(req, req.body.acao === "restaurar" ? "abas_restauradas" : "abas_alteradas", id);
        hub.recarregarContas(await contasDaEquipe(banco, id), { exceto: req.usuario.id });
        hub.publicar("administracao");
        return res.redirect(303, `${url("abas_equipe", id)}?salvo=1`);
      }
      erro = r.conflito ? "Os acessos mudaram em outra tela. Confira a configuração atual e salve novamente." : "Há uma aba ou fonte inválida na seleção.";
      res.status(r.conflito ? 409 : 400);
      dados = await acessosDaEquipe(banco, id);
    }
    return res.renderizar("paginas/abas_equipe.html", { aba: "administracao", titulo: "Abas por equipe", subtitulo: dados.equipe.nome,
      ...dados, erro, salvo: req.query.salvo === "1", equipes_opcoes: (await equipes.listarEquipes(banco)).map((e) => ({ id: e.id, nome: e.nome })) });
  }

  const editarEquipe = async (req, res) => {
    const equipe = await equipeDaRota(req);
    if (!equipe) return naoEncontrado(res, "Esta equipe não existe.");
    return formularioDeEquipe(req, res, equipe);
  };
  app.route(ROTAS.editar_equipe).get(exigirAdministracao, editarEquipe).post(exigirAdministracao, editarEquipe);
  app.route(ROTAS.org_editar).get(exigirOrganograma, editarEquipe).post(exigirOrganograma, editarEquipe);

  const excluirEquipe = async (req, res) => {
    const equipe = await equipeDaRota(req);
    if (!equipe) return naoEncontrado(res, "Esta equipe não existe.");
    if (req.method === "POST") {
      const afetadas = await contasDaEquipe(banco, equipe.id);
      try{await equipes.excluirEquipe(banco, equipe.id, {preservarVinculos:estrutura(req),autorizarOficial:podeGerirEstrutura(req.usuario,req.corp)});}
      catch(erro){if(!erro.status)throw erro;return res.status(erro.status).type("text/plain").send(erro.message);}
      hub.recarregarContas(afetadas, { exceto: req.usuario.id });
      await anotar(req, "equipe_excluida", equipe.id);
      hub.publicarVarios(["equipe", "administracao"]);
      return res.redirect(voltaEquipe(req));
    }
    return res.renderizar("paginas/confirmar_exclusao.html", {
      aba: estrutura(req)?"equipe":"administracao",
      titulo: "Excluir equipe",
      subtitulo: "confirme antes — não dá para desfazer",
      objeto_texto: equipe.nome,
      descricao: `${equipe.total} pessoa(s). Ninguém é apagado: só a equipe deixa de existir.`,
      voltar_para: url(estrutura(req)?"org_editar":"editar_equipe", equipe.id),
    });
  };
  app.route(ROTAS.excluir_equipe).get(exigirAdministracao, excluirEquipe).post(exigirAdministracao, excluirEquipe);
  app.route(ROTAS.org_excluir).get(exigirOrganograma, excluirEquipe).post(exigirOrganograma, excluirEquipe);

  app.route(ROTAS.org_identidade).get(exigirOrganograma,(req,res)=>{
    res.renderizar("paginas/organograma-identidade.html",{aba:"equipe",titulo:"Identidade do organograma"});
  }).post(exigirOrganograma,async(req,res)=>{
    const campos=[["org_nome",req.body.nome,80],["org_subtitulo",req.body.subtitulo,160],["org_sigla",req.body.sigla,4]];
    if(campos.some(([,v,n])=>typeof v!=="string"||v.trim().length>n)||!req.body.nome.trim()||!req.body.sigla.trim())return res.status(400).type("text/plain").send("Nome e sigla obrigatórios. Confira os limites.");
    await banco.transacao(async tx=>{
      for(const [chave,v] of campos)await tx.executar("INSERT INTO core_configuracao(chave,valor,atualizado_em) VALUES (?,?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_em=excluded.atualizado_em",[chave,v.trim(),agoraParaBanco()]);
    });
    await anotar(req,"organograma_identidade_alterada");hub.publicarVarios(["equipe","administracao"]);
    return res.redirect(303,url("equipe")+"?ver=empresa");
  });

  // Consulta de autoridade por cargo; delegação individual descontinuada.
  app.route(ROTAS.org_permissoes).get(exigirOrganograma,async(req,res)=>{
    const usuarios=await banco.consultar(`SELECT u.id,u.username,COALESCE(p.nome,u.username) nome,c.papel,
      CASE WHEN e.usuario_id IS NULL THEN 0 ELSE 1 END legado
      FROM auth_user u LEFT JOIN core_responsavel p ON p.usuario_id=u.id
      LEFT JOIN core_corp_perfil c ON c.usuario_id=u.id LEFT JOIN core_org_editor e ON e.usuario_id=u.id
      WHERE u.is_active=1 ORDER BY nome`);
    for(const u of usuarios){const conta=await contas.carregarUsuario(banco,u.id);u.automatico=podeGerirEstrutura(conta,{papel:u.papel});}
    res.set("Cache-Control","private, no-store");
    return res.renderizar("paginas/organograma-permissoes.html",{aba:"equipe",titulo:"Permissões do organograma",usuarios});
  }).post(exigirOrganograma,(req,res)=>res.sendStatus(403));

  // ------------------------------------------------- abas em desenvolvimento
  //
  // Conexoes e Corporativo nascem escondidas de todo mundo, menos do superusuario.
  // Liberar e esconder e decisao dele, e de mais ninguem.

  app.post(ROTAS.liberar_aba, exigirAdministracao, async (req, res) => {
    if (!req.usuario.is_superuser) {
      return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: "Só o superusuário libera abas em desenvolvimento." });
    }
    const aba = String(req.params.aba ?? "");
    if (!ABAS_OCULTAVEIS.some(([a]) => a === aba)) return naoEncontrado(res, "Esta aba não existe.");
    const visivel = req.body.visivel === "1";
    await liberarAba(banco, aba, visivel);
    hub.recarregarContas(await todasAsContas(banco), { exceto: req.usuario.id });
    await anotar(req, visivel ? "aba_liberada" : "aba_ocultada");
    hub.publicar("administracao");
    return res.redirect(url("administracao")+"?secao=permissoes");
  });

  // ---------------------------------------------------------------- criar

  const criar = async (req, res) => {
    const enviado = req.method === "POST";
    const definicao=definicaoDePessoa(null);
    if(config?.homologacao){
      const setores=SETORES.map(s=>[s.id,s.nome]);
      // A equipe é escolhida explicitamente: nomes do organograma podem ser personalizados.
      const equipesDisponiveis=await banco.consultar("SELECT id,nome FROM core_equipe ORDER BY nome");
      definicao.campos.splice(2,0,
        {nome:"setor_corporativo",tipo:"escolha",rotulo:"setor corporativo",opcoes:setores,branco:true,ajuda:"Define a área de trabalho, os contatos setoriais e o acesso à Agenda e ao Chat."},
        {nome:"equipe_homologacao",tipo:"escolha",rotulo:"equipe do organograma",opcoes:equipesDisponiveis.map(e=>[String(e.id),e.nome]),branco:true,ajuda:"Escolha a equipe correspondente ao setor. O calendário da equipe e seus grupos usam este vínculo."});
      const validar=definicao.validar;
      definicao.validar=async form=>{
        await validar(form);
        const v=form.valores;
        if(v.usuario){
          if(!SETORES.some(s=>s.id===v.setor_corporativo))form.erros.setor_corporativo=["Escolha o setor para a conta de teste."];
          else if(v.setor_corporativo===SETOR_SUPERUSUARIO&&!req.usuario.is_superuser)form.erros.setor_corporativo=["O setor de T.I. faz da conta um superusuário: só outro superusuário pode criá-la."];
          if(!equipesDisponiveis.some(e=>String(e.id)===String(v.equipe_homologacao)))form.erros.equipe_homologacao=["Escolha a equipe correspondente no organograma."];
        }else if(v.setor_corporativo||v.equipe_homologacao){
          form.erros.usuario=["Informe um usuário de acesso para atribuir o perfil de teste."];
        }
      };
    }
    const form = new Formulario(banco, definicao, { dados: enviado ? req.body : null, usuario: req.usuario, iniciais: config?.homologacao?{nivel:"Marketing"}:{} });
    await form.carregar();

    if (enviado && (await form.validar())) {
      const r = await salvarPessoaComConta(banco, form.valores, null, { atorSuperusuario: Boolean(req.usuario.is_superuser) });
      await anotar(req, "pessoa_criada", r.pessoaId);
      hub.publicarVarios(["equipe", "agenda"]);
      return res.redirect(destinoSeguro(req, url("administracao")));
    }
    return res.renderizar("paginas/formulario.html", {
      aba: "administracao",
      titulo: "Nova pessoa",
      lideranca_setores_url: `${url("administracao")}?secao=equipes#equipes`,
      subtitulo: config?.homologacao?"Crie o acesso de teste, escolha o setor e a equipe. A senha inicial deve ser trocada no primeiro acesso.":"cadastra a pessoa e, se ela entrar no painel, o acesso dela",
      form,
      campos: form.campos(),
      voltar_para: destinoSeguro(req, url("administracao")),
    });
  };
  app.route(ROTAS.criar_pessoa).get(exigirAdministracao, criar).post(exigirAdministracao, criar);

  // --------------------------------------------------------------- editar

  const editar = async (req, res) => {
    const pessoa = await pessoaDaRota(req);
    if (!pessoa) return naoEncontrado(res);

    const conta = pessoa.usuario_id ? await contas.carregarUsuario(banco, pessoa.usuario_id) : null;
    if (conta && !podeMexerNaConta(req.usuario, conta)) {
      return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: MENSAGEM_DE_SUPERUSUARIO });
    }

    const enviado = req.method === "POST";
    const souEu = conta?.id === req.usuario.id;
    const definicao = definicaoDePessoa(pessoa);
    const validarPadrao = definicao.validar;
    definicao.validar = async (form) => {
      await validarPadrao(form);
      // Ninguem se tranca fora sozinho: tirar o proprio usuario aqui derrubaria a
      // conta de quem esta mexendo.
      if (souEu && !form.valores.usuario) form.erros.usuario = ["Você não pode remover o próprio acesso."];
    };

    const form = new Formulario(banco, definicao, {
      dados: enviado ? req.body : null,
      usuario: req.usuario,
      instancia: {
        nome: pessoa.nome, area: pessoa.area, ativo: Boolean(pessoa.ativo), lider: Boolean(pessoa.lider),
        usuario: conta?.username ?? "", email: conta?.email ?? "", nivel: conta?.grupos[0] ?? "",
      },
    });
    await form.carregar();

    if (enviado && (await form.validar())) {
      const r = await salvarPessoaComConta(banco, form.valores, pessoa);
      hub.recarregarContas([pessoa.usuario_id, r.contaId].filter(Boolean), { exceto: req.usuario.id });
      if (r.contaDesligada) await derrubarAcesso(r.contaDesligada);
      await anotar(req, "pessoa_alterada", pessoa.id);
      hub.publicarVarios(["equipe", "agenda"]);
      return res.redirect(destinoSeguro(req, url("administracao")));
    }
    return res.renderizar("paginas/formulario.html", {
      aba: "administracao",
      titulo: "Editar pessoa e acesso",
      lideranca_setores_url: `${url("administracao")}?secao=equipes#equipes`,
      subtitulo: pessoa.nome,
      form,
      campos: form.campos(),
      objeto: pessoa,
      voltar_para: destinoSeguro(req, url("administracao")),
    });
  };
  app.route(ROTAS.editar_pessoa).get(exigirAdministracao, editar).post(exigirAdministracao, editar);

  // ---------------------------------------------------------------- senha

  const trocarSenha = async (req, res) => {
    const pessoa = await pessoaDaRota(req);
    const conta = pessoa?.usuario_id ? await contas.carregarUsuario(banco, pessoa.usuario_id) : null;
    if (!conta) return naoEncontrado(res, "Esta pessoa não tem conta de acesso.");
    if (!podeMexerNaConta(req.usuario, conta)) {
      await anotar(req, "redefinicao_de_senha_recusada", conta.id);
      return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: MENSAGEM_DE_SUPERUSUARIO });
    }
    // A própria conta continua confirmando a senha atual, inclusive superusuário.
    if (conta.id === req.usuario.id) return res.redirect(303, url("senha_propria"));

    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICAO_TROCAR_SENHA, {
      dados: enviado ? req.body : null, usuario: req.usuario, contexto: { alvo: conta },
    });
    if (enviado && (await form.validar())) {
      await contas.definirSenha(banco, conta.id, form.valores.senha);
      await derrubarAcesso(conta.id);
      await anotar(req, "senha_redefinida", conta.id);
      return res.redirect(destinoSeguro(req, url("administracao")));
    }
    return res.renderizar("paginas/formulario.html", {
      aba: "administracao",
      titulo: "Trocar senha",
      subtitulo: `${pessoa.nome} · usuário ${conta.username}`,
      form,
      campos: form.campos(),
      objeto: pessoa,
      voltar_para: destinoSeguro(req, url("administracao")),
    });
  };
  app.route(ROTAS.trocar_senha).get(exigirAdministracao, trocarSenha).post(exigirAdministracao, trocarSenha);

  // Revogação emergencial explícita, sem redefinir senha ou remover 2FA.
  app.route(ROTAS.revogar_acessos).get(exigirAdministracao,revogarAcessos).post(exigirAdministracao,revogarAcessos);
  async function revogarAcessos(req,res){
    const pessoa=await pessoaDaRota(req);
    const conta=pessoa?.usuario_id?await contas.carregarUsuario(banco,pessoa.usuario_id):null;
    if(!conta)return naoEncontrado(res,"Esta pessoa não tem conta de acesso.");
    if(!podeMexerNaConta(req.usuario,conta)||Number(conta.id)===Number(req.usuario.id))return res.sendStatus(403);
    const volta=destinoSeguro(req,url("administracao"));
    if(req.method==="GET")return res.renderizar("paginas/revogar-acessos.html",{aba:"administracao",titulo:"Encerrar acessos",pessoa,volta});
    if(req.body.confirmar!=="1")return res.sendStatus(400);
    await derrubarAcesso(conta.id);
    await anotar(req,"acessos_revogados_emergencia",conta.id);
    return res.redirect(303,volta);
  }

  // --------------------------------------------------------------- acesso

  /**
   * Liga ou desliga a entrada de alguem, sem apagar nada. E o certo para quem
   * sai da empresa: a conta para de entrar, mas a pessoa continua nos itens da agenda
   * e nos projetos antigos, dizendo quem fez o que.
   */
  app.post(ROTAS.alternar_acesso, exigirAdministracao, async (req, res) => {
    const pessoa = await pessoaDaRota(req);
    const conta = pessoa?.usuario_id ? await contas.carregarUsuario(banco, pessoa.usuario_id) : null;
    if (!conta) return naoEncontrado(res, "Esta pessoa não tem conta de acesso.");

    // Ninguem se tranca fora sozinho: sem isso da para perder a unica conta que
    // administra o painel com um clique.
    if (conta.id === req.usuario.id) {
      return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: "Você não pode desligar o próprio acesso." });
    }
    if (!podeMexerNaConta(req.usuario, conta)) {
      return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: MENSAGEM_DE_SUPERUSUARIO });
    }

    const acao=req.body.acao;
    if(acao!==undefined&&!["bloquear","liberar"].includes(acao))return res.sendStatus(400);
    // Compatibilidade com formulários anteriores; o menu atual envia o estado desejado.
    const passaAAtiva=acao===undefined?!conta.is_active:acao==="liberar";
    if(await mudarEstadoDaConta(banco,conta.id,passaAAtiva,req.usuario.id)){
      hub.fecharDaConta(conta.id);
      await anotar(req, passaAAtiva ? "acesso_liberado" : "acesso_bloqueado", conta.id);
      hub.publicarVarios(["equipe","administracao","online"]);
    }
    return res.redirect(destinoSeguro(req, url("administracao")));
  });

  /**
   * Apagar a pessoa e a conta de vez (05/11/2026). Diferente de bloquear: leva os quadros
   * de que a conta era dona, as mensagens dela no chat e a foto; o resto fica sem autor.
   * As mesmas cercas de sempre: ninguem apaga a si mesmo, e so superusuario apaga superusuario.
   */
  const excluirPessoa = async (req, res) => {
    const pessoa = await pessoaDaRota(req);
    if (!pessoa) return naoEncontrado(res, "Esta pessoa não existe.");
    const conta = pessoa.usuario_id ? await contas.carregarUsuario(banco, pessoa.usuario_id) : null;
    if (conta && conta.id === req.usuario.id) {
      return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: "Você não pode excluir a própria conta." });
    }
    if (conta && !podeMexerNaConta(req.usuario, conta)) {
      return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: MENSAGEM_DE_SUPERUSUARIO });
    }
    if (req.method === "POST") {
      const afetadas = new Set();
      for (const e of await banco.consultar("SELECT equipe_id FROM core_equipemembro WHERE pessoa_id = ?", [pessoa.id])) {
        for (const c of await contasDaEquipe(banco, e.equipe_id)) afetadas.add(c);
      }
      if (conta) await derrubarAcesso(conta.id);
      const r = await excluirPessoaEConta(banco, pessoa.id, { excluirQuadro: (id) => gravarQuadros.excluirQuadro(id) });
      for (const arquivo of r?.arquivos ?? []) await apagarImagem(config.pastaMidia, arquivo);
      await anotar(req, "pessoa_excluida", pessoa.id);
      hub.recarregarContas([...afetadas].filter((c) => c !== conta?.id), { exceto: req.usuario.id });
      hub.publicarVarios(["equipe", "administracao", "chat", "online", "visao"]);
      return res.redirect(destinoSeguro(req, url("administracao")));
    }
    const sai = await oQueSaiComAPessoa(banco, pessoa);
    return res.renderizar("paginas/excluir_pessoa.html", {
      aba: "administracao", titulo: "Excluir pessoa", subtitulo: "confirme antes — não dá para desfazer",
      pessoa, conta, sai, voltar_para: destinoSeguro(req, url("administracao")),
    });
  };
  app.route(ROTAS.excluir_pessoa).get(exigirAdministracao, excluirPessoa).post(exigirAdministracao, excluirPessoa);

  // ------------------------------------------------------ pedidos de acesso
  //
  // Quem pediu pela tela de entrar aparece aqui. Aceitar cria a pessoa na equipe
  // e a conta (o e-mail e o login, a senha e a que a pessoa escolheu), no nivel
  // que o administrador marca; recusar apaga o pedido e pronto.

  async function pedidoDaRota(req) {
    const id = idDe(req.params.pk);
    return id ? contas.pedidoPorId(banco, id) : null;
  }

  app.post(ROTAS.aceitar_pedido, exigirAdministracao, async (req, res) => {
    const pedido = await pedidoDaRota(req);
    if (!pedido) return naoEncontrado(res, "Este pedido já foi atendido.");

    const nivel = String(req.body.nivel ?? "");
    if (!NIVEIS.some(([grupo]) => grupo === nivel)) {
      return res.status(400).renderizar("paginas/403.html", {
        titulo: "Escolha o nível", mensagem: "Diga o que esta pessoa pode fazer no painel antes de aceitar.",
      });
    }
    // Entre o pedido e o aceite alguem pode ter criado a conta a mao: o pedido perde o sentido.
    if (await contas.emailEmUso(banco, pedido.email)) {
      await contas.apagarPedido(banco, pedido.id);
      return naoEncontrado(res, "Já existe uma conta com este e-mail; o pedido foi descartado.");
    }

    const criada = await aceitarPedidoDeAcesso(banco, pedido, nivel);
    await anotar(req, "pedido_aceito", criada.contaId);
    hub.publicarVarios(["equipe", "agenda"]);
    return res.redirect(url("administracao")+"?secao=pedidos");
  });

  app.post(ROTAS.recusar_pedido, exigirAdministracao, async (req, res) => {
    const pedido = await pedidoDaRota(req);
    if (!pedido) return naoEncontrado(res, "Este pedido já foi atendido.");
    await contas.apagarPedido(banco, pedido.id);
    await anotar(req, "pedido_recusado", pedido.id);
    return res.redirect(url("administracao")+"?secao=pedidos");
  });
}
