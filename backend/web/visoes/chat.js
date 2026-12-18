// O Chat: a lista de conversas a esquerda, a conversa aberta a direita, e o
// campo de escrever embaixo — com figurinhas, anexos (foto, video, arquivo),
// demandas e trabalhos compartilhados e reacoes. Ler e gravar moram em
// dominio/chat.js. E uma aba em desenvolvimento (exigirAba). Quem nao entra
// numa conversa recebe 404.

import * as chat from "../../dominio/chat.js";
import * as esteira from "../../dominio/esteira.js";
import * as grupos from "../../dominio/grupos.js";
import { fixadosSetoriais, abrirContatoSetorial, vinculoSetorial } from "../../dominio/chat-setores.js";
import { nomeSetor } from "../../dominio/corporativo.js";
import { instanteParaBanco } from "../../dominio/tempo.js";
import { ROTAS, url } from "../rotas.js";
import { ehChamadaDeFundo, exigirAba, exigirLogin } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { apagarImagem } from "../uploads.js";
import { hojeDaEmpresa, idDe, naoEncontrado, paginaOuBloco } from "./comum.js";

export function registrarChat(app, ctx) {
  const { banco, config, hub } = ctx;
  const gravar = chat.criarGravacoesDoChat({ banco, hub });
  const hoje = () => hojeDaEmpresa(config);

  /** As pessoas da empresa (contas ativas, menos a minha), cada uma com as equipes. */
  async function pessoasDaEmpresa(req) {
    const contatos = await chat.contasParaConversar(banco, req.usuario);
    const ids = contatos.map((p) => p.id);
    const equipes = ids.length
      ? await banco.consultar(
        `SELECT r.usuario_id, e.id, e.nome, e.cor FROM core_responsavel r
           JOIN core_equipemembro m ON m.pessoa_id = r.id JOIN core_equipe e ON e.id = m.equipe_id
          WHERE r.usuario_id IN (${ids.map(() => "?").join(",")}) ORDER BY e.nome`,
        ids,
      )
      : [];
    return contatos.map((p) => ({ ...p, online: hub.estaOnline(p.id), equipes: equipes.filter((e) => e.usuario_id === p.id).map((e) => ({ id: e.id, nome: e.nome, cor: e.cor })) }));
  }

  /** "visto às HH:MM" (hoje) ou "visto em DD/MM" — pela memoria do hub. */
  function vistoPorUltimo(usuarioId) {
    const quando = hub.vistoEm(usuarioId);
    if (!quando) return null;
    const texto = instanteParaBanco(quando);
    return formatarData(texto, "Y-m-d", config.fuso) === hoje() ? `visto às ${formatarData(texto, "H:i", config.fuso)}` : `visto em ${formatarData(texto, "d/m", config.fuso)}`;
  }

  /** O cabecalho da conversa aberta: subtitulo, membros, quem gerencia. */
  async function decorarAtual(req, atual) {
    if (!atual) return null;
    const pessoa = req.usuario.responsavel?.id ?? null;
    const a = { ...atual, pode_gerir: false, sou_membro: false, encerra_texto: null };
    if (a.tipo === "direta") {
      a.subtitulo = a.online ? "online" : (vistoPorUltimo(a.outro_id) ?? "offline");
    } else if (a.tipo === "equipe") {
      const contas = (await banco.consultar("SELECT r.usuario_id FROM core_equipemembro m JOIN core_responsavel r ON r.id = m.pessoa_id WHERE m.equipe_id = ?", [a.equipe_id]));
      const online = contas.filter((c) => c.usuario_id && hub.estaOnline(c.usuario_id)).length;
      a.subtitulo = `${contas.length} ${contas.length === 1 ? "pessoa" : "pessoas"} · ${online} online`;
    } else if (a.tipo === "grupo") {
      const g = await grupos.detalheDoGrupo(banco, a.id, hoje());
      a.membros = g.membros;
      a.equipes = g.equipes;
      a.setorial=await vinculoSetorial(banco,a.id);
      a.pode_gerir = !a.setorial && grupos.podeGerir(req.usuario, g);
      a.sou_membro = g.membros.some((m) => m.id === pessoa);
      a.encerra_texto = g.encerra_em ? `encerra em ${formatarData(g.encerra_em, "d/m", config.fuso)}` : null;
      const n = g.membros.length;
      a.subtitulo = a.setorial ? "Contato setorial privado · "+n+" participantes" : `${n} ${n === 1 ? "pessoa" : "pessoas"}${a.encerra_texto ? ` · ${a.encerra_texto}` : ""}${g.encerrado ? " · encerrado" : ""}`;
      if(a.setorial?.usuario_id===req.usuario.id)a.nome=nomeSetor(a.setorial.setor);
    } else {
      a.subtitulo = "toda a empresa";
    }
    return a;
  }

  /**
   * A tela do chat (26/10/2026, no jeito do WhatsApp). O painel esquerdo mostra so as
   * conversas que ja comecaram (tem mensagem) — as fixadas primeiro, depois a mais
   * recente — e a conversa aberta. A busca abre o DIRETORIO, que fica escondido
   * ate alguem digitar: Equipes (as minhas), Grupos (a geral e os ativos de que
   * faco parte) e Pessoas (todas as da empresa, por equipe; quem nao tem conversa
   * ainda abre uma ao clicar). Buscar "marketing" acha a equipe e cada pessoa
   * dela. Com `arquivados`, a lista sao as conversas que a conta arquivou e os grupos encerrados.
   */
  async function tela(req, res, conversa, { arquivados = false } = {}) {
    const dia = hoje();
    const lista = await chat.conversasDaConta(banco, req.usuario, { hoje: dia });
    const aberta = conversa ?? null;
    // So a pagina inteira marca como lida: um bloco pedido pelo tempo real nao e leitura.
    if (aberta && !req.query.parcial) await gravar.marcarLida(req.usuario, aberta.id);
    for (const c of lista) c.online = c.outro_id ? hub.estaOnline(c.outro_id) : null;
    const zerar = (c) => ({ ...c, nao_lidas: aberta && c.id === aberta.id ? 0 : c.nao_lidas, nova: aberta && c.id === aberta.id ? false : c.nova });

    const setores_fixos=arquivados?[]:await fixadosSetoriais(banco,req.usuario,lista);
    const meusSetores=new Set(setores_fixos.map(s=>s.conversa_id).filter(Boolean));
    let secoes;
    let diretorio = [];
    // As arquivadas por esta conta e os grupos encerrados: a tela Arquivados, e o
    // numero de nao lidas ao lado do link "Arquivados" na lista comum.
    const guardadas = await chat.conversasDaConta(banco, req.usuario, { hoje: dia, arquivados: true });
    const arquivados_nao_lidas = guardadas.reduce((n, c) => n + (aberta && c.id === aberta.id ? 0 : c.nao_lidas), 0);
    if (arquivados) {
      for (const c of guardadas) c.online = c.outro_id ? hub.estaOnline(c.outro_id) : null;
      secoes = [{ chave: "arquivados", nome: "Arquivados", conversas: guardadas.map(zerar), grupos_de_pessoas: [] }];
    } else {
      // A conversa aberta conta como comecada, mesmo sem mensagem (senao sumiria da lista ao abrir).
      const comecou = (c) => c.tipo === "equipe" || Boolean(c.ultima_em) || (aberta && c.id === aberta.id);
      secoes = [
        { chave: "fixadas", nome: "Fixadas", conversas: lista.filter((c) => c.fixada&&!meusSetores.has(c.id)).map(zerar), grupos_de_pessoas: [] },
        { chave: "conversas", nome: "Conversas", conversas: lista.filter((c) => !c.fixada && !meusSetores.has(c.id) && comecou(c)).map(zerar), grupos_de_pessoas: [] },
      ];
      const pessoas = await pessoasDaEmpresa(req);
      // Pessoas por equipe (a primeira equipe de cada uma; sem equipe no fim), com a conversa a dois se ja houver.
      const porEquipe = new Map();
      for (const p of pessoas) {
        const c = lista.find((x) => x.tipo === "direta" && x.outro_id === p.id) ?? null;
        const chave = p.equipes[0]?.nome ?? "";
        if (!porEquipe.has(chave)) porEquipe.set(chave, { equipe: chave, cor: p.equipes[0]?.cor ?? "", pessoas: [] });
        porEquipe.get(chave).pessoas.push({ ...p, busca: p.equipes.map((e) => e.nome).join(" "), conversa: c ? zerar(c) : null });
      }
      const gruposDePessoas = [...porEquipe.values()]
        .sort((a, b) => (a.equipe === "" ? 1 : b.equipe === "" ? -1 : a.equipe.localeCompare(b.equipe)))
        .map((g) => ({ ...g, pessoas: g.pessoas.sort((a, b) => a.nome.localeCompare(b.nome)) }));
      diretorio = [
        { chave: "equipes", nome: "Equipes", conversas: lista.filter((c) => c.tipo === "equipe").map(zerar), grupos_de_pessoas: [] },
        { chave: "grupos", nome: "Grupos", conversas: lista.filter((c) => c.tipo === "geral" || c.tipo === "grupo").map(zerar), grupos_de_pessoas: [] },
        { chave: "pessoas", nome: "Pessoas", conversas: [], grupos_de_pessoas: gruposDePessoas },
      ];
    }
    // A linha da lista (nome, foto, fixada, arquivada...) mais o que o acesso disse (encerrado).
    const daLista = aberta ? lista.find((c) => c.id === aberta.id) ?? guardadas.find((c) => c.id === aberta.id) : null;
    const atual = await decorarAtual(req, aberta ? (daLista ? { ...daLista, encerrado: aberta.encerrado } : aberta) : null);
    return paginaOuBloco(req, res, {
      pagina: "paginas/chat.html",
      blocos: { lista: "parciais/_chat_lista.html", mensagens: "parciais/_chat_mensagens.html" },
      dados: {
        aba: "chat",
        titulo: arquivados ? "Arquivados" : "Conversas",
        hoje: dia,
        erro_chat: req.query.erro ? String(req.query.erro).slice(0, 200) : null,
        subtitulo: atual ? atual.subtitulo : arquivados ? "as conversas que você arquivou e os grupos encerrados — o histórico fica" : "a comunicação da empresa inteira",
        secoes,
        setores_fixos:setores_fixos.map(s=>({...s,nao_lidas:aberta?.id===s.conversa_id?0:s.nao_lidas})),
        setores_nao_lidas:setores_fixos.reduce((n,s)=>n+(aberta?.id===s.conversa_id?0:Number(s.nao_lidas||0)),0),
        arquivados_nao_lidas,
        diretorio,
        arquivados,
        atual,
        mensagens: atual ? (await chat.mensagens(banco, atual.id, req.usuario)).map((m) => {
          const aba = m.tipo === "trabalho" ? "projetos" : ["cartao", "quadro", "lista"].includes(m.tipo) ? "demandas" : null;
          return aba && !req.veAba(aba) ? { ...m, ref: null, ref_bloqueada: true } : m;
        }) : [],
      },
    });
  }

  /** A conversa, se esta conta entra nela; senao ja respondeu 404. */
  async function conversaDe(req, res) {
    const id = idDe(req.params.pk);
    const conversa = id ? await chat.acessoAConversa(banco, req.usuario, id, hoje()) : null;
    if (!conversa) naoEncontrado(res);
    return conversa;
  }
  /** O grupo que esta conta criou e ainda integra; senao 404/403. */
  async function grupoGerido(req, res) {
    const conversa = await conversaDe(req, res);
    if (!conversa) return null;
    if (conversa.tipo !== "grupo") { naoEncontrado(res); return null; }
    if (await vinculoSetorial(banco,conversa.id)) {res.status(403).type("text/plain").send("Este contato setorial é permanente.");return null;}
    if (!grupos.podeGerir(req.usuario, conversa)) {
      if (ehChamadaDeFundo(req)) res.status(403).json({ ok: false, erro: "Só quem criou o grupo mexe nele." });
      else res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: "Só quem criou o grupo mexe nele." });
      return null;
    }
    return conversa;
  }
  const listaDeIds = (v) => [].concat(v ?? []).map((x) => idDe(x)).filter(Boolean);
  const responder = (req, res, ok, id, codigoRuim = 422) => {
    if (ehChamadaDeFundo(req)) return res.status(ok ? 204 : codigoRuim).end();
    return res.redirect(url("conversa", id));
  };

  // /chat/ abre a primeira conversa (a geral): o endereco da pagina sempre diz
  // qual conversa esta aberta, e o tempo real pede os blocos desse endereco.
  app.get(ROTAS.chat, exigirAba("chat"), async (req, res) => {
    const lista = await chat.conversasDaConta(banco, req.usuario);
    const primeira = lista.find((c) => c.ultima_em) ?? lista.find((c) => c.tipo === "geral") ?? lista[0];
    if (primeira) return res.redirect(url("conversa", primeira.id)+(req.query.erro?"?erro="+encodeURIComponent(String(req.query.erro).slice(0,200)):""));
    return tela(req, res, null);
  });

  // ------------------------------------------------------------- grupos

  /** A folha de novo grupo: nome, equipes (as minhas; todas para quem administra), pessoas, encerrar em. */
  app.route(ROTAS.criar_grupo).all(exigirAba("chat"), async (req, res) => {
    const pessoa = req.usuario.responsavel?.id ?? null;
    const minhasEquipes = pessoa ? (await banco.consultar("SELECT equipe_id FROM core_equipemembro WHERE pessoa_id = ?", [pessoa])).map((l) => l.equipe_id) : [];
    const todas = await banco.consultar("SELECT id, nome, cor FROM core_equipe ORDER BY nome");
    const equipes = todas.map((e) => ({ ...e, minha: minhasEquipes.includes(e.id), pode: minhasEquipes.includes(e.id) || req.usuario.is_superuser || (req.usuario.grupos ?? []).includes("Administracao") }));
    const pessoas = (await pessoasDaEmpresa(req)).filter((p) => p.id !== req.usuario.id);
    const pessoasPorId = await banco.consultar("SELECT id, usuario_id FROM core_responsavel WHERE usuario_id IS NOT NULL");
    const pessoaDaConta = (contaId) => pessoasPorId.find((l) => l.usuario_id === contaId)?.id ?? null;
    let erro = null;
    const dados = { nome: "", equipes: [], contas: [], encerra_em: "" };
    if (req.method === "POST") {
      dados.nome = String(req.body.nome ?? "");
      dados.equipes = listaDeIds(req.body.equipes);
      dados.contas = listaDeIds(req.body.pessoas);
      dados.encerra_em = String(req.body.encerra_em ?? "");
      const r = await grupos.criarGrupo(banco, req.usuario, {
        nome: dados.nome, equipes: dados.equipes, pessoas: dados.contas.map(pessoaDaConta).filter(Boolean), encerra_em: dados.encerra_em, hoje: hoje(),
      });
      if (r.id) {
        await chat.avisarListasDaConversa(banco, hub, r.id);
        return res.redirect(url("conversa", r.id));
      }
      erro = r.erro;
    }
    return res.renderizar("paginas/chat_grupo_novo.html", {
      aba: "chat", titulo: "Novo grupo", subtitulo: "uma conversa com quem você escolher — equipes inteiras, pessoas, ou os dois",
      equipes, pessoas, dados, erro,
    });
  });

  app.get(ROTAS.arquivados, exigirAba("chat"), (req, res) => tela(req, res, null, { arquivados: true }));

  /**
   * O perfil de uma pessoa, visto pelo chat (como no WhatsApp): foto grande (abre em
   * tela cheia), nome, cargo, biografia, e-mail, equipes, se esta online, e o botao
   * de conversar. Qualquer conta logada ve o de outra conta ativa; a propria abre
   * "Meu perfil".
   */
  app.get(ROTAS.perfil_no_chat, exigirAba("chat"), async (req, res) => {
    const id = idDe(req.params.conta);
    if (id === req.usuario.id) return res.redirect(url("perfil_proprio"));
    const perfil = id ? await chat.perfilDaConta(banco, id) : null;
    if (!perfil) return naoEncontrado(res);
    const conversa = (await chat.conversasDaConta(banco, req.usuario, { hoje: hoje() })).find((c) => c.tipo === "direta" && c.outro_id === id) ?? null;
    return res.renderizar("paginas/chat_perfil.html", {
      aba: "chat", titulo: perfil.nome, subtitulo: perfil.area || "perfil",
      perfil, online: hub.estaOnline(id), visto: vistoPorUltimo(id), conversa,
      voltar_para: conversa ? url("conversa", conversa.id) : url("chat"),
    });
  });

  /** Fixar (ou soltar) a conversa no topo da lista — so para esta conta. */
  app.post(ROTAS.fixar_conversa, exigirAba("chat"), async (req, res) => {
    const conversa = await conversaDe(req, res);
    if (!conversa) return;
    if((await vinculoSetorial(banco,conversa.id))?.usuario_id===req.usuario.id)return res.status(403).type("text/plain").send("Os setores ficam fixos.");
    const fixada = await gravar.fixar(req.usuario, conversa.id);
    if (ehChamadaDeFundo(req)) return res.status(200).json({ ok: true, fixada });
    return res.redirect(url("conversa", conversa.id));
  });

  /** Arquivar (ou desarquivar) a conversa — so para esta conta; some da lista e fica em Arquivados. */
  app.post(ROTAS.arquivar_conversa, exigirAba("chat"), async (req, res) => {
    const conversa = await conversaDe(req, res);
    if (!conversa) return;
    if((await vinculoSetorial(banco,conversa.id))?.usuario_id===req.usuario.id)return res.status(403).type("text/plain").send("Os setores ficam fixos.");
    const arquivada = await gravar.arquivar(req.usuario, conversa.id);
    if (ehChamadaDeFundo(req)) return res.status(200).json({ ok: true, arquivada });
    return res.redirect(arquivada ? url("chat") : url("conversa", conversa.id));
  });

  /** Os membros do grupo (com a equipe de cada um); quem gerencia adiciona e tira. */
  app.get(ROTAS.membros_do_grupo, exigirAba("chat"), async (req, res) => {
    const conversa = await conversaDe(req, res);
    if (!conversa) return;
    if (conversa.tipo !== "grupo") return naoEncontrado(res);
    const g = await grupos.detalheDoGrupo(banco, conversa.id, hoje());
    const dentro = new Set(g.membros.map((m) => m.id));
    const pessoasPorId = await banco.consultar("SELECT id, usuario_id FROM core_responsavel WHERE usuario_id IS NOT NULL");
    const fora = (await pessoasDaEmpresa(req)).map((p) => ({ ...p, pessoa_id: pessoasPorId.find((l) => l.usuario_id === p.id)?.id ?? null })).filter((p) => p.pessoa_id && !dentro.has(p.pessoa_id));
    return res.renderizar("paginas/chat_membros.html", {
      aba: "chat", titulo: g.nome, subtitulo: `${g.membros.length} ${g.membros.length === 1 ? "pessoa" : "pessoas"} no grupo`,
      grupo: g, pode_gerir: !await vinculoSetorial(banco,g.id)&&grupos.podeGerir(req.usuario, g), fora, minha_pessoa: req.usuario.responsavel?.id ?? null,
    });
  });

  app.post(ROTAS.adicionar_membros_do_grupo, exigirAba("chat"), async (req, res) => {
    const conversa = await grupoGerido(req, res);
    if (!conversa) return;
    const n = await grupos.adicionarPessoas(banco, conversa.id, listaDeIds(req.body.pessoas));
    if (n) { await chat.avisarListasDaConversa(banco, hub, conversa.id); hub.publicar(chat.assuntoDa(conversa.id)); }
    return res.redirect(url("membros_do_grupo", conversa.id));
  });

  app.post(ROTAS.remover_membro_do_grupo, exigirAba("chat"), async (req, res) => {
    const conversa = await grupoGerido(req, res);
    if (!conversa) return;
    const pessoaId = idDe(req.params.pessoa);
    if (!pessoaId) return naoEncontrado(res);
    const anteriores = (await chat.mencionaveisDaConversa(banco, conversa.id)).map((c) => c.id);
    await grupos.removerPessoa(banco, conversa.id, pessoaId);
    await chat.avisarListasDaConversa(banco, hub, conversa.id, anteriores);
    hub.publicar(chat.assuntoDa(conversa.id));
    return res.redirect(url("membros_do_grupo", conversa.id));
  });

  app.route(ROTAS.renomear_grupo).all(exigirAba("chat"), async (req, res) => {
    const conversa = await grupoGerido(req, res);
    if (!conversa) return;
    let erro = null;
    if (req.method === "POST") {
      if (await grupos.renomear(banco, conversa.id, req.body.nome)) {
        await chat.avisarListasDaConversa(banco, hub, conversa.id);
        hub.publicar(chat.assuntoDa(conversa.id));
        return res.redirect(url("conversa", conversa.id));
      }
      erro = `Dê um nome ao grupo (até ${grupos.NOME_MAXIMO} caracteres).`;
    }
    return res.renderizar("paginas/chat_renomear.html", { aba: "chat", titulo: "Renomear grupo", subtitulo: conversa.nome, conversa, nome: String(req.body.nome ?? conversa.nome), erro });
  });

  app.post(ROTAS.encerrar_grupo, exigirAba("chat"), async (req, res) => {
    const conversa = await grupoGerido(req, res);
    if (!conversa) return;
    await grupos.encerrar(banco, conversa.id);
    await chat.avisarListasDaConversa(banco, hub, conversa.id);
    hub.publicar(chat.assuntoDa(conversa.id));
    if (ehChamadaDeFundo(req)) return res.status(204).end();
    return res.redirect(url("chat"));
  });

  /** Sair do grupo (qualquer membro, inclusive quem esta la pela equipe). */
  app.post(ROTAS.sair_do_grupo, exigirAba("chat"), async (req, res) => {
    const conversa = await conversaDe(req, res);
    if (!conversa) return;
    const pessoa = req.usuario.responsavel?.id ?? null;
    if (conversa.tipo !== "grupo" || !pessoa) return naoEncontrado(res);
    if(await vinculoSetorial(banco,conversa.id))return res.status(403).type("text/plain").send("Este contato setorial é permanente.");
    await grupos.removerPessoa(banco, conversa.id, pessoa);
    await chat.avisarListasDaConversa(banco, hub, conversa.id, [req.usuario.id]);
    hub.publicar(chat.assuntoDa(conversa.id));
    if (ehChamadaDeFundo(req)) return res.status(204).end();
    return res.redirect(url("chat"));
  });

  // O balao do topo (em toda tela): quantas nao lidas e as conversas com novidade.
  app.get(ROTAS.balao_do_chat, exigirLogin, async (req, res) => {
    if (!req.veAba("chat")) return res.status(404).type("text/plain").send("Não encontrado.");
    const lista = await chat.conversasDaConta(banco, req.usuario);
    const setores_fixos=await fixadosSetoriais(banco,req.usuario,lista);
    const ids=new Set(setores_fixos.map(s=>s.conversa_id));
    const dados = {
      setores_fixos,
      setores_nao_lidas:setores_fixos.reduce((n,s)=>n+Number(s.nao_lidas||0),0),
      conversas: [...lista.filter(c=>c.tipo==="equipe"),...lista.filter(c=>c.tipo!=="equipe"&&!ids.has(c.id)&&(c.nao_lidas>0||c.ultima))].slice(0,30),
      nao_lidas: lista.reduce((n, c) => n + c.nao_lidas, 0),
    };
    return paginaOuBloco(req, res, { pagina: "parciais/_balao.html", blocos: { balao: "parciais/_balao.html" }, dados });
  });

  // O chat rápido usa exatamente as mesmas conversas, autorização e gravações.
  // Compatibilidade: endereço anterior não abre um diretório separado.
  app.get("/chat/setores/", exigirAba("chat"), (_req,res)=>res.redirect(303,url("chat")));
  app.post("/chat/setores/contatar/", exigirAba("chat"), async(req,res)=>{
    const r=await abrirContatoSetorial(banco,req.usuario,req.body.setor);
    if(!r.id){
      if(ehChamadaDeFundo(req))return res.status(r.status||400).json({erro:r.erro});
      return res.redirect(303,url("chat")+"?erro="+encodeURIComponent(r.erro));
    }
    // Compatibilidade com o formulário anterior: texto opcional.
    if(req.body.texto)await gravar.enviar(req.usuario,{id:r.id},req.body.texto);
    await chat.avisarListasDaConversa(banco,hub,r.id);
    if(ehChamadaDeFundo(req))return res.json({id:r.id});
    return res.redirect(303,url("conversa",r.id));
  });
  app.get("/chat/rapido/contatos/", exigirAba("chat"), async(req,res)=>{
    const contatos=await pessoasDaEmpresa(req);
    res.json({contatos});
  });
  app.post("/chat/rapido/direta/", exigirAba("chat"), async(req,res)=>{
    const id=await gravar.abrirDireta(req.usuario,idDe(req.body.conta));
    if(!id)return res.status(404).json({erro:"Contato indisponível."});
    await chat.avisarListasDaConversa(banco,hub,id);
    res.json({id});
  });
  app.get("/chat/rapido/:pk/", exigirAba("chat"), async(req,res)=>{
    const id=idDe(req.params.pk),c=id&&await chat.acessoAConversa(banco,req.usuario,id);
    if(!c)return res.status(404).json({erro:"Conversa indisponível."});
    const lista=await chat.mensagens(banco,id,req.usuario,{limite:60});
    const info=(await chat.conversasDaConta(banco,req.usuario)).find(x=>x.id===id);
    const setor=await vinculoSetorial(banco,c.id);
    res.json({nome:setor?.usuario_id===req.usuario.id?nomeSetor(setor.setor):info?.nome||c.nome||"Conversa",tipo:c.tipo,encerrado:!!c.encerrado,mensagens:lista.map(m=>({id:m.id,texto:m.texto||"",tipo:m.tipo,autor:m.autor||"Colaborador",minha:m.minha}))});
  });
  app.post("/chat/rapido/:pk/lida/", exigirAba("chat"), async(req,res)=>{
    const id=idDe(req.params.pk);
    if(!id||!await chat.acessoAConversa(banco,req.usuario,id))return res.sendStatus(404);
    await gravar.marcarLida(req.usuario,id);
    hub.publicar(chat.assuntoDaConta(req.usuario.id));
    res.sendStatus(204);
  });

  // As rotas fixas vem antes de "/chat/:pk/".
  app.post(ROTAS.conversar_com, exigirAba("chat"), async (req, res) => {
    const id = await gravar.abrirDireta(req.usuario, idDe(req.params.conta));
    if (!id) return naoEncontrado(res);
    await chat.avisarListasDaConversa(banco, hub, id);
    return res.redirect(url("conversa", id));
  });

  /** Quem pode ser mencionado com @ nesta conversa (?conversa=<id>; o seletor do campo): JSON. */
  app.get(ROTAS.contatos_do_chat, exigirAba("chat"), async (req, res) => {
    const id = idDe(req.query.conversa);
    const conversa = id ? await chat.acessoAConversa(banco, req.usuario, id) : null;
    if (!conversa) return naoEncontrado(res);
    const contas = await chat.mencionaveisDaConversa(banco, conversa.id);
    return res.json({ contatos: contas.filter((c) => c.id !== req.usuario.id).map((c) => ({ id: c.id, nome: c.nome, online: hub.estaOnline(c.id) })) });
  });

  /** O que da para compartilhar (o seletor do botao "compartilhar"): JSON. */
  app.get(ROTAS.compartilhaveis, exigirAba("chat"), async (req, res) => {
    const itens = await chat.compartilhaveis(banco, req.usuario, { busca: String(req.query.q ?? "").slice(0, 60) });
    if (!req.veAba("demandas")) { itens.quadros = []; itens.listas = []; itens.cartoes = []; }
    if (!req.veAba("projetos")) itens.trabalhos = [];
    return res.json(itens);
  });

  app.post(ROTAS.reagir_mensagem, exigirAba("chat"), async (req, res) => {
    const id = idDe(req.params.pk);
    const m = id ? await banco.um("SELECT conversa_id FROM core_mensagem WHERE id = ?", [id]) : null;
    const conversa = m ? await chat.acessoAConversa(banco, req.usuario, m.conversa_id) : null;
    if (!conversa) return naoEncontrado(res);
    const ok = await gravar.reagir(req.usuario, id, req.body.emoji);
    return responder(req, res, ok, conversa.id);
  });

  app.post(ROTAS.apagar_mensagem, exigirAba("chat"), async (req, res) => {
    const id = idDe(req.params.pk);
    const m = id ? await banco.um("SELECT conversa_id FROM core_mensagem WHERE id = ?", [id]) : null;
    const conversa = m ? await chat.acessoAConversa(banco, req.usuario, m.conversa_id) : null;
    if (!conversa) return naoEncontrado(res);
    const arquivo = await gravar.apagar(req.usuario, id);
    if (arquivo === null) return ehChamadaDeFundo(req) ? res.status(403).end() : res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: "Só quem escreveu a mensagem a apaga." });
    if (arquivo) await apagarImagem(config.pastaMidia, arquivo);
    return responder(req, res, true, conversa.id);
  });

  app.get(ROTAS.conversa, exigirAba("chat"), async (req, res) => {
    const conversa = await conversaDe(req, res);
    if (conversa) return tela(req, res, conversa);
  });

  app.post(ROTAS.enviar_mensagem, exigirAba("chat"), async (req, res) => {
    const conversa = await conversaDe(req, res);
    if (!conversa) return;
    const tipo = req.body.tipo === "figurinha" ? "figurinha" : "texto";
    // responde_a: a mensagem citada (Responder); vazio = mensagem comum.
    const respondeA = req.body.responde_a ? idDe(req.body.responde_a) : null;
    if (req.body.responde_a && !respondeA) return responder(req, res, false, conversa.id);
    const enviou = await gravar.enviar(req.usuario, conversa, req.body.texto, { tipo, responde_a: respondeA });
    return responder(req, res, Boolean(enviou), conversa.id);
  });

  /**
   * Apagar (a dois) ou limpar (geral e equipe) a conversa SO PARA MIM, como no WhatsApp.
   * GET mostra a confirmacao (o caminho sem JavaScript); POST faz.
   */
  app.route(ROTAS.apagar_conversa).all(exigirAba("chat"), async (req, res) => {
    const conversa = await conversaDe(req, res);
    if (!conversa) return;
    const nome = conversa.tipo === "direta" ? (await chat.conversasDaConta(banco, req.usuario)).find((c) => c.id === conversa.id)?.nome ?? "a conversa" : conversa.nome;
    if (req.method === "POST") {
      await gravar.apagarParaMim(req.usuario, conversa.id);
      if (ehChamadaDeFundo(req)) return res.status(204).end();
      return res.redirect(url("chat"));
    }
    return res.renderizar("paginas/confirmar_exclusao.html", {
      aba: "chat",
      titulo: conversa.tipo === "direta" ? "Apagar conversa" : "Limpar conversa",
      subtitulo: "só para você — a outra parte continua com tudo",
      objeto_texto: nome,
      descricao: conversa.tipo === "direta" ? "A conversa some da sua lista até alguém mandar mensagem nova." : "As mensagens até agora somem só para você.",
      voltar_para: url("conversa", conversa.id),
    });
  });

  /** "Estou digitando": um sinal passageiro para quem esta na conversa (nao grava nada). */
  app.post(ROTAS.digitando_no_chat, exigirAba("chat"), async (req, res) => {
    const conversa = await conversaDe(req, res);
    if (!conversa) return;
    hub.sinalizar(chat.assuntoDa(conversa.id), "digitando", { por: req.usuario.id, nome: req.usuario.nome }, { exceto: req.usuario.id });
    return res.status(204).end();
  });

  /** Foto, video ou arquivo: um anexo por mensagem; a legenda (texto) vai com o primeiro. */
  app.post(ROTAS.anexar_no_chat, exigirAba("chat"), async (req, res) => {
    const conversa = await conversaDe(req, res);
    if (!conversa) return;
    if (req.anexoRecusado || !req.anexos?.length) {
      const motivo = req.anexoRecusado ?? "Escolha pelo menos um arquivo.";
      if (ehChamadaDeFundo(req)) return res.status(422).json({ ok: false, erro: motivo });
      return res.redirect(`${url("conversa", conversa.id)}?erro=${encodeURIComponent(motivo)}`);
    }
    let legenda = String(req.body.texto ?? "");
    // Enquanto grava, a limpeza dos provisorios espera (a conexao pode cair no meio);
    // no fim, o anexo que nao virou mensagem sai do disco.
    let enviados = 0;
    req.anexosEmGravacao = true;
    try {
      for (const a of req.anexos) {
        const id = await gravar.enviar(req.usuario, conversa, legenda, { tipo: a.tipo, arquivo: a.arquivo, nome_arquivo: a.nome, tamanho: a.tamanho });
        if (!id) continue;
        a.consumido = true;
        enviados++;
        legenda = "";
      }
    } finally {
      req.anexosEmGravacao = false;
      await req.limparAnexos?.();
    }
    return responder(req, res, enviados > 0, conversa.id);
  });

  /** Compartilhar uma demanda (dos seus quadros) ou um trabalho da esteira. */
  app.post(ROTAS.compartilhar_no_chat, exigirAba("chat"), async (req, res) => {
    const conversa = await conversaDe(req, res);
    if (!conversa) return;
    const tipo = req.body.tipo || "cartao";
    if (!req.veAba(tipo === "trabalho" ? "projetos" : "demandas")) return naoEncontrado(res);
    if (!["cartao", "trabalho", "quadro", "lista"].includes(tipo)) return res.status(400).end();
    const ref = idDe(req.body.ref);
    let pode = false;
    if (ref && tipo === "cartao") pode = await chat.podeCompartilharCartao(banco, req.usuario, ref);
    if (ref && ["quadro", "lista"].includes(tipo)) pode = Boolean(await chat.acessoParaCompartilhar(banco, req.usuario, tipo, ref));
    if (ref && tipo === "trabalho") pode = Boolean(await esteira.detalheDoTrabalho(banco, ref, hojeDaEmpresa(config), await esteira.alcanceNaEsteira(banco, req.usuario)));
    if (!pode) return responder(req, res, false, conversa.id, 404);
    const editar = tipo !== "trabalho" && conversa.tipo === "direta" && req.body.ref_edicao === "1";
    if (editar && !(await chat.acessoParaCompartilhar(banco, req.usuario, tipo, ref))?.pode_editar) return res.status(403).end();
    const enviou = await gravar.enviar(req.usuario, conversa, req.body.texto, { tipo, ref_id: ref, ref_edicao: editar });
    return responder(req, res, Boolean(enviou), conversa.id);
  });
}
