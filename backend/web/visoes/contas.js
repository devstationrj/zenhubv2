// Entrar, sair e trocar a propria senha e o proprio nome de usuario.

import path from "node:path";

import * as contas from "../../dominio/contas.js";
import { criarDesafio, desafioAtivo, concluirDesafio, criarSessaoSemMfa, renovarRecuperacao, iniciarTrocaAutenticador } from "../../dominio/mfa-fluxos.js";
import { listarDispositivos, revogarDispositivo } from "../../dominio/dispositivos-confiaveis.js";
import { qrAutenticador } from "../../dominio/mfa-qr.js";
import { listarSessoes, revogarSessoes, revogarTodosAcessos } from "../../dominio/gestao-sessoes.js";
import { iniciaisDe } from "../../dominio/equipes.js";
import { estaAberta as pesquisaAberta } from "../../dominio/pesquisa.js";
import { conferirSenha, hashSenha, precisaRehash } from "../../dominio/senhas.js";
import { DEFINICAO_PEDIR_ACESSO, DEFINICAO_SENHA_PROPRIA, DEFINICAO_USUARIO_PROPRIO } from "../definicoes.js";
import { Formulario } from "../formulario.js";
import { registrarAuditoriaPersistente } from "../auditoria.js";
import { dadosProprios } from "../../dominio/privacidade.js";
import { ROTAS, caminhoSeguro, url } from "../rotas.js";
import {
  LimiteDeTentativas, darPasse, encerrarSessao, esquecerConta, exigirLogin, garantirSessao, idsLembrados,
  adotarSessao, descreverDispositivo, lembrarConta, passesDoNavegador, tokenDispositivo, gravarDispositivo,
} from "../seguranca.js";

const ERRO_DE_LOGIN = "Usuário ou senha não conferem. A senha diferencia maiúscula de minúscula.";
const ERRO_DE_LIMITE = "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.";
const ERRO_PENDENTE = "Seu pedido de acesso ainda não foi liberado. Quem administra o painel precisa aceitá-lo.";

