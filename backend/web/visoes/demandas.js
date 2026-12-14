// A aba Demandas: os quadros de cada conta, no jeito do Trello (listas e
// cartoes de demanda ou de anotacao), compartilhaveis com quem edita e com
// quem so ve. Ler, gravar e avisar mora em dominio/quadros.js; aqui ficam as
// telas e as rotas.
//
// Quem pode o que nao vem do grupo da conta (exigirEdicao), e sim do papel dela
// no quadro (permissoes.js): por isso as rotas daqui so exigem login e conferem
// o quadro uma a uma. Quem nao esta no quadro recebe "nao encontrado" — nem a
// existencia do quadro vaza; quem so ve recebe "sem permissao" ao tentar mexer.
// Um cartao recebido na conversa individual tambem abre para leitura, sem
// autorizar o acesso ao restante do quadro (dominio/demandas-chat.js).

import { CORES_ANOTACAO, CORES_EQUIPE } from "../../dominio/modelos.js";
import { paletaDeCores } from "../../dominio/paleta.js";
import { agoraParaBanco } from "../../dominio/tempo.js";
import { colaboracaoDoCartao, contasDoCartao, etiquetasDoCartao, etiquetasParaBanco } from "../../dominio/cartoes.js";
import { contasParaConversar } from "../../dominio/chat.js";
import { rascunhoDeOrigem, extrairReferencias } from "../../dominio/integracoes-ux.js";
import { registrarColaboracao } from "./cartoes.js";
import { registrarCompartilhamentoChat } from "./compartilhamento-chat.js";
import { registrarImportacaoTrello } from "./importacao-trello.js";
import * as quadros from "../../dominio/quadros.js";
import * as repositorio from "../../dominio/repositorio.js";
import { caminhoSeguro, ROTAS, url } from "../rotas.js";
import { DEFINICOES } from "../definicoes.js";
import { Formulario } from "../formulario.js";
import { ehChamadaDeFundo, exigirLogin } from "../seguranca.js";
import { apagarImagem, conferirImagem, guardarImagem, nomeParaMostrar } from "../uploads.js";
import { destinoSeguro, hojeDaEmpresa, idDe, naoEncontrado, paginaOuBloco } from "./comum.js";
import { AVISOS_DE_IMAGEM, registrarImagens, respostaDeMover, rotasDasImagens } from "./imagens.js";

const PAPEL_EM_TEXTO = { dono: "seu quadro", editor: "compartilhado com você · pode editar", leitor: "compartilhado com você · só vê" };
const MENSAGEM = {
  editar: "Este quadro foi compartilhado com você só para ver.",
  gerir: "Só quem criou o quadro renomeia, compartilha ou apaga.",
};

