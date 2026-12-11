// Monta o servidor web: a ordem das camadas e o que cada uma protege.
//
// Recebe tudo pronto (config, banco, hub...) em vez de criar por conta propria —
// e assim os testes sobem o mesmo app com um banco em memoria.

import path from "node:path";

import express from "express";

import { abasDaConta, abasLiberadas, veAba } from "../dominio/configuracao.js";
import { abasDoCaminho, primeiroDestino } from "./acesso-abas.js";
import { registrarErroWeb } from "./auditoria.js";
import { criarServicos } from "../dominio/servicos.js";
import { podeVerMidia } from "./midia.js";
import { registrarUso, secaoVisitada } from "../dominio/visao-pessoal.js";
import { podeAdministrar, podeEditar, nivelDe } from "../dominio/permissoes.js";
import { coresPersonalizadas, cssDaPaleta } from "../dominio/paleta.js";
import { ROTAS, caminhoSeguro } from "./rotas.js";
import {
  carregarSessao, cabecalhosDeSeguranca, exigirLogin, verificarCsrf, verificarHost,
  ehChamadaDeFundo,
} from "./seguranca.js";
import { criarMotorDeTemplates } from "./templates.js";
import { lerCorpo, nomeParaMostrar } from "./uploads.js";
import { registrarAdministracao } from "./visoes/administracao.js";
import { registrarAutomacoes } from "./visoes/automacoes.js";
import { registrarChamados } from "./visoes/chamados.js";
import { papeisTI } from "../dominio/chamados.js";
import { perfilCorporativo, pleno } from "../dominio/corporativo.js";
import { acessoOrganograma, identidadeOrganograma } from "../dominio/organograma.js";
import { registrarCorporativo } from "./visoes/corporativo.js";
import { registrarConhecimento } from "./visoes/conhecimento.js";
import { registrarAgenda } from "./visoes/agenda.js";
import { registrarContas } from "./visoes/contas.js";
import { registrarPesquisa } from "./visoes/pesquisa.js";
import { criarAppleAgenda } from "../integracoes/apple-agenda.js";
import { registrarPerfil } from "./visoes/perfil.js";
import { registrarDemandas } from "./visoes/demandas.js";
import { registrarEsteira } from "./visoes/esteira.js";
import { registrarMural } from "./visoes/mural.js";
import { registrarChat } from "./visoes/chat.js";
import { registrarReunioes } from "./visoes/reunioes.js";
import { registrarNotificacoes } from "./visoes/notificacoes.js";
import { registrarPush } from "./visoes/push.js";
import { registrarAjusteDeImagem } from "./visoes/ajuste-imagem.js";
import { todos as ajustesDeImagem } from "../dominio/ajuste-imagem.js";
import * as notificacoes from "../dominio/notificacoes.js";
import { mensagensNaoLidas } from "../dominio/chat.js";
import { contaEditaOMural } from "../dominio/mural.js";
import { registrarEventos } from "./visoes/eventos.js";
import { registrarInicio } from "./visoes/inicio.js";
import { registrarZenUx } from "./visoes/zen-ux.js";
import { registrarPaginas } from "./visoes/paginas.js";

/**
 * @param {object} deps  { config, banco, hub, coleta, env, registrar, limiteDeLogin? }
 */