export function registrarContas(app, ctx) {
  const { banco, config, hub } = ctx;
  const limite = ctx.limiteDeLogin ?? new LimiteDeTentativas();
  const anotar = (evento, usuarioId = null) => registrarAuditoriaPersistente(banco,ctx.registrar, "acesso", evento, usuarioId);

  // Conferir uma senha custa tempo de CPU. Quando a conta nao existe, conferimos
  // contra um hash de mentira: o tempo da resposta nao entrega quais usuarios existem.
  let hashDeMentira = null;
  const mentira = () => (hashDeMentira ??= hashSenha("ninguem-usa-esta-senha").catch(erro=>{hashDeMentira=null;throw erro;}));

  /**
   * Quem ja entrou neste navegador (cookie assinado, seguranca.js), para a tela de
   * entrar: a foto e o nome da escolhida em cima do botao, as outras em miniatura. A escolhida e a de `?conta=<id>` (ou a
   * do formulario enviado); sem nada, a mais recente. `?conta=outra` nao escolhe
   * ninguem e devolve o campo de usuario. `direto` = a conta tem um passe de 24
   * horas valendo neste navegador: "Entrar" entra sem pedir a senha.
   */
  async function lembradasPara(req, proximo) {
    const pedida = String(req.body?.conta ?? req.query.conta ?? "");
    const passes = passesDoNavegador(req, config);
    const lista = (await contas.contasLembradas(banco, idsLembrados(req, config))).map((c) => ({
      id: c.id,
      username: c.username,
      nome: c.nome,
      foto: c.foto,
      direto: contas.passeVale(passes.get(c.id), c, config.segredo),
    }));
    const escolhida = pedida === "outra" ? null : lista.find((c) => String(c.id) === pedida) ?? lista[0] ?? null;
    const sufixo = proximo ? `&next=${encodeURIComponent(proximo)}` : "";
    const lembradas = lista.map((c) => ({
        id: c.id,
        nome: c.nome,
        iniciais: iniciaisDe(c.nome),
        foto: c.foto ? url("foto_lembrada", c.id) : "",
        escolhida: c.id === escolhida?.id,
        direto: c.direto,
        entrar: `${url("entrar")}?conta=${c.id}${sufixo}`,
    }));
    return {
      escolhida,
      lembradas,
      // As demais, em miniatura embaixo, para trocar de conta.
      outras: lembradas.filter((c) => !c.escolhida),
    };
  }

  async function telaDeEntrada(req, res, { erro = null, status = 200 } = {}) {
    const sessao = await garantirSessao(req, res, { config, banco });
    res.locals.csrf = sessao.csrf;
    const proximo = caminhoSeguro(req.body?.next || req.query.next, "");
    return res.status(status).renderizar("paginas/entrar.html", {
      erro,
      proximo,
      ...(await lembradasPara(req, proximo)),
      pesquisa_aberta: await pesquisaAberta(banco),
    });
  }

  // A foto de quem ja entrou neste navegador. /media/ pede login; esta rota so
  // entrega a foto de uma conta que esta no cookie assinado, e de mais ninguem.
  app.get(ROTAS.foto_lembrada, async (req, res) => {
    const id = Number(req.params.pk);
    const [conta] = idsLembrados(req, config).includes(id) ? await contas.contasLembradas(banco, [id]) : [];
    if (!conta?.foto) return res.status(404).end();
    res.set("Cache-Control", "private, max-age=3600");
    return res.sendFile(conta.foto, { root: path.resolve(config.pastaMidia), dotfiles: "deny" }, (erro) => {
      if (erro && !res.headersSent) res.status(404).end();
    });
  });

  // Entrar direto, sem senha: so com o passe de 24 horas que este navegador ganhou
  // quando a senha foi digitada (dominio/contas.js). Sem passe, vencido, de outra
  // senha ou de conta bloqueada, volta para a tela, que pede a senha.
  app.post(ROTAS.entrar_direto, async (req, res) => {
    const id = Number(req.body.conta);
    const proximo = caminhoSeguro(req.body.next, "");
    const [conta] = idsLembrados(req, config).includes(id) ? await contas.contasLembradas(banco, [id]) : [];
    if (!conta || !contas.passeVale(passesDoNavegador(req, config).get(id), conta, config.segredo)) {
      await anotar("passe_recusado");
      const sufixo = proximo ? `&next=${encodeURIComponent(proximo)}` : "";
      return res.redirect(`${url("entrar")}?conta=${id || "outra"}${sufixo}`);
    }
    const nova=await criarSessaoSemMfa(banco,config,req.sessao,{id:conta.id,password:conta.hashDaSenha,versao_passe:conta.versaoPasse},descreverDispositivo(req.headers["user-agent"]));
    if(!nova)return res.redirect(url("entrar"));
    adotarSessao(req,res,config,nova,conta.id);
    await contas.registrarLogin(banco, conta.id);
    lembrarConta(req, res, config, conta.id);
    await anotar("entrada_com_passe", conta.id);
    return res.redirect(proximo || url("visao_geral"));
  });

  // "Esquecer neste navegador": tira a conta da lista e o passe dela (os cookies), e so.
  app.post(ROTAS.esquecer_conta, (req, res) => {
    esquecerConta(req, res, config, Number(req.body.conta));
    return res.redirect(url("entrar"));
  });

  app.get(ROTAS.entrar, async (req, res) => {
    if (req.usuario) return res.redirect(caminhoSeguro(req.query.next, url("visao_geral")));
    return telaDeEntrada(req, res);
  });

  app.post(ROTAS.entrar, async (req, res) => {
    const login = String(req.body.username ?? "").slice(0, 150);
    const senha = typeof req.body.password === "string" ? req.body.password : "";
    const ip = req.ip;

    if (limite.bloqueado(ip, login)) {
      await anotar("limite_de_tentativas");
      return telaDeEntrada(req, res, { erro: ERRO_DE_LIMITE, status: 429 });
    }

    const conta = await contas.buscarPorUsername(banco, login);
    const confere = senha.length<=200 && await conferirSenha(senha, conta?.password ?? (await mentira()));
    if (!conta || !confere || !conta.is_active) {
      limite.falhou(ip, login);
      await anotar("entrada_recusada");
      // Quem pediu acesso e ainda nao foi liberado ouve isso, em vez de "senha
      // errada" — mas so se a senha for a do pedido: o aviso nao entrega a quem
      // chuta um e-mail que existe um pedido com ele.
      const pedido = !conta ? await contas.pedidoPorEmail(banco, login) : null;
      const ehQuemPediu = senha.length<=200 && Boolean(pedido) && (await conferirSenha(senha, pedido.password));
      return telaDeEntrada(req, res, { erro: ehQuemPediu ? ERRO_PENDENTE : ERRO_DE_LOGIN });
    }

    // Rehash só após prova da senha. Compare-and-swap evita sobrescrever troca concorrente.
    if (precisaRehash(conta.password)) {
      const novo = await hashSenha(senha);
      const gravado = await banco.executar("UPDATE auth_user SET password = ? WHERE id = ? AND password = ? AND is_active = ?", [novo, conta.id, conta.password, true]);
      if (!Number(gravado.alterados)) return telaDeEntrada(req,res,{erro:ERRO_DE_LOGIN});
      conta.password = novo;
    }
    if(conta.mfa_secret){
      if(!config.mfaKey)return telaDeEntrada(req,res,{erro:"Verificação em duas etapas indisponível. Contate o suporte.",status:503});
      if(req.usuario)return res.redirect(url("visao_geral"));
      const sessao=await garantirSessao(req,res,{config,banco});
      const ok=await criarDesafio(banco,config.mfaKey,sessao,conta,"login",caminhoSeguro(req.body.next,url("visao_geral")));
      if(!ok)return telaDeEntrada(req,res,{erro:"Não foi possível iniciar a verificação. Tente novamente mais tarde.",status:429});
      await anotar("mfa_desafio",conta.id);
      return res.redirect(303,"/contas/2fa/verificar/");
    }
    const nova=await criarSessaoSemMfa(banco,config,req.sessao,conta,descreverDispositivo(req.headers["user-agent"]));
    if(!nova)return telaDeEntrada(req,res,{erro:ERRO_DE_LOGIN});
    adotarSessao(req,res,config,nova,conta.id);
    limite.acertou(ip, login);
    await contas.registrarLogin(banco, conta.id);
    lembrarConta(req, res, config, conta.id);
    darPasse(req, res, config, { id: conta.id, hashDaSenha: conta.password, versaoPasse: conta.versao_passe });
    await anotar("entrada", conta.id);
    return res.redirect(caminhoSeguro(req.body.next, url("visao_geral")));
  });

  const telaMfaLogin=(req,res,erro=null)=>res.renderizar("paginas/mfa-login.html",{csrf:req.sessao.csrf,erro});
  app.get("/contas/2fa/verificar/",async(req,res)=>{
    if(req.usuario)return res.redirect(url("visao_geral"));
    if(!await desafioAtivo(banco,config.mfaKey,req.sessao,"login"))return res.redirect(url("entrar"));
    return telaMfaLogin(req,res);
  });
  app.post("/contas/2fa/verificar/",async(req,res)=>{
    if(req.usuario||!await desafioAtivo(banco,config.mfaKey,req.sessao,"login"))return res.redirect(url("entrar"));
    const codigo=typeof req.body.codigo==="string"?req.body.codigo.slice(0,40):"";
    const r=await concluirDesafio(banco,config,req.sessao,"login",codigo,descreverDispositivo(req.headers["user-agent"]),Date.now(),{token:tokenDispositivo(req,config),optar:req.body.reconhecer==="1"});
    if(!r){await anotar("mfa_recusado");return telaMfaLogin(req,res,"Código inválido, usado ou expirado. Se necessário, volte ao login.");}
    adotarSessao(req,res,config,r.nova,r.usuarioId);
    await contas.registrarLogin(banco,r.usuarioId);
    lembrarConta(req,res,config,r.usuarioId);
    if(r.novo)gravarDispositivo(res,config,r.novo);
    await anotar(r.recuperado?"mfa_recuperacao":r.reconhecido?"mfa_dispositivo_reconhecido":"mfa_novo_dispositivo",r.usuarioId);
    return res.redirect(303,caminhoSeguro(r.destino,url("visao_geral")));
  });

  // ---------------------------------------------------------- pedir acesso
  //
  // Quem nao tem conta pede pelo e-mail (21/10/2026). O pedido fica esperando ate
  // alguem da Administracao aceitar; ate la, nada entra. O mesmo contador de
  // tentativas da entrada segura quem tentar encher a lista de pedidos.
  const pedirAcesso = async (req, res) => {
    if (req.usuario) return res.redirect(url("visao_geral"));
    const sessao = await garantirSessao(req, res, { config, banco });
    res.locals.csrf = sessao.csrf;

    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICAO_PEDIR_ACESSO, { dados: enviado ? req.body : null });
    let feito = false;
    if (enviado) {
      if (limite.bloqueado(req.ip, "pedido-de-acesso")) {
        form.erroGeral(ERRO_DE_LIMITE);
      } else if (await form.validar()) {
        // Cada pedido conta como uma "tentativa": ninguem enche a lista de uma vez so.
        limite.falhou(req.ip, "pedido-de-acesso");
        await contas.criarPedidoDeAcesso(banco, { ...form.valores, ip: req.ip });
        await anotar("pedido_de_acesso");
        feito = true;
      }
    }
    return res.renderizar("paginas/pedir_acesso.html", {
      form, campos: form.campos(), enviado: feito, nome: form.valores.nome ?? "",
      pesquisa_aberta: await pesquisaAberta(banco),
    });
  };
  app.route(ROTAS.pedir_acesso).get(pedirAcesso).post(pedirAcesso);

  // Sair e POST: um link de GET deslogaria quem so passasse o mouse por uma imagem de fora.
  app.post(ROTAS.sair, exigirLogin, async (req, res) => {
    hub.fecharDaSessao(req.sessao.idHash);
    await anotar("saida", req.usuario.id);
    await encerrarSessao(req, res, { config, banco });
    return res.redirect(url("entrar"));
  });

  /**
   * As duas telas abaixo pedem a senha atual. Sem limite, uma sessao roubada (um
   * computador deixado aberto) viraria um lugar para adivinhar a senha a vontade.
   * E o mesmo contador da tela de entrar, para a mesma conta. Devolve true se a
   * senha confere; senao ja pos o erro no campo.
   */
  async function senhaAtualConfere(req, form, campo, mensagem) {
    const ip = req.ip;
    const login = req.usuario.username;
    if (limite.bloqueado(ip, login)) {
      form.erros[campo] = [ERRO_DE_LIMITE];
      return false;
    }
    const guardada = (await banco.um("SELECT password FROM auth_user WHERE id = ?", [req.usuario.id]))?.password;
    if (await conferirSenha(form.valores[campo], guardada)) {
      limite.acertou(ip, login);
      return true;
    }
    limite.falhou(ip, login);
    await anotar("senha_atual_recusada", req.usuario.id);
    form.erros[campo] = [mensagem];
    return false;
  }

  // Privacidade: a conta vem exclusivamente da sessão; não há seleção de terceiros.
  app.get(ROTAS.privacidade_propria,exigirLogin,async(req,res)=>{
    const dados=await dadosProprios(banco,req.usuario.id);
    if(!dados)return res.sendStatus(403);
    res.set("Cache-Control","private, no-store").set("Referrer-Policy","no-referrer");
    return res.renderizar("paginas/privacidade.html",{aba:"",titulo:"Meus dados e privacidade",dados});
  });
  app.post(ROTAS.privacidade_propria,exigirLogin,async(req,res)=>{
    res.set("Cache-Control","private, no-store").set("Referrer-Policy","no-referrer");
    const senha=req.body.senha;
    if(typeof senha!=="string"||senha.length>200||senha.length===0)return res.sendStatus(400);
    const form={valores:{senha},erros:{}};
    if(!await senhaAtualConfere(req,form,"senha","Senha incorreta."))return res.status(403).type("text/plain").send("Não foi possível confirmar a identidade.");
    const dados=await dadosProprios(banco,req.usuario.id);
    if(!dados)return res.sendStatus(403);
    await anotar("dados_proprios_exportados",req.usuario.id);
    return res.attachment("zenhub-meus-dados.json").json(dados);
  });

  // "Trocar a minha senha". Pede a atual: uma sessao esquecida aberta num
  // computador emprestado nao pode virar a posse da conta.
  const renderSeguranca = async(req,res,formSenha=null) => {
    const sessoes=await listarSessoes(banco,config,req.usuario.id,req.sessao.idHash);
    const dispositivos=await listarDispositivos(banco,config,req.usuario.id,tokenDispositivo(req,config));
    return res.renderizar("paginas/sessoes.html",{dispositivos,aba:"",titulo:"Segurança da conta",subtitulo:"Senha, dispositivos e proteção do acesso",sessoes,revogadas:req.query.revogadas==="1",senhaAlterada:req.query.senha==="1",formSenha});
  };
  const senhaPropria = async (req, res) => {
    if(req.method==="GET"&&!req.usuario.senha_provisoria)return res.redirect(303,"/contas/sessoes/#senha");
    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICAO_SENHA_PROPRIA, { dados: enviado ? req.body : null, usuario: req.usuario });

    if (enviado && (await form.validar())) {
      if (req.usuario.senha_provisoria && form.valores.nova === form.valores.atual) {
        form.erros.nova = ["Escolha uma senha diferente da senha inicial fornecida pela Administração."];
      } else if (await senhaAtualConfere(req, form, "atual", "A senha atual não confere.")) {
        await contas.definirSenha(banco, req.usuario.id, form.valores.nova);
        await revogarTodosAcessos(banco, req.usuario.id, req.sessao.idHash);
        hub.fecharDaConta(req.usuario.id, { exceto: req.sessao.idHash });
        await anotar("senha_propria_alterada", req.usuario.id);
        return res.redirect(303,req.usuario.senha_provisoria?url("visao_geral"):"/contas/sessoes/?senha=1#senha");
      }
    }
    if(!req.usuario.senha_provisoria)return renderSeguranca(req,res,form);
    return res.renderizar("paginas/formulario.html", {
      aba: "",
      titulo: "Trocar minha senha",
      subtitulo: `usuario ${req.usuario.username}`,
      form,
      campos: form.campos(),
      objeto: true,
      voltar_para: url("visao_geral"),
    });
  };
  app.route(ROTAS.senha_propria).get(exigirLogin, senhaPropria).post(exigirLogin, senhaPropria);

  app.get("/contas/2fa/",exigirLogin,async(req,res)=>{
    const c=await banco.um("SELECT mfa_secret FROM auth_user WHERE id=?",[req.usuario.id]);
    const troca=Boolean(c?.mfa_secret);
    const p=config.mfaPiloto?await desafioAtivo(banco,config.mfaKey,req.sessao,troca?"trocar":"ativar"):null;
    const restantes=c?.mfa_secret?Number((await banco.um("SELECT COUNT(*) AS total FROM core_mfa_recovery WHERE usuario_id=?",[req.usuario.id])).total):0;
    return res.renderizar("paginas/mfa-config.html",{aba:"",titulo:"Autenticação em duas etapas",restantes,troca:troca&&Boolean(p),ativo:Boolean(c?.mfa_secret),piloto:config.mfaPiloto,segredo:p?.segredo,qr:p?.segredo?qrAutenticador(p.segredo,req.usuario.username):null,erro:null});
  });
  app.post("/contas/2fa/iniciar/",exigirLogin,async(req,res)=>{
    if(!config.mfaPiloto)return res.status(409).type("text/plain").send("A ativação exige banco persistente e chave 2FA configurada.");
    const c=await contas.buscarPorUsername(banco,req.usuario.username);
    const senha=typeof req.body.senha==="string"?req.body.senha:"";
    if(limite.bloqueado(req.ip,req.usuario.username)||!c||Number(c.id)!==Number(req.usuario.id)||senha.length>200||!await conferirSenha(senha,c.password)){
      limite.falhou(req.ip,req.usuario.username);await anotar("mfa_ativacao_recusada",req.usuario.id);
      return res.status(403).renderizar("paginas/mfa-config.html",{aba:"",titulo:"Autenticação em duas etapas",piloto:true,ativo:Boolean(c?.mfa_secret),erro:"Senha não confirmada ou limite atingido."});
    }
    if(!await criarDesafio(banco,config.mfaKey,req.sessao,c,"ativar"))return res.status(409).type("text/plain").send("Não foi possível preparar a ativação.");
    return res.redirect(303,"/contas/2fa/");
  });
  app.post("/contas/2fa/trocar/",exigirLogin,async(req,res)=>{
    if(!config.mfaPiloto)return res.status(409).type("text/plain").send("Troca de autenticador indisponível.");
    const c=await contas.buscarPorUsername(banco,req.usuario.username);
    const senha=typeof req.body.senha==="string"?req.body.senha:"";
    if(!c||Number(c.id)!==Number(req.usuario.id)||!c.mfa_secret||limite.bloqueado(req.ip,req.usuario.username)||senha.length>200||!await conferirSenha(senha,c.password)){
      limite.falhou(req.ip,req.usuario.username);
      await anotar("mfa_troca_recusada",req.usuario.id);
      return res.status(403).type("text/plain").send("Não foi possível confirmar a identidade.");
    }
    const codigo=typeof req.body.codigo==="string"&&req.body.codigo.length<=40?req.body.codigo:"";
    if(!await iniciarTrocaAutenticador(banco,config,req.sessao,c,codigo)){
      await anotar("mfa_troca_recusada",req.usuario.id);
      return res.status(403).type("text/plain").send("Segundo fator inválido, usado ou bloqueado.");
    }
    await anotar("mfa_troca_iniciada",req.usuario.id);
    return res.redirect(303,"/contas/2fa/");
  });
  app.post("/contas/2fa/ativar/",exigirLogin,async(req,res)=>{
    if(!config.mfaPiloto)return res.status(409).end();
    const tipo=req.body.tipo==="trocar"?"trocar":"ativar";
    const r=await concluirDesafio(banco,config,req.sessao,tipo,typeof req.body.codigo==="string"?req.body.codigo:"");
    if(!r)return res.status(400).renderizar("paginas/mfa-config.html",{aba:"",titulo:"Autenticação em duas etapas",piloto:true,erro:"Código inválido ou expirado. Reinicie a configuração."});
    hub.fecharDaConta(req.usuario.id,{exceto:req.sessao.idHash});
    await anotar(tipo==="trocar"?"mfa_autenticador_trocado":"mfa_ativado",req.usuario.id);
    return res.renderizar("paginas/mfa-recuperacao.html",{aba:"",titulo:"Códigos de recuperação",codigos:r.codigos});
  });

  app.post("/contas/2fa/recuperacao/",exigirLogin,async(req,res)=>{
    const c=await contas.buscarPorUsername(banco,req.usuario.username);
    const senha=typeof req.body.senha==="string"?req.body.senha:"";
    if(!config.mfaKey||!c||Number(c.id)!==Number(req.usuario.id)||!c.mfa_secret||limite.bloqueado(req.ip,req.usuario.username)||senha.length>200||!await conferirSenha(senha,c.password)){
      limite.falhou(req.ip,req.usuario.username);await anotar("mfa_recuperacao_recusada",req.usuario.id);
      return res.status(403).type("text/plain").send("Não foi possível confirmar a identidade. Volte à central de segurança.");
    }
    const codigo=typeof req.body.codigo==="string"&&req.body.codigo.length<=40?req.body.codigo:"";
    const r=await renovarRecuperacao(banco,config,req.sessao,c,codigo);
    if(!r)return res.status(403).type("text/plain").send("Segundo fator inválido, usado ou bloqueado. Volte à central de segurança.");
    hub.fecharDaConta(req.usuario.id,{exceto:req.sessao.idHash});
    await anotar("mfa_codigos_renovados",req.usuario.id);
    return res.renderizar("paginas/mfa-recuperacao.html",{aba:"",titulo:"Novos códigos de recuperação",codigos:r.codigos});
  });
  app.post("/contas/dispositivos/revogar/",exigirLogin,async(req,res)=>{
    const alvo=typeof req.body.alvo==="string"?req.body.alvo:"";
    if(!await revogarDispositivo(banco,config,req.usuario.id,alvo))return res.status(404).type("text/plain").send("Dispositivo indisponível.");
    await anotar("dispositivo_revogado",req.usuario.id);
    return res.redirect(303,"/contas/sessoes/#dispositivos");
  });
  app.get("/contas/sessoes/", exigirLogin, (req,res)=>renderSeguranca(req,res));
  app.post("/contas/sessoes/revogar/", exigirLogin, async(req,res)=>{
    const alvo=typeof req.body.alvo==="string"?req.body.alvo:"";
    const ids=await revogarSessoes(banco,config,req.usuario.id,req.sessao.idHash,alvo);
    if(ids===null)return res.status(404).renderizar("paginas/404.html",{titulo:"Sessão indisponível",mensagem:"A sessão não existe ou já foi encerrada."});
    for(const id of ids)hub.fecharDaSessao(id);
    if(alvo==="outras")hub.fecharDaConta(req.usuario.id,{exceto:req.sessao.idHash});
    await anotar("sessoes_revogadas",req.usuario.id);
    return res.redirect(303,"/contas/sessoes/?revogadas=1");
  });

  // "Trocar o meu nome de usuario". So a senha confirma: e a mesma barreira da
  // troca de senha, sem obrigar a pessoa a inventar uma senha nova junto.
  const usuarioProprio = async (req, res) => {
    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICAO_USUARIO_PROPRIO, { dados: enviado ? req.body : null, usuario: req.usuario });

    if (enviado && (await form.validar())) {
      if (await senhaAtualConfere(req, form, "atual", "A senha não confere.")) {
        await contas.definirUsername(banco, req.usuario.id, form.valores.novo);
        await anotar("login_proprio_alterado", req.usuario.id);
        return res.redirect(url("visao_geral"));
      }
    }
    return res.renderizar("paginas/formulario.html", {
      aba: "",
      titulo: "Trocar meu nome de usuário",
      subtitulo: `hoje você entra como ${req.usuario.username}`,
      form,
      campos: form.campos(),
      objeto: true,
      voltar_para: url("visao_geral"),
    });
  };
  app.route(ROTAS.usuario_proprio).get(exigirLogin, usuarioProprio).post(exigirLogin, usuarioProprio);
}