export function registrarDemandas(app, ctx) {
  const { banco, config, servicos } = ctx;
  const gravar = quadros.criarGravacoesDosQuadros({ banco, hub: ctx.hub });
  const hoje = () => hojeDaEmpresa(config);

  async function capaDoQuadro(req, form, atual = "") {
    if (req.arquivoRecusado) { form.erros.capa = [req.arquivoRecusado]; return null; }
    if (!req.arquivo) return { capa: req.body["capa-limpar"] ? "" : atual, nova: false };
    const plano = conferirImagem(req.arquivo.buffer);
    if (plano.erro) { form.erros.capa = [plano.erro]; return null; }
    return { capa: await guardarImagem(config.pastaMidia, req.arquivo.buffer, plano.ext, new Date(), "fundos"), nova: true };
  }

  /**
   * Confere o acesso. `nivel`: "ver" | "editar" | "gerir". Devolve true se pode;
   * senao ja respondeu (404 para quem nao esta no quadro, 403 para quem esta mas nao pode).
   */
  function confere(req, res, acesso, nivel = "ver") {
    if (!acesso) {
      naoEncontrado(res);
      return false;
    }
    const pode = nivel === "ver" || (nivel === "editar" ? acesso.pode_editar : acesso.pode_gerir);
    if (pode) return true;
    if (ehChamadaDeFundo(req)) res.status(403).json({ ok: false, erro: MENSAGEM[nivel] });
    else res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: MENSAGEM[nivel] });
    return false;
  }

  // As telas de formulario: GET mostra, POST grava (ou mostra de novo, com os erros).
  const formEmPagina = (caminho, tratar) => app.route(caminho).get(exigirLogin, tratar).post(exigirLogin, tratar);
  const formulario = (res, dados) => res.renderizar("paginas/formulario.html", { aba: "demandas", ...dados });

  /** A tela de "tem certeza?" das exclusoes. */
  const confirmar = (res, { titulo, objeto, descricao, voltar }) =>
    res.renderizar("paginas/confirmar_exclusao.html", {
      aba: "demandas", titulo, subtitulo: "confirme antes — não dá para desfazer",
      objeto_texto: objeto, descricao, voltar_para: voltar,
    });

  /** Para onde voltar de um POST sem pagina propria: a tela de onde veio, se for deste site. */
  function deOndeVeio(req, padrao) {
    try {
      const origem = new URL(req.headers.referer ?? "");
      if (origem.host === req.headers.host) return caminhoSeguro(origem.pathname + origem.search, padrao);
    } catch {
      /* sem referer valido */
    }
    return padrao;
  }

  async function apagarArquivos(arquivos) {
    for (const arquivo of arquivos) await apagarImagem(config.pastaMidia, arquivo);
  }

  // ----------------------------------------------------------- os quadros

  registrarImportacaoTrello(app, ctx);
  registrarColaboracao(app, ctx, { gravar, confere });
  registrarCompartilhamentoChat(app, ctx);

  app.get(ROTAS.demandas, exigirLogin, async (req, res) =>
    paginaOuBloco(req, res, {
      pagina: "paginas/quadros.html",
      blocos: { principal: "parciais/_quadros.html" },
      dados: {
        aba: "demandas",
        titulo: "Demandas",
        subtitulo: "seus quadros de demandas e anotações, e os que compartilharam com você",
        ...(await quadros.quadrosDaConta(banco, req.usuario, hoje())),
        recebidas_chat: await quadros.demandasRecebidasNoChat(banco, req.usuario, hoje()),
        listas_compartilhadas: await quadros.listasCompartilhadas(banco, req.usuario),
        // As cores que o botao direito oferece nos quadros da pessoa (menu-quadro.js).
        cores_do_quadro: (await paletaDeCores(banco, CORES_EQUIPE)).map(([valor, rotulo]) => ({ valor, rotulo })),
      },
    }));

  app.post(ROTAS.ordenar_quadros, exigirLogin, async (req, res) => {
    const id = idDe(req.body.quadro);
    const ordem = typeof req.body.ordem === "string" ? req.body.ordem.split(",").map(idDe) : [];
    if (!id || !ordem.length || ordem.some((n) => n === null) || !["meus", "compartilhados"].includes(req.body.grupo)) return res.status(400).end();
    let antes = req.body.antes === "" ? null : idDe(req.body.antes);
    if (req.body.direcao) {
      const i = ordem.indexOf(id);
      if (req.body.direcao === "subir" && i > 0) antes = ordem[i - 1];
      else if (req.body.direcao === "descer" && i >= 0 && i < ordem.length - 1) antes = ordem[i + 2] ?? null;
      else return respostaDeMover(req, res, false, url("demandas"));
    } else if (req.body.antes !== "" && antes === null) return res.status(400).end();
    const ok = await gravar.ordenarQuadros(req.usuario, req.body.grupo, id, antes, ordem);
    return respostaDeMover(req, res, ok, url("demandas"));
  });

  // "novo" antes de "/demandas/:pk/": senao seria lido como o numero de um quadro.
  formEmPagina(ROTAS.criar_quadro, async (req, res) => {
    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICOES.quadro, { dados: enviado ? { ...req.body, cor: req.body.cor || "azul" } : null, usuario: req.usuario });
    await form.carregar();
    if (enviado && (await form.validar())) {
      const plano = await capaDoQuadro(req, form);
      if (plano) {
        try {
          const id = await gravar.criarQuadro(req.usuario, form.valores.nome, { ...form.valores, capa: plano.capa, modelo: req.body.modelo });
          return res.redirect(url("quadro", id));
        } catch (erro) { if (plano.nova) await apagarImagem(config.pastaMidia, plano.capa); throw erro; }
      }
    }
    return formulario(res, {
      titulo: "Novo quadro",
      subtitulo: "Escolha um modelo de listas para começar. Você pode personalizar depois.",
      modelos_quadro: [{id:"padrao",nome:"Kanban padrão"},{id:"projeto",nome:"Gestão de projetos"},{id:"atendimento",nome:"Atendimento"},{id:"editorial",nome:"Editorial"}],
      modelo_quadro: enviado ? req.body.modelo : "padrao",
      form, campos: form.campos(), voltar_para: url("demandas"),
    });
  });

  // ------------------------------------------------------------- cartoes
  //
  // As rotas fixas ("cartoes/novo", "listas/...") vem antes de "/demandas/:pk/".

  /** O formulario do cartao do tipo certo, com as listas que a pessoa pode escolher. */
  // Com a lista ja decidida (veio do quadro), o seletor some: o campo vai fixo, so com o
  // nome "Quadro · Lista" (16/11/2026, pedido dos usuarios). Do "Nova demanda" geral, sem
  // quadro de origem, o seletor continua, porque ai ele e necessario.
  function definicaoDoCartao(tipo, opcoes, fixa = false) {
    const base = tipo === "separador" ? DEFINICOES.cartao_separador : tipo === "anotacao" ? DEFINICOES.cartao_anotacao : DEFINICOES.cartao_demanda;
    return { ...base, campos: base.campos.map((c) => (c.nome === "lista" ? { ...c, opcoes, fixo: fixa } : c)) };
  }

  formEmPagina(ROTAS.criar_cartao, async (req, res) => {
    const tipo = ["anotacao", "separador"].includes(req.query.tipo) ? req.query.tipo : "demanda";
    const opcoes = await quadros.listasOndeEscrever(banco, req.usuario);
    // Sem quadro nenhum ainda: o primeiro passo e criar um.
    if (!opcoes.length) return res.redirect(url("criar_quadro"));

    const enviado = req.method === "POST";
    // A lista ja escolhida: a do "+ Demanda" da lista, ou a primeira do quadro de
    // onde a pessoa veio (o "Nova demanda" do topo, aberto de dentro de um quadro).
    const pedida = String(req.query.lista ?? "");
    const doQuadro = /^\/demandas\/(\d+)\/$/.exec(res.locals.proximo ?? "")?.[1];
    const lista = opcoes.find(([v]) => v === pedida)?.[0]
      ?? opcoes.find((o) => String(o[2]) === doQuadro)?.[0]
      ?? (opcoes.length === 1 ? opcoes[0][0] : null);
    // Fixa so quando a propria lista foi pedida (o "+ Demanda" da coluna): do topo do
    // quadro ainda da para escolher a coluna.
    const listaFixa = Boolean(lista) && opcoes.some(([v]) => v === pedida);
    const origem=!enviado&&req.query.origem?await rascunhoDeOrigem(banco,req):null;
    if(!enviado&&req.query.origem&&!origem)return naoEncontrado(res);
    const form = new Formulario(banco, definicaoDoCartao(tipo, opcoes, listaFixa), {
      dados: enviado ? { tipo_demanda: "geral", ...req.body, cor: req.body.cor || "amarelo" } : null,
      usuario: req.usuario,
      iniciais: { ...(lista ? { lista } : {}), ...(origem||{}) },
    });
    await form.carregar();

    if (enviado && (await form.validar())) {
      // A imagem de capa e opcional; so vai para o disco depois de o resto estar certo.
      let plano = null;
      if (req.arquivoRecusado) form.erros.imagem = [req.arquivoRecusado];
      else if (req.arquivo) {
        const c = conferirImagem(req.arquivo.buffer);
        if (c.erro) form.erros.imagem = [c.erro];
        else plano = { ...c, buffer: req.arquivo.buffer, nome: nomeParaMostrar(req.arquivo.nome) };
      }
      const acesso = await quadros.acessoPelaLista(banco, req.usuario, Number(form.valores.lista));
      if (!form.temErros && acesso?.pode_editar) {
        const id = await gravar.criarCartao({ ...form.valores, etiquetas: etiquetasParaBanco(form.valores.etiquetas), lista: acesso.lista.id, tipo }, req.usuario);
        if (plano) {
          const arquivo = await guardarImagem(config.pastaMidia, plano.buffer, plano.ext, new Date(), "quadros");
          await servicos.anexarImagens("cartao", id, req.usuario.id, [{ arquivo, nome: plano.nome }]);
          await gravar.avisar(acesso.quadro.id, { cartaoId: id });
        }
        return res.redirect(destinoSeguro(req, acesso.lista_restrita ? url("lista_detalhe", acesso.lista.id) : url("quadro", acesso.quadro.id)));
      }
    }

    return formulario(res, {
      titulo: tipo === "separador" ? "Novo separador" : tipo === "anotacao" ? "Nova anotação" : "Nova demanda",
      subtitulo: req.query.origem ? "Revise a referência e descreva a ação. O quadro escolhido define quem verá o conteúdo." : tipo === "anotacao" ? "um post-it no quadro" : "um cartão novo no quadro",
      form, campos: form.campos(), voltar_para: destinoSeguro(req, url("demandas")),
    });
  });

  app.get(ROTAS.cartao_detalhe, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoPeloCartao(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso)) return;
    const cartao = await quadros.detalheDoCartao(banco, id, hoje());
    const quadroIntegral=cartao.demanda&&!acesso.recebido_no_chat&&!acesso.lista_restrita?await quadros.acessoAoQuadro(banco,req.usuario,acesso.quadro.id):null;
    const dependencias=quadroIntegral?await banco.consultar("SELECT c.id,c.titulo,c.concluida,c.arquivado FROM core_cartao_dependencia d JOIN core_cartao c ON c.id=d.requisito_id JOIN core_lista l ON l.id=c.lista_id WHERE d.cartao_id=? AND l.quadro_id=? ORDER BY c.titulo,c.id",[id,acesso.quadro.id]):[];
    const candidatos_dependencia=quadroIntegral?.pode_editar&&!cartao.arquivado?(await banco.consultar("SELECT c.id,c.titulo FROM core_cartao c JOIN core_lista l ON l.id=c.lista_id WHERE l.quadro_id=? AND c.id<>? AND c.tipo='demanda' AND c.arquivado=0 AND l.arquivada=0 ORDER BY c.titulo,c.id LIMIT 200",[acesso.quadro.id,id])).filter(c=>!dependencias.some(d=>d.id===c.id)):[];

    return paginaOuBloco(req, res, {
      pagina: "paginas/cartao_detalhe.html",
      blocos: { corpo: "parciais/_cartao_corpo.html", ficha: "parciais/_cartao_ficha.html" },
      dados: {
        aba: "demandas",
        titulo: cartao.titulo,
        subtitulo: `${cartao.tipo_rotulo.toLowerCase()}${cartao.demanda && cartao.tipo_demanda !== "geral" ? ` · ${cartao.tipo_demanda_rotulo}` : ""} · ${acesso.quadro.nome} · ${cartao.lista_nome}`,
        cartao,
        dependencias,candidatos_dependencia,pode_dependencias:Boolean(quadroIntegral),pode_editar_dependencias:Boolean(quadroIntegral?.pode_editar&&!cartao.arquivado),
        referencias: extrairReferencias(cartao.texto),
        quadro: acesso.quadro,
        recebido_no_chat: acesso.recebido_no_chat ?? false,
        lista_restrita: acesso.lista_restrita,
        lista_id: acesso.lista.id,
        quadro_compartilhado: Boolean(await banco.um("SELECT 1 AS sim FROM core_quadromembro WHERE quadro_id = ?", [acesso.quadro.id])),
        pode_mexer: acesso.pode_editar,
        pode_excluir: acesso.pode_editar && !acesso.recebido_no_chat,
        pode_gerir: acesso.pode_gerir,
        ...(await colaboracaoDoCartao(banco, id)),
        contatos_chat: req.veAba("chat") ? await contasParaConversar(banco, req.usuario) : [],
        contas_cartao: await contasDoCartao(banco, id),
        erro_cartao: req.query.erro ? String(req.query.erro).slice(0, 200) : "",
        anexos: await quadros.anexosDoCartao(banco, cartao),
        aviso_imagens: AVISOS_DE_IMAGEM[req.query.imagens] ?? null,
        imagens: { ...rotasDasImagens(IMAGENS_DO_CARTAO, id), pode_editar: acesso.pode_editar },
      },
    });
  });

  formEmPagina(ROTAS.editar_cartao, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoPeloCartao(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "editar")) return;

    // Trocar de lista pelo formulario (o caminho de quem nao arrasta), so dentro do mesmo quadro.
    const restrito = acesso.recebido_no_chat || acesso.lista_restrita;
    const opcoes = (await banco.consultar(restrito ? "SELECT id, nome FROM core_lista WHERE id = ?" : "SELECT id, nome FROM core_lista WHERE quadro_id = ? ORDER BY posicao, id", [restrito ? acesso.lista.id : acesso.quadro.id]))
      .map((l) => [String(l.id), l.nome]);
    let instancia = await repositorio.obter(banco, "cartao", id);
    const etiquetasOriginais = instancia.etiquetas;
    instancia = { ...instancia, etiquetas: etiquetasDoCartao(instancia.etiquetas).map((e) => e.nome).join(", ") };
    const enviado = req.method === "POST";
    const form = new Formulario(banco, definicaoDoCartao(instancia.tipo, opcoes), {
      dados: enviado ? { tipo_demanda: instancia.tipo_demanda, ...req.body, cor: req.body.cor || instancia.cor } : null, instancia, usuario: req.usuario,
    });
    await form.carregar();

    let conflitou = false;
    if (enviado && (await form.validar())) {
      const etiquetas = form.valores.etiquetas === instancia.etiquetas ? etiquetasOriginais : etiquetasParaBanco(form.valores.etiquetas);
      const r = await gravar.atualizarCartao(id, { ...form.valores, etiquetas, lista: Number(form.valores.lista) }, req.body.versao || null);
      if (r.ok) return res.redirect(destinoSeguro(req, url("cartao_detalhe", id)));
      if (r.inexistente) return naoEncontrado(res, "Este cartão foi apagado enquanto você editava.");
      conflitou = true;
      instancia = (await repositorio.obter(banco, "cartao", id)) ?? instancia;
      form.instancia = instancia;
    }

    return formulario(res, {
      titulo: instancia.tipo === "separador" ? "Editar separador" : instancia.tipo === "anotacao" ? "Editar anotação" : "Editar demanda",
      subtitulo: instancia.titulo,
      form, campos: form.campos(), objeto: instancia, versao: instancia.atualizado_em, conflitou,
      url_excluir: acesso.recebido_no_chat ? null : url("excluir_cartao", id),
      voltar_para: destinoSeguro(req, url("cartao_detalhe", id)),
    });
  });

  formEmPagina(ROTAS.excluir_cartao, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoPeloCartao(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "editar")) return;
    if (acesso.recebido_no_chat) return res.status(403).type("text/plain").send("Só quem edita o quadro pode excluir este cartão.");
    if (req.method === "POST") {
      await apagarArquivos(await gravar.excluirCartao(id));
      return res.redirect(acesso.lista_restrita ? url("lista_detalhe", acesso.lista.id) : url("quadro", acesso.quadro.id));
    }
    return confirmar(res, {
      titulo: acesso.cartao.tipo === "anotacao" ? "Excluir anotação" : "Excluir demanda",
      objeto: acesso.cartao.titulo,
      descricao: `no quadro ${acesso.quadro.nome} — as imagens do cartão vão junto`,
      voltar: url("cartao_detalhe", id),
    });
  });

  /** Arrastar o cartao: outra lista (do mesmo quadro) e/ou outra posicao. */
  app.post(ROTAS.mover_cartao, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoPeloCartao(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "editar")) return;
    const destino = await quadros.acessoPelaLista(banco, req.usuario, idDe(req.body.lista));
    if (acesso.recebido_no_chat || !destino?.pode_editar || destino.quadro.id !== acesso.quadro.id) return naoEncontrado(res);

    const de = idDe(req.body.de) ?? acesso.cartao.lista_id;
    const moveu = await gravar.moverCartao(id, de, destino.lista.id, idDe(req.body.antes));
    return respostaDeMover(req, res, moveu, url("quadro", acesso.quadro.id));
  });

  /** O "feito" da demanda, direto no cartao do quadro. */
  app.post(ROTAS.concluir_cartao, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoPeloCartao(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "editar")) return;
    // Quem so recebeu o cartao pelo chat, ou so edita uma lista compartilhada, nao move
    // cartoes do quadro: conclui no lugar (levar para "Feito" tiraria o cartao da lista
    // dessa pessoa, para uma lista que ela nao ve).
    const ok = await gravar.alternarConcluida(id, { mover: !acesso.recebido_no_chat && !acesso.lista_restrita });
    if (req.get("X-Requested-With") === "fetch") return res.status(ok ? 204 : 409).end();
    const volta = acesso.recebido_no_chat ? url("cartao_detalhe", id) : acesso.lista_restrita ? url("lista_detalhe", acesso.lista.id) : url("quadro", acesso.quadro.id);
    return res.redirect(deOndeVeio(req, volta));
  });

  // As imagens do cartao: as mesmas tres rotas da agenda (imagens.js), com a
  // regra do quadro no lugar da regra do grupo.
  const IMAGENS_DO_CARTAO = {
    chave: "cartao",
    pasta: "quadros",
    rotas: { anexar: "anexar_imagens_cartao", capa: "capa_imagem_cartao", excluir: "excluir_imagem_cartao" },
    detalhe: (id) => url("cartao_detalhe", id),
    // A regra do quadro no lugar da do grupo: 404 para quem nao esta nele, 403 para quem so ve.
    async exigir(req, res, next) {
      if (!req.usuario) return exigirLogin(req, res, next);
      const id = idDe(req.params.pk);
      const acesso = id ? await quadros.acessoPeloCartao(banco, req.usuario, id) : null;
      if (confere(req, res, acesso, "editar")) return next();
    },
    // A capa aparece no cartao do quadro: o quadro tambem precisa saber.
    async depois(id) {
      const linha = await banco.um("SELECT l.quadro_id FROM core_cartao c JOIN core_lista l ON l.id = c.lista_id WHERE c.id = ?", [id]);
      if (linha) await gravar.avisar(linha.quadro_id, { cartaoId: id });
    },
  };
  registrarImagens(app, ctx, IMAGENS_DO_CARTAO);

  // -------------------------------------------------------------- listas

  formEmPagina(ROTAS.editar_lista, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoPelaLista(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "editar")) return;
    if (acesso.lista_restrita) return res.status(403).end();

    let instancia = acesso.lista;
    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICOES.lista, { dados: enviado ? { ...req.body, cor: req.body.cor || instancia.cor || "cinza" } : null, instancia, usuario: req.usuario });
    await form.carregar();
    let conflitou = false;
    if (enviado && (await form.validar())) {
      const r = await gravar.renomearLista(id, form.valores.nome, req.body.versao || null, form.valores.cor);
      if (r.ok) return res.redirect(acesso.lista_restrita ? url("lista_detalhe", id) : url("quadro", acesso.quadro.id));
      if (r.inexistente) return naoEncontrado(res, "Esta lista foi apagada enquanto você editava.");
      conflitou = true;
      instancia = (await repositorio.obter(banco, "lista", id)) ?? instancia;
      form.instancia = instancia;
    }
    return formulario(res, {
      titulo: "Renomear lista", subtitulo: `no quadro ${acesso.quadro.nome}`,
      form, campos: form.campos(), objeto: instancia, versao: instancia.atualizado_em, conflitou,
      url_excluir: url("excluir_lista", id), voltar_para: url("quadro", acesso.quadro.id),
    });
  });

  formEmPagina(ROTAS.excluir_lista, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoPelaLista(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "editar")) return;
    if (acesso.lista_restrita) return res.status(403).end();
    if (req.method === "POST") {
      await apagarArquivos(await gravar.excluirLista(id));
      return res.redirect(acesso.lista_restrita ? url("demandas") : url("quadro", acesso.quadro.id));
    }
    const n = Number((await banco.um("SELECT COUNT(*) AS n FROM core_cartao WHERE lista_id = ?", [id])).n);
    return confirmar(res, {
      titulo: "Excluir lista",
      objeto: acesso.lista.nome,
      descricao: n ? `${n} ${n === 1 ? "cartão vai" : "cartões vão"} junto, com as imagens` : "a lista está vazia",
      voltar: url("quadro", acesso.quadro.id),
    });
  });

  app.post(ROTAS.mover_lista, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoPelaLista(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "editar")) return;
    if (acesso.lista_restrita) return res.status(403).end();
    let destino = String(req.body.direcao ?? "");
    if (Object.hasOwn(req.body, "antes")) {
      const antes = req.body.antes === "" ? null : idDe(req.body.antes);
      const ordem = typeof req.body.ordem === "string" ? req.body.ordem.split(",").map(idDe) : [];
      if ((req.body.antes !== "" && antes === null) || !ordem.length || ordem.some((id) => id === null) ||
          !["0", "1"].includes(req.body.arquivadas)) return res.status(400).end();
      destino = { antes, ordem, incluirArquivadas: req.body.arquivadas === "1" };
    }
    const moveu = await gravar.moverLista(id, destino);
    return respostaDeMover(req, res, moveu, url("quadro", acesso.quadro.id));
  });

  // ------------------------------------------------------------- um quadro

  async function telaDoQuadro(req, res, acesso, listaUnica = null) {
    const id = acesso.quadro.id;
    const busca = String(req.query.q ?? "").trim().slice(0, 100);
    const estado = ["abertas", "concluidas", "arquivados"].includes(req.query.estado) ? req.query.estado : "todos";
    const etiqueta = String(req.query.etiqueta ?? "").slice(0, 40);
    const pessoa = idDe(req.query.pessoa);
    const prioridade=["alta","media","baixa"].includes(req.query.prioridade)?req.query.prioridade:"";
    const visualizacao=["lista","calendario"].includes(req.query.ver)?req.query.ver:"kanban";
    const mesPedido=typeof req.query.mes==="string"?req.query.mes:"";
    const mes=/^(?:19\d{2}|[2-8]\d{3}|9\d{2}[0-7])-(?:0[1-9]|1[0-2])$/.test(mesPedido)?mesPedido:hoje().slice(0,7);
    const todas = await quadros.listasDoQuadro(banco, id, hoje(), { incluirArquivadas: estado === "arquivados" || Boolean(listaUnica), listaId: listaUnica });
    const etiquetas = [...new Set(todas.flatMap((l) => l.cartoes.flatMap((c) => c.etiquetas_lista.map((e) => e.nome))))].sort();
    const listas = todas.map((l) => ({ ...l, cartoes: l.cartoes.filter((c) => {
      if (estado === "arquivados" ? !c.arquivado && !l.arquivada : c.arquivado) return false;
      if (busca && !`${c.titulo} ${c.texto}`.toLocaleLowerCase("pt-BR").includes(busca.toLocaleLowerCase("pt-BR"))) return false;
      if (estado === "abertas" && (c.concluida || !c.demanda)) return false;
      if (estado === "concluidas" && !c.concluida) return false;
      if (etiqueta && !c.etiquetas_lista.some((e) => e.nome === etiqueta)) return false;
      if(prioridade&&(!c.demanda||c.prioridade!==prioridade))return false;
      return !pessoa || c.responsavel_id === pessoa;
    }) }));
    const itens=listas.flatMap(l=>l.cartoes.filter(c=>c.tipo!=="separador").map(c=>({...c,lista_nome:l.nome})));
    const demandas=itens.filter(c=>c.demanda);
    const [ano,numeroMes]=mes.split("-").map(Number);
    const diaInicial=new Date(Date.UTC(ano,numeroMes-1,1));
    const formatarMes=d=>d.toISOString().slice(0,7);
    const deslocamento=(diaInicial.getUTCDay()+6)%7;
    const diasNoMes=new Date(Date.UTC(ano,numeroMes,0)).getUTCDate();
    const dias=Array.from({length:Math.ceil((deslocamento+diasNoMes)/7)*7},(_,i)=>{
      const data=new Date(Date.UTC(ano,numeroMes-1,i-deslocamento+1)).toISOString().slice(0,10);
      return {data,dia:Number(data.slice(8)),deste_mes:data.startsWith(mes),itens:data.startsWith(mes)?demandas.filter(c=>c.prazo===data):[]};
    });
    const calendario={mes,rotulo:new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric",timeZone:"UTC"}).format(diaInicial),anterior:formatarMes(new Date(Date.UTC(ano,numeroMes-2,1))),proximo:formatarMes(new Date(Date.UTC(ano,numeroMes,1))),dias,sem_prazo:demandas.filter(c=>!c.prazo)};
    const pessoasFiltro=listaUnica?[...new Map(todas.flatMap(l=>l.cartoes).filter(c=>c.responsavel_id&&c.responsavel_nome).map(c=>[c.responsavel_id,{id:c.responsavel_id,nome:c.responsavel_nome}])).values()]:await quadros.pessoasDoQuadro(banco,acesso.quadro);
    res.set("Cache-Control","private, no-store");
    return paginaOuBloco(req, res, {
      pagina: "paginas/quadro.html",
      blocos: { principal: "parciais/_quadro.html", pessoas: "parciais/_quadro_pessoas.html" },
      dados: {
        aba: "demandas",
        titulo: listaUnica ? acesso.lista.nome : acesso.quadro.nome,
        subtitulo: PAPEL_EM_TEXTO[acesso.papel],
        quadro: listaUnica ? { id, nome: acesso.quadro.nome, cor: acesso.quadro.cor } : acesso.quadro,
        papel: acesso.papel,
        pode_mexer: acesso.pode_editar,
        pode_gerir: acesso.pode_gerir,
        lista_restrita: Boolean(listaUnica),
        lista_id: listaUnica,
        assunto_quadro: listaUnica ? `lista:${listaUnica}` : `quadro:${id}`,
        pode_enviar_chat: req.veAba("chat") && acesso.pode_gerir,
        listas,
        filtros: { busca, estado, etiqueta, pessoa, prioridade },
        visualizacao,itens,calendario,pessoas_filtro:pessoasFiltro,
        etiquetas,
        total_visiveis: listas.reduce((n, l) => n + l.cartoes.filter((c) => c.tipo !== "separador").length, 0),
        importacao: listaUnica ? null : await banco.um("SELECT id FROM core_importacaotrello WHERE quadro_id = ?", [id]),
        importado: req.query.importado,
        pessoas: listaUnica ? [] : pessoasFiltro,
        cores: CORES_ANOTACAO,
        // As cores do botao direito do cartao: as fixas e as criadas na paleta.
        cores_do_menu: acesso.pode_editar ? (await paletaDeCores(banco, CORES_ANOTACAO)).map(([valor, rotulo]) => ({ valor, rotulo })) : [],
      },
    });
  }
  app.get(ROTAS.quadro, exigirLogin, async (req, res) => {
    const acesso = await quadros.acessoAoQuadro(banco, req.usuario, idDe(req.params.pk));
    if (confere(req, res, acesso)) return telaDoQuadro(req, res, acesso);
  });
  app.get(ROTAS.lista_detalhe, exigirLogin, async (req, res) => {
    const acesso = await quadros.acessoPelaLista(banco, req.usuario, idDe(req.params.pk));
    if (confere(req, res, acesso)) return telaDoQuadro(req, res, acesso, acesso.lista.id);
  });

  formEmPagina(ROTAS.editar_quadro, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoAoQuadro(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "gerir")) return;

    let instancia = acesso.quadro;
    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICOES.quadro, { dados: enviado ? { ...req.body, cor: req.body.cor || instancia.cor || "azul" } : null, instancia, usuario: req.usuario });
    await form.carregar();
    let conflitou = false;
    if (enviado && (await form.validar())) {
      const plano = await capaDoQuadro(req, form, instancia.capa);
      if (plano) {
        try {
          const r = await gravar.renomearQuadro(id, form.valores.nome, req.body.versao || null, { descricao: form.valores.descricao, cor: form.valores.cor, capa: plano.capa });
          if (r.ok) {
            if (instancia.capa && instancia.capa !== plano.capa) await apagarImagem(config.pastaMidia, instancia.capa);
            return res.redirect(url("quadro", id));
          }
          if (plano.nova) await apagarImagem(config.pastaMidia, plano.capa);
          if (r.inexistente) return naoEncontrado(res, "Este quadro foi apagado enquanto você editava.");
          conflitou = true;
          instancia = (await repositorio.obter(banco, "quadro", id)) ?? instancia;
          form.instancia = instancia;
        } catch (erro) { if (plano.nova) await apagarImagem(config.pastaMidia, plano.capa); throw erro; }
      }
    }
    return formulario(res, {
      titulo: "Personalizar quadro", subtitulo: instancia.nome,
      form, campos: form.campos(), objeto: instancia, versao: instancia.atualizado_em, conflitou,
      url_excluir: url("excluir_quadro", id), voltar_para: url("quadro", id),
    });
  });

  // Trocar a cor do quadro sem abrir o formulario (o botao direito na lista de
  // quadros). So o dono, e so cor que existe: as fixas e as criadas na paleta.
  app.post(ROTAS.cor_quadro, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoAoQuadro(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "gerir")) return;
    const cor = String(req.body.cor ?? "");
    const validas = (await paletaDeCores(banco, CORES_EQUIPE)).map(([valor]) => valor);
    if (!validas.includes(cor)) return ehChamadaDeFundo(req) ? res.status(422).end() : res.redirect(url("demandas"));
    await gravar.colorirQuadro(id, cor);
    return ehChamadaDeFundo(req) ? res.status(204).end() : res.redirect(url("demandas"));
  });

  /**
   * Apagar o quadro e para sempre e leva tudo, inclusive para quem o tinha
   * compartilhado: por isso a pessoa digita o nome do quadro para confirmar
   * (um clique distraido nao basta).
   */
  formEmPagina(ROTAS.excluir_quadro, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoAoQuadro(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "gerir")) return;

    const nome = acesso.quadro.nome;
    const digitado = String(req.body?.confirmacao ?? "");
    if (req.method === "POST" && digitado.trim() === nome.trim()) {
      await apagarArquivos(await gravar.excluirQuadro(id));
      return res.redirect(url("demandas"));
    }

    const contar = async (sql) => Number((await banco.um(sql, [id])).n);
    return res.renderizar("paginas/excluir_quadro.html", {
      aba: "demandas",
      titulo: "Excluir quadro",
      subtitulo: "confirme antes — não dá para desfazer",
      quadro: acesso.quadro,
      n_listas: await contar("SELECT COUNT(*) AS n FROM core_lista WHERE quadro_id = ?"),
      n_cartoes: await contar("SELECT COUNT(*) AS n FROM core_cartao c JOIN core_lista l ON l.id = c.lista_id WHERE l.quadro_id = ?"),
      n_membros: await contar("SELECT COUNT(*) AS n FROM core_quadromembro WHERE quadro_id = ?"),
      digitado: req.method === "POST" ? digitado : "",
      errou: req.method === "POST",
    });
  });

  // -------------------------------------------------------- compartilhar

  formEmPagina(ROTAS.compartilhar_quadro, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoAoQuadro(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "gerir")) return;

    const pessoas = await quadros.pessoasDoQuadro(banco, acesso.quadro);
    const novas = await quadros.contasParaChamar(banco, acesso.quadro);
    const equipes = await quadros.equipesParaCompartilhar(banco, req.usuario.id);
    const enviado = req.method === "POST";
    const paraEquipe = enviado && req.body.destino === "equipe";
    const formEquipe = new Formulario(banco, {
      campos: [
        { nome: "equipe", tipo: "escolha", rotulo: "Sua equipe", opcoes: equipes.map((e) => [String(e.id), `${e.nome} · ${e.total} ${e.total === 1 ? "pessoa com conta ativa" : "pessoas com conta ativa"}`]) },
        { ...DEFINICOES.membro.campos.find((c) => c.nome === "papel"), rotulo: "Permissão para a equipe" },
      ], vazio: { equipe: "Escolha uma das suas equipes" },
    }, { dados: paraEquipe ? req.body : null, iniciais: equipes.length === 1 ? { equipe: String(equipes[0].id) } : {} });
    if (paraEquipe && (await formEquipe.validar())) {
      const r = await gravar.compartilharComEquipe(id, req.usuario, Number(formEquipe.valores.equipe), formEquipe.valores.papel === "editor");
      if (r.ok) return res.redirect(`${url("compartilhar_quadro", id)}?equipe=${r.equipe}`);
      formEquipe.erroGeral(r.vazia ? "Esta equipe ainda não tem outras pessoas com conta ativa." : "Sua equipe mudou. Confira a equipe vinculada à sua conta e tente novamente.");
    }
    // Chamar alguem novo ou trocar o papel de quem ja esta: o mesmo formulario.
    const escolhiveis = [
      ...novas.map((o) => [o.valor, o.rotulo]),
      ...pessoas.filter((p) => p.papel !== "dono").map((p) => [String(p.id), p.nome]),
    ];
    const definicao = {
      ...DEFINICOES.membro,
      campos: DEFINICOES.membro.campos.map((c) => (c.nome === "conta" ? { ...c, opcoes: escolhiveis } : c)),
    };
    const form = new Formulario(banco, definicao, { dados: enviado && !paraEquipe ? req.body : null, usuario: req.usuario });
    if (enviado && !paraEquipe && (await form.validar())) {
      await gravar.definirMembro(id, Number(form.valores.conta), form.valores.papel === "editor");
      return res.redirect(url("compartilhar_quadro", id));
    }

    return res.renderizar("paginas/compartilhar.html", {
      aba: "demandas",
      titulo: "Compartilhar quadro",
      subtitulo: acesso.quadro.nome,
      quadro: acesso.quadro,
      pessoas,
      equipes,
      campos_equipe: formEquipe.campos().map((c) => ({ ...c, id: `id_equipe_${c.nome}` })),
      erros_equipe: formEquipe.errosGerais,
      equipe_compartilhada: equipes.find((e) => String(e.id) === String(req.query.equipe)),
      form,
      campos: form.campos().map((c) => (c.nome === "conta" ? { ...c, opcoes: c.opcoes.filter((o) => !o.valor || novas.some((n) => n.valor === o.valor)) } : c)),
      tem_quem_chamar: novas.length > 0,
    });
  });

  app.post(ROTAS.remover_membro, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoAoQuadro(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "gerir")) return;
    const conta = idDe(req.params.conta);
    if (!conta || !(await gravar.removerMembro(id, conta))) return naoEncontrado(res);
    return res.redirect(url("compartilhar_quadro", id));
  });

  /** Quem recebeu o quadro compartilhado pode sair dele quando quiser. */
  app.post(ROTAS.sair_do_quadro, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoAoQuadro(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso)) return;
    if (acesso.papel !== "dono") await gravar.removerMembro(id, req.usuario.id);
    return res.redirect(url("demandas"));
  });

  // -------------------------------------------------------------- listas

  app.post(ROTAS.arquivar_lista, exigirLogin, async (req, res) => {
    const a = await quadros.acessoPelaLista(banco, req.usuario, idDe(req.params.pk));
    if (!confere(req, res, a, "editar")) return;
    if (a.lista_restrita) return res.status(403).end();
    await banco.executar("UPDATE core_lista SET arquivada = ?, atualizado_em = ? WHERE id = ?", [req.body.arquivada === "1" ? 1 : 0, agoraParaBanco(), a.lista.id]);
    await gravar.avisar(a.quadro.id);
    return res.redirect(a.lista_restrita ? url("lista_detalhe", a.lista.id) : url("quadro", a.quadro.id));
  });

  formEmPagina(ROTAS.criar_lista, async (req, res) => {
    const id = idDe(req.params.pk);
    const acesso = id ? await quadros.acessoAoQuadro(banco, req.usuario, id) : null;
    if (!confere(req, res, acesso, "editar")) return;
    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICOES.lista, { dados: enviado ? { ...req.body, cor: req.body.cor || "cinza" } : null, usuario: req.usuario });
    await form.carregar();
    if (enviado && (await form.validar())) {
      await gravar.criarLista(id, form.valores.nome, form.valores.cor);
      return res.redirect(url("quadro", id));
    }
    return formulario(res, {
      titulo: "Nova lista", subtitulo: `no quadro ${acesso.quadro.nome}`,
      form, campos: form.campos(), voltar_para: url("quadro", id),
    });
  });
}