export function criarApp(deps) {
  const { config, banco, hub } = deps;
  const ctx = {
    ...deps,
    env: deps.env ?? process.env,
    registrar: deps.registrar ?? console,
    servicos: criarServicos({ banco, hub }),
  };
  ctx.appleAgenda=criarAppleAgenda({banco,config});
  const motor = criarMotorDeTemplates(config);

  const app = express();
  app.disable("x-powered-by");
  app.disable("etag");
  // Atras do nginx: o IP e o https reais vem do primeiro proxy.
  app.set("trust proxy", config.producao ? 1 : false);

  // Health check da hospedagem (Render e afins): vem de dentro da rede deles, por
  // HTTP e sem o Host do painel — por isso fica ANTES da checagem de host e do
  // redirecionamento para HTTPS. Confere o banco e nada mais; nao diz nada de dentro.
  app.get(ROTAS.saude, async (req, res) => {
    try {
      await banco.um("SELECT 1 AS ok");
      res.set("Cache-Control", "no-store").type("text/plain").send("ok");
    } catch {
      res.status(503).set("Cache-Control", "no-store").type("text/plain").send("sem banco");
    }
  });

  app.use(verificarHost(config));

  // `res.renderizar` existe desde o comeco: ate a pagina de erro de host ou de
  // CSRF usa o mesmo visual.
  app.use((req, res, next) => {
    res.renderizar = (nome, dados = {}) =>
      res.set("Cache-Control", "no-store").type("html").send(motor.renderizar(nome, { ...res.locals, ...dados }));
    next();
  });

  app.use(cabecalhosDeSeguranca(config));
  // Assinatura de calendário por credencial opaca; sem sessão ou cookie.
  app.get("/calendario/assinatura/:token/zen-plus.ics",async(req,res)=>{
    res.set({"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow, noarchive"});
    try{const ics=await ctx.appleAgenda.feed(req.params.token);return ics===null?res.sendStatus(404):res.set("Content-Type","text/calendar; charset=utf-8").send(ics);}catch{return res.sendStatus(503);}
  });

  // Arquivos estaticos (CSS, JS, logo). O ?v=<versao> do endereco muda com o
  // arquivo, entao o navegador pode guardar por muito tempo.
  app.use(
    ROTAS.estaticos,
    express.static(config.pastaEstatica, {
      index: false, dotfiles: "ignore", maxAge: config.producao ? "30d" : 0, immutable: config.producao,
    }),
  );

  // Daqui em diante tudo e dinamico e de uma pessoa so: nem o navegador nem um
  // proxy guardam (a rota das artes troca por "private" logo abaixo).
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  app.use(carregarSessao({ config, banco }));

  // Uma senha conhecida por quem criou a conta só permite definir a senha pessoal.
  // Esta barreira vem antes de contadores, metadados e leitura de qualquer conteúdo.
  app.use((req, res, next) => {
    if (!req.usuario?.senha_provisoria || [ROTAS.senha_propria, ROTAS.sair].includes(req.path)) return next();
    if (ehChamadaDeFundo(req) || !["GET", "HEAD"].includes(req.method)) {
      return res.status(403).json({ ok: false, erro: "Defina sua senha pessoal antes de continuar." });
    }
    return res.redirect(303, ROTAS.senha_propria);
  });

  // Contas de TV nunca recebem as rotas ou os metadados do portal normal.
  // A marca permanece mesmo após revogação: não existe retorno implícito a privilégios antigos.
  app.use(async (req,res,next)=>{
    if(!req.usuario)return next();
    const tv=await banco.um("SELECT setor,ativo FROM core_insights_tv WHERE usuario_id=?",[req.usuario.id]);
    if(!tv)return next();
    req.tvDedicada=tv;
    if(req.path===ROTAS.sair&&req.method==="POST")return next();
    if(Number(tv.ativo)!==1)return res.status(403).type("text/plain").send("Exibição TV desativada. Contate a TI.");
    if(req.usuario.senha_provisoria&&req.path===ROTAS.senha_propria&&["GET","POST"].includes(req.method))return next();
    if(req.method==="GET"&&(req.path==="/"||req.path===ROTAS.entrar||req.path===ROTAS.corp_insights&&req.query.modo===undefined))return res.redirect(303,ROTAS.corp_insights+"?modo=tv");
    if(req.method==="GET"&&req.path===ROTAS.corp_insights&&req.query.modo==="tv")return next();
    return res.status(403).type("text/plain").send("Conta exclusiva de exibição TV.");
  });

  // Verificação leve da sessão: distingue queda de conexão de autenticação inválida.
  app.get("/sessao/status/", (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!req.usuario) return res.status(401).json({ ok: false });
    return res.json({ ok: true, conta: req.usuario.id });
  });

  // Only dedicated data routes skip decorative reads; all access checks remain.
  const rotaDeDadosMeet = req => {
    const p=req.path.toLowerCase();
    return req.method==="POST"&&/^\/chat\/reunioes\/[0-9a-f-]{36}\/acao\/?$/.test(p)
      || req.method==="GET"&&p==="/administracao/monitoramento/dados/";
  };

  // O que toda tela precisa saber de quem esta olhando.
  app.use(async (req, res, next) => {
    if(req.tvDedicada){
      req.corp={setor:req.tvDedicada.setor,papel:"gestor"};
      req.veAba=()=>false;
      res.locals.csrf=req.sessao?.csrf??"";
      res.locals.usuario=req.usuario;
      res.locals.senha_provisoria=Boolean(req.usuario.senha_provisoria);
      res.locals.ve_aba=req.veAba;
      return next();
    }
    const somenteDados=rotaDeDadosMeet(req);
    res.locals.usuario = req.usuario;
    res.locals.senha_provisoria = Boolean(req.usuario?.senha_provisoria);
    res.locals.pode_editar = podeEditar(req.usuario);
    res.locals.pode_administrar = podeAdministrar(req.usuario);
    res.locals.nivel = req.usuario ? nivelDe(req.usuario) : "";
    // As abas em desenvolvimento (Conexoes, Corporativo): o superusuario sempre as ve;
    // os outros, so depois de liberadas na Administracao. A rota confere de novo.
    try {
      const liberadas = req.usuario && !req.usuario.senha_provisoria ? await abasLiberadas(banco) : {};
      res.locals.abas_liberadas = liberadas;
      const efetivas = req.usuario && !req.usuario.senha_provisoria ? await abasDaConta(banco, req.usuario, liberadas) : {};
      req.corp = req.usuario && !req.usuario.senha_provisoria ? await perfilCorporativo(banco,req.usuario.id) : null;
      res.locals.corp = req.corp;
      res.locals.corp_pleno = pleno(req.corp);
      req.podeOrganograma = await acessoOrganograma(banco,req.usuario,req.corp);
      res.locals.pode_organograma = req.podeOrganograma;
      res.locals.org_identidade = req.usuario ? await identidadeOrganograma(banco) : null;
      res.locals.ve_aba = (aba) => {
        if(!req.usuario || req.usuario.senha_provisoria)return false;
        if(aba==="equipe"&&req.podeOrganograma)return true;
        if(["chat","agenda"].includes(aba)&&req.corp&&(req.corp.setor||pleno(req.corp)))return true;
        // A restrição setorial não revoga a autorização de um superusuário.
        if(!req.usuario.is_superuser&&req.corp&&!pleno(req.corp)&&req.corp.setor!=="marketing"&&["metricas","influenciadores","perfis"].includes(aba))return false;
        return veAba(req.usuario,aba,efetivas);
      };
      req.veAba = res.locals.ve_aba;
      // Abrir chamados é geral; a entrada de operação no menu exige autorização de atendimento.
      res.locals.prestador_chamados = req.veAba("chamados") && (await papeisTI(banco, req.usuario)).length > 0;
      // Cuida do Mural quem esta numa equipe que o edita (dominio/mural.js, cuidaDoMural).
      if (req.usuario && !req.usuario.senha_provisoria && !podeAdministrar(req.usuario)) req.usuario.edita_mural = await contaEditaOMural(banco, req.usuario.id);
    } catch (erro) {
      return next(erro);
    }
    // O enquadramento das imagens personalizadas: o mapa vai no <body> e o
    // static/js/enquadramento.js aplica em cada <img> de media/ (so paginas inteiras).
    try {
      res.locals.ajustes_imagens = "";
      if (!somenteDados && req.usuario && !req.usuario.senha_provisoria && !req.query.parcial) {
        const ajustes = Object.entries(await ajustesDeImagem(banco));
        const visiveis = await Promise.all(ajustes.map(async ([arquivo, ajuste]) => {
          if (!abasDoCaminho(`/media/${arquivo}`).every(req.veAba)) return null;
          return (await podeVerMidia(banco, req.usuario, arquivo)).pode ? [arquivo, ajuste] : null;
        }));
        // O nome do arquivo também é um dado privado: nem o mapa de foco deve
        // revelar anexos, capas ou imagens de registros que esta conta não vê.
        res.locals.ajustes_imagens = JSON.stringify(Object.fromEntries(visiveis.filter(Boolean)));
      }
      // A paleta de cores criadas (dominio/paleta.js): as classes .cor-p<id> vao num <style> do base.html.
      res.locals.paleta_css = !somenteDados && req.usuario && !req.usuario.senha_provisoria && !req.query.parcial ? cssDaPaleta(await coresPersonalizadas(banco)) : "";
    } catch (erro) {
      return next(erro);
    }
    // O sino do topo: quantas notificacoes nao lidas (o balao do chat vem pelo bloco vivo).
    try {
      if (!somenteDados && req.usuario && !req.usuario.senha_provisoria && !req.query.parcial) {
        const [agenda, chat] = await Promise.all([
          notificacoes.naoLidas(banco, req.usuario.id, { tipos: notificacoes.TIPOS_NO_SINO.filter((t) => req.veAba(t === "demanda" ? "demandas" : "agenda")) }),
          req.veAba("chat") ? mensagensNaoLidas(banco, req.usuario) : 0,
        ]);
        res.locals.sino_nao_lidas = agenda + (chat > 0 ? 1 : 0);
      } else res.locals.sino_nao_lidas = 0;
    } catch (erro) {
      return next(erro);
    }
    res.locals.csrf = req.sessao?.csrf ?? "";
    res.locals.caminho = req.path;
    req.registrarUso = (aba) => registrarUso(banco, req.usuario?.id, secaoVisitada(aba, req.query.fonte));
    res.locals.debug = config.debug;

    // A pagina, sem o ?parcial= — mesmo quando quem pede e um bloco. E este
    // endereco que vai no "?next=" dos links de editar: se ele levasse o
    // ?parcial=, salvar devolveria a pessoa para um pedaco de HTML sem visual.
    const pagina = new URL(req.originalUrl, "http://local");
    pagina.searchParams.delete("parcial");
    res.locals.caminho_completo = pagina.pathname + pagina.search;

    // Endereco de um bloco desta mesma pagina, com os mesmos filtros da URL.
    res.locals.url_do_bloco = (nome = "principal") => {
      const u = new URL(pagina);
      u.searchParams.set("parcial", nome);
      return u.pathname + u.search;
    };
    next();
  });

  app.use((req, res, next) => {
    if (/^\/administracao(?:\/|$)/i.test(req.path) && req.usuario && !podeAdministrar(req.usuario)) return next(); // preserva o 403 de nível
    if(req.usuario&&req.corp&&(req.corp.setor||pleno(req.corp))&&req.method==="GET"&&req.path==="/"&&!req.query.parcial&&req.query.legado!=="1"&&!req.query.ver)return res.redirect(303,ROTAS.zen_meu_dia);
    if (!req.usuario || abasDoCaminho(req.path).every(req.veAba)) return next();
    if (req.path === "/" && req.method === "GET" && !req.query.parcial) return res.redirect(primeiroDestino(req.veAba));
    return res.status(404).renderizar("paginas/404.html", { titulo: "Não encontrado", mensagem: "Esta página não está disponível para sua equipe." });
  });

  app.use(lerCorpo({ pastaMidia: config.pastaMidia }));
  // Para onde voltar depois de salvar: so endereco deste site (nunca o ?next= cru).
  app.use((req, res, next) => {
    res.locals.proximo = caminhoSeguro(req.body?.next || req.query?.next, "");
    next();
  });
  app.use(verificarCsrf());

  // As artes enviadas: so para quem esta logado (nao ha link publico para elas).
  app.get(`${ROTAS.midia}*path`, exigirLogin, async (req, res) => {
    const relativo = [].concat(req.params.path).join("/");
    const raiz = path.resolve(config.pastaMidia);
    const normalizado = path.relative(raiz, path.resolve(raiz, relativo)).split(path.sep).join("/");
    if (!abasDoCaminho(`/media/${normalizado}`).every(req.veAba)) return res.status(404).end();
    // Cada pasta com dono confere o dono (web/midia.js); quem nao ve recebe 404.
    const { pode, privado, anexo } = await podeVerMidia(banco, req.usuario, normalizado);
    if (!pode) return res.status(404).end();
    // Uma mudanca de compartilhamento vale tambem para links ja conhecidos.
    res.set("Cache-Control", privado ? "private, no-store" : "private, max-age=86400");
    res.set("Content-Disposition", "inline");
    if (anexo?.tipo === "arquivo") res.attachment(anexo.nome_download || nomeParaMostrar(anexo.nome));
    res.sendFile(relativo, { root: path.resolve(config.pastaMidia), dotfiles: "deny" }, (erro) => {
      if (erro && !res.headersSent) res.status(404).type("text/plain").send("Não encontrado.");
    });
  });

  registrarContas(app, ctx);
  registrarPesquisa(app, ctx);
  registrarPerfil(app, ctx);
  registrarEventos(app, ctx);
  registrarInicio(app, ctx);
  registrarZenUx(app, ctx);
  registrarAgenda(app, ctx);
  registrarDemandas(app, ctx);
  registrarEsteira(app, ctx);
  registrarMural(app, ctx);
  registrarReunioes(app, ctx);
  registrarChat(app, ctx);
  registrarNotificacoes(app, ctx);
  registrarPush(app, ctx);
  registrarAjusteDeImagem(app, ctx);
  registrarPaginas(app, ctx);
  registrarAdministracao(app, ctx);
  registrarAutomacoes(app, ctx);
  registrarChamados(app, ctx);
  registrarCorporativo(app, ctx);
  registrarConhecimento(app, ctx);

  app.use((req, res) => {
    if (req.usuario) return res.status(404).renderizar("paginas/404.html", { titulo: "Não encontrado", mensagem: "Esta página não existe." });
    return res.status(404).type("text/plain").send("Não encontrado.");
  });

  // Erro inesperado: a pessoa ve uma mensagem calma; o detalhe vai para o log,
  // nunca para a tela.
  // Express identifica o tratador de erros pelos quatro argumentos.
  app.use((erro, req, res, _next) => {
    if (erro.type === "entity.too.large") return res.status(413).type("text/plain").send("Envio grande demais.");
    if (erro.status && erro.status < 500) return res.status(erro.status).type("text/plain").send("Pedido inválido.");

    registrarErroWeb(ctx.registrar, req);
    if (res.headersSent) return res.end();
    if (req.usuario && !req.query?.parcial) {
      return res.status(500).renderizar("paginas/500.html", {
        titulo: "Algo deu errado",
        mensagem: "Não consegui completar isto agora. Nada foi perdido; tente de novo em instantes.",
      });
    }
    return res.status(500).json({ ok: false, erro: "Erro interno." });
  });

  return app;
}
