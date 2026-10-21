// O Chat: a lista de conversas a esquerda, a conversa aberta a direita, e o
// campo de escrever embaixo — com figurinhas, anexos (foto, video, arquivo),
// demandas e trabalhos compartilhados e reacoes. Ler e gravar moram em
// dominio/chat.js. E uma aba em desenvolvimento (exigirAba). Quem nao entra
// numa conversa recebe 404.

import * as chat from "../../dominio/chat.js";
import * as esteira from "../../dominio/esteira.js";
import { ROTAS, url } from "../rotas.js";
import { ehChamadaDeFundo, exigirAba, exigirLogin } from "../seguranca.js";
import { apagarImagem } from "../uploads.js";
import { hojeDaEmpresa, idDe, naoEncontrado, paginaOuBloco } from "./comum.js";

export function registrarChat(app, ctx) {
  const { banco, config, hub } = ctx;
  const gravar = chat.criarGravacoesDoChat({ banco, hub });

  async function tela(req, res, conversa) {
    const lista = await chat.conversasDaConta(banco, req.usuario);
    // Duas abas, como no WhatsApp: Pessoas (os usuarios) e Grupos (as equipes e a geral).
    // Sem ?lista=, a aba e a da conversa aberta.
    let filtro = ["pessoas", "grupos"].includes(req.query.lista) ? req.query.lista : "";
    const aberta = conversa ?? lista[0] ?? null;
    // So a pagina inteira marca como lida: um bloco pedido pelo tempo real nao e leitura.
    if (aberta && !req.query.parcial) await gravar.marcarLida(req.usuario, aberta.id);
    for (const c of lista) c.online = c.outro_id ? hub.estaOnline(c.outro_id) : null;
    const contatos = await chat.contasParaConversar(banco, req.usuario);
    for (const p of contatos) p.online = hub.estaOnline(p.id);
    const atual = aberta ? lista.find((c) => c.id === aberta.id) ?? aberta : null;
    if (!filtro) filtro = atual && atual.tipo === "direta" ? "pessoas" : "grupos";
    if (atual?.tipo === "equipe") atual.membros = Number((await banco.um("SELECT COUNT(*) AS n FROM core_equipemembro WHERE equipe_id = ?", [atual.equipe_id])).n);
    return paginaOuBloco(req, res, {
      pagina: "paginas/chat.html",
      blocos: { lista: "parciais/_chat_lista.html", mensagens: "parciais/_chat_mensagens.html" },
      dados: {
        aba: "chat",
        titulo: "Chat",
        hoje: hojeDaEmpresa(config),
        erro_chat: req.query.erro ? String(req.query.erro).slice(0, 200) : null,
        subtitulo: atual ? (atual.tipo === "geral" ? "toda a empresa" : atual.tipo === "equipe" ? `a equipe ${atual.nome}` : `com ${atual.nome}`) : "conversas entre equipes e entre pessoas",
        // As abas da lista, como no WhatsApp: Tudo, Pessoas (a dois) ou Grupos (a geral e as equipes).
        filtro_lista: filtro,
        conversas: lista
          .filter((c) => (filtro === "pessoas" ? c.tipo === "direta" : c.tipo !== "direta"))
          .map((c) => ({ ...c, nao_lidas: atual && c.id === atual.id ? 0 : c.nao_lidas })),
        // Na aba Pessoas, TODOS os usuarios: quem ja tem conversa traz a previa; quem nao tem, um toque abre.
        pessoas: filtro === "pessoas" ? contatos.map((p) => ({ ...p, conversa: lista.find((c) => c.tipo === "direta" && c.outro_id === p.id) ?? null })) : [],
        atual,
        mensagens: atual ? await chat.mensagens(banco, atual.id, req.usuario) : [],
        contatos,
      },
    });
  }

  /** A conversa, se esta conta entra nela; senao ja respondeu 404. */
  async function conversaDe(req, res) {
    const id = idDe(req.params.pk);
    const conversa = id ? await chat.acessoAConversa(banco, req.usuario, id) : null;
    if (!conversa) naoEncontrado(res);
    return conversa;
  }
  const responder = (req, res, ok, id, codigoRuim = 422) => {
    if (ehChamadaDeFundo(req)) return res.status(ok ? 204 : codigoRuim).end();
    return res.redirect(url("conversa", id));
  };

  // /chat/ abre a primeira conversa (a geral): o endereco da pagina sempre diz
  // qual conversa esta aberta, e o tempo real pede os blocos desse endereco.
  app.get(ROTAS.chat, exigirAba("chat"), async (req, res) => {
    const lista = await chat.conversasDaConta(banco, req.usuario);
    const primeira = lista.find((c) => c.ultima_em) ?? lista.find((c) => c.tipo === "geral") ?? lista[0];
    if (primeira) return res.redirect(url("conversa", primeira.id));
    return tela(req, res, null);
  });

  // O balao do topo (em toda tela): quantas nao lidas e as conversas com novidade.
  app.get(ROTAS.balao_do_chat, exigirLogin, async (req, res) => {
    if (!req.veAba("chat")) return res.status(404).type("text/plain").send("Não encontrado.");
    const lista = await chat.conversasDaConta(banco, req.usuario);
    const dados = {
      conversas: lista.filter((c) => c.nao_lidas > 0 || c.ultima).slice(0, 6),
      nao_lidas: lista.reduce((n, c) => n + c.nao_lidas, 0),
    };
    return paginaOuBloco(req, res, { pagina: "parciais/_balao.html", blocos: { balao: "parciais/_balao.html" }, dados });
  });

  // As rotas fixas vem antes de "/chat/:pk/".
  app.post(ROTAS.conversar_com, exigirAba("chat"), async (req, res) => {
    const id = await gravar.abrirDireta(req.usuario, idDe(req.params.conta));
    if (!id) return naoEncontrado(res);
    hub.publicar(chat.ASSUNTO_LISTA);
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
    const { cartoes, trabalhos } = await chat.compartilhaveis(banco, req.usuario, { busca: String(req.query.q ?? "").slice(0, 60) });
    return res.json({ cartoes, trabalhos });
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
    if (arquivo === null) return ehChamadaDeFundo(req) ? res.status(403).end() : res.status(403).renderizar("erros/403.html", { titulo: "Sem permissão", mensagem: "Só quem escreveu a mensagem (ou quem administra) a apaga." });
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
    const enviou = await gravar.enviar(req.usuario, conversa, req.body.texto, { tipo });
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
    for (const a of req.anexos) {
      await gravar.enviar(req.usuario, conversa, legenda, { tipo: a.tipo, arquivo: a.arquivo, nome_arquivo: a.nome, tamanho: a.tamanho });
      legenda = "";
    }
    return responder(req, res, true, conversa.id);
  });

  /** Compartilhar uma demanda (dos seus quadros) ou um trabalho da esteira. */
  app.post(ROTAS.compartilhar_no_chat, exigirAba("chat"), async (req, res) => {
    const conversa = await conversaDe(req, res);
    if (!conversa) return;
    const tipo = req.body.tipo === "trabalho" ? "trabalho" : "cartao";
    const ref = idDe(req.body.ref);
    let pode = false;
    if (ref && tipo === "cartao") pode = await chat.podeCompartilharCartao(banco, req.usuario, ref);
    if (ref && tipo === "trabalho") pode = Boolean(await esteira.detalheDoTrabalho(banco, ref, hojeDaEmpresa(config)));
    if (!pode) return responder(req, res, false, conversa.id, 404);
    const enviou = await gravar.enviar(req.usuario, conversa, req.body.texto, { tipo, ref_id: ref });
    return responder(req, res, Boolean(enviou), conversa.id);
  });
}
