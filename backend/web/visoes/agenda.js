// A agenda — em calendario do mes (o padrao), em semana ou em lista —, o
// cadastro dos itens, a tela de cada item (com imagens, como a demanda) e o
// arrastar de um dia para outro.
//
// Cada item diz quem o ve (todo mundo, uma equipe ou so quem criou); a regra
// esta em consultas.js (alcanceDaAgenda) e vale para TODAS as rotas daqui: quem
// nao ve o item recebe 404, como se ele nao existisse.

import {
  alcanceDaAgenda, anexosDoItem, detalheDoItem, listaDaAgenda, mesDaAgenda, semanaDaAgenda,
} from "../../dominio/consultas.js";
import { TIPOS_AGENDA, rotuloDe } from "../../dominio/modelos.js";
import { pessoaDoUsuario } from "../../dominio/pessoas.js";
import { podeAdministrar, podeEditar } from "../../dominio/permissoes.js";
import { contextoDaAgenda, colaboradoresDisponiveis, idsColaboradores, salvarGrupoAgenda } from "../../dominio/agenda.js";
import { convitesDaAgenda, responderConvite } from "../../dominio/agenda-confirmacoes.js";
import { compromissoDeOrigem, extrairReferencias } from "../../dominio/integracoes-ux.js";
import * as repositorio from "../../dominio/repositorio.js";
import { DEFINICOES } from "../definicoes.js";
import { dataValida } from "../../dominio/tempo.js";
import { ROTAS, url } from "../rotas.js";
import { ehChamadaDeFundo, exigirEdicao, exigirLogin } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { fluxoDeCriacao, fluxoDeEdicao, fluxoDeExclusao } from "./crud.js";
import { destinoSeguro, hojeDaEmpresa, idDe, naoEncontrado, paginaOuBloco } from "./comum.js";
import { AVISOS_DE_IMAGEM, registrarImagens, respostaDeMover, rotasDasImagens } from "./imagens.js";

const VISOES = ["mes", "semana", "lista"];

export function registrarAgenda(app, ctx) {
  const { banco, config, servicos } = ctx;

  /** Esta conta ve este item? (null quando nao.) */
  const itemVisivel = (req, id) => detalheDoItem(banco, id, alcanceDaAgenda(req.usuario));
  const podeExcluir = (req,item)=>Boolean(item&&podeEditar(req.usuario)&&(podeAdministrar(req.usuario)||(req.usuario.responsavel?.id&&Number(item.responsavel_id)===Number(req.usuario.responsavel.id))));

  const IMAGENS_DO_ITEM = {
    chave: "itemagenda",
    pasta: "agenda",
    rotas: { anexar: "anexar_imagens_agenda", capa: "capa_imagem_agenda", excluir: "excluir_imagem_agenda" },
    detalhe: (id) => url("item_agenda_detalhe", id),
    podeMexer: async (req, id) => Boolean(await itemVisivel(req, id)),
  };

  const ficha = {
    chave: "itemagenda",
    definicao: "itemagenda",
    aba: "agenda",
    singular: "item da agenda",
    artigo: "o",
    volta: "agenda",
    comImagem: true,
    pastaImagem: "agenda",
    presenca: "agenda",
    // Editar um compromisso compartilhado preserva seu criador e seu acesso.
    automaticos: async (req) => {
      const atual = req.params.pk ? await repositorio.obter(banco, "itemagenda", idDe(req.params.pk)) : null;
      return { responsavel: atual?.responsavel_id ?? await pessoaDoUsuario(banco, servicos, req.usuario) };
    },
    podeMexer: (req, instancia) => itemVisivel(req, instancia.id),
    tituloNovo: "Novo item na agenda",
    subtituloNovo: "gravação, live, publicação, reunião, edição, entrega ou evento",
    // O "+ adicionar" de cada dia manda ?data=AAAA-MM-DD.
    iniciais: (req) => (dataValida(req.query.data) ? { data: req.query.data } : {}),
    texto: (o) => o.titulo,
    descreve: (o, fuso) => `${formatarData(o.data, "d/m/Y", fuso)} · ${rotuloDe(TIPOS_AGENDA, o.tipo)}`,
    urlExcluir: (id) => url("excluir_item_agenda", id),
    voltarDaExclusao: (id) => url("item_agenda_detalhe", id),

    async aoCriar({ id, req, imagem }) {
      if (imagem) await servicos.anexarImagens("itemagenda", id, req.usuario.id, [imagem]);
    },

    // A capa ja esta entre os anexos; entra de novo so por garantia.
    async arquivos(id) {
      const linhas = await banco.consultar(
        "SELECT arquivo FROM core_anexoagenda WHERE item_id = ? UNION SELECT imagem FROM core_itemagenda WHERE id = ?",
        [id, id],
      );
      return linhas.map((l) => l.arquivo).filter(Boolean);
    },
  };

  /**
   * A agenda. ?ver=mes (padrao) | semana | lista. Um ?semana= sozinho (os
   * enderecos antigos) continua abrindo a semana.
   */
  app.get(ROTAS.agenda, exigirLogin, async (req, res) => {
    const hoje = hojeDaEmpresa(config);
    const contexto = await contextoDaAgenda(banco, req.usuario, req.query);
    if (!contexto) return naoEncontrado(res);
    const alcance = contexto.alcance;
    const pedida = String(req.query.ver ?? "");
    const ver = VISOES.includes(pedida) ? pedida : (req.query.semana !== undefined ? "semana" : "mes");

    let dados;
    let bloco;
    if (ver === "semana") {
      const semana = await semanaDaAgenda(banco, hoje, req.query.semana, alcance);
      bloco = "parciais/_agenda_semana.html";
      dados = {
        ...semana,
        subtitulo: `semana de ${formatarData(semana.inicio, "d/m", config.fuso)} a ${formatarData(semana.fim, "d/m", config.fuso)}`,
        rotulo_periodo: `${formatarData(semana.inicio, "d/m", config.fuso)} – ${formatarData(semana.fim, "d/m", config.fuso)}`,
        anterior: `?ver=semana&semana=${semana.semana_anterior}`,
        proximo: `?ver=semana&semana=${semana.semana_proxima}`,
        voltar: `?ver=semana&semana=${semana.deslocamento}`,
      };
    } else if (ver === "lista") {
      const lista = await listaDaAgenda(banco, hoje, alcance);
      bloco = "parciais/_agenda_lista.html";
      dados = {
        ...lista,
        subtitulo: `os próximos 90 dias · ${lista.total} ${lista.total === 1 ? "item" : "itens"}`,
        rotulo_periodo: `de ${formatarData(lista.inicio, "d/m", config.fuso)} a ${formatarData(lista.fim, "d/m", config.fuso)}`,
        voltar: "?ver=lista",
      };
    } else {
      const mes = await mesDaAgenda(banco, hoje, req.query.mes, alcance);
      bloco = "parciais/_agenda_mes.html";
      const nome = `${formatarData(mes.primeiro, "F", config.fuso)} de ${formatarData(mes.primeiro, "Y", config.fuso)}`;
      dados = {
        ...mes,
        subtitulo: `${nome} · ${mes.total} ${mes.total === 1 ? "item" : "itens"} que você vê`,
        rotulo_periodo: nome,
        anterior: `?ver=mes&mes=${mes.mes_anterior}`,
        proximo: `?ver=mes&mes=${mes.mes_proximo}`,
        voltar: `?ver=mes&mes=${mes.mes}`,
      };
    }

    const sufixo = contexto.contexto ? `&${contexto.contexto}` : "";
    for (const chave of ["anterior", "proximo", "voltar"]) if (dados[chave]) dados[chave] += sufixo;
    const periodo = new URLSearchParams();
    periodo.set("ver", ver);
    if (ver === "mes" && req.query.mes) periodo.set("mes", dados.mes);
    if (ver === "semana") periodo.set("semana", String(dados.deslocamento));
    return paginaOuBloco(req, res, {
      pagina: "paginas/agenda.html",
      blocos: { principal: bloco },
      dados: { aba: "agenda", titulo: "Agenda", ver, hoje, ...dados,
        // Os tipos do botao direito (cada um com a sua cor), so para quem edita.
        tipos_do_menu: res.locals.pode_editar ? TIPOS_AGENDA.map(([valor, rotulo]) => ({ valor, rotulo })) : [], agenda_contexto: contexto, agenda_sufixo: sufixo,
        agenda_periodo: periodo.toString(), agenda_selecionadas: contexto.equipes.filter((e) => contexto.selecionadas.includes(e.id)),
        agenda_destino: contexto.contexto ? `?next=${encodeURIComponent(url("agenda") + dados.voltar)}` : "" },
    });
  });

  app.get("/agenda/convites/",exigirLogin,async(req,res)=>{
    const convites=await convitesDaAgenda(banco,req.usuario,config.fuso);
    res.set("Cache-Control","no-store");
    return res.renderizar("paginas/agenda_convites.html",{aba:"agenda",titulo:"Convites da agenda",subtitulo:"Escolha o que entra no seu calendário pessoal",convites,pendentes:convites.filter(c=>c.estado==="pendente").length});
  });
  app.post("/agenda/convites/responder/",exigirLogin,async(req,res)=>{
    if(!await responderConvite(banco,req.usuario,config.fuso,String(req.body.origem??""),String(req.body.id??""),String(req.body.estado??"")))return naoEncontrado(res);
    ctx.hub?.publicar("agenda");
    return res.redirect(303,"/agenda/convites/");
  });

  // Private saved selection; does not grant access to other calendars.
  app.post("/agenda/grupos/",exigirLogin,async(req,res)=>{
    const ids=idsColaboradores(req.body.colaboradores);
    const nome=String(req.body.nome??"").trim();
    if(req.body.acao==="excluir"){
      await banco.executar("DELETE FROM core_agendagrupo WHERE id=? AND dono_id=?",[String(req.body.grupo??""),req.usuario.id]);
      return res.redirect("/agenda/?modo=conjunta");
    }
    const ativos=await colaboradoresDisponiveis(banco);
    if(!ids?.length||ids.some(id=>!ativos.some(c=>c.id===id)))return res.status(422).send("Escolha colaboradores válidos.");
    const periodo=new URLSearchParams({modo:"conjunta"});
    if(["mes","semana","lista"].includes(req.body.ver))periodo.set("ver",req.body.ver);
    if(req.body.acao==="salvar"){
      if(!nome||nome.length>80)return res.status(422).send("Informe um nome de até 80 caracteres.");
      const n=await banco.um("SELECT COUNT(*) AS n FROM core_agendagrupo WHERE dono_id=?",[req.usuario.id]);
      if(Number(n.n)>=30)return res.status(422).send("Limite de 30 grupos.");
      periodo.set("grupo",await salvarGrupoAgenda(banco,req.usuario.id,nome,ids));
    }else periodo.set("colaboradores",ids.join(","));
    return res.redirect("/agenda/?"+periodo.toString());
  });
  app.get("/agenda/reuniao/:id/google/",exigirLogin,async(req,res)=>{
    const item=await banco.um("SELECT a.titulo,a.inicio,a.fim FROM core_meet_agenda a JOIN core_meet_convite c ON c.reuniao_id=a.id WHERE a.id=? AND c.usuario_id=? AND a.encerrada=0",[String(req.params.id),req.usuario.id]);
    if(!item)return naoEncontrado(res);
    res.set("Referrer-Policy","no-referrer");res.set("Cache-Control","no-store");
    return res.redirect(303,url("perfil_proprio")+"#google-agenda");
  });
  app.get("/agenda/:pk/google/",exigirLogin,async(req,res)=>{
    const item=await itemVisivel(req,idDe(req.params.pk));
    if(!item)return naoEncontrado(res);
    res.set("Referrer-Policy","no-referrer");res.set("Cache-Control","no-store");
    return res.redirect(303,url("perfil_proprio")+"#google-agenda");
  });

  // "nova" tem que ser registrada ANTES de "/agenda/:pk/": senao "nova" seria
  // lido como se fosse o numero de um item.
  const formulario = (editar) => async (req, res) => {
    const instancia = editar ? await repositorio.obter(banco, "itemagenda", idDe(req.params.pk)) : null;
    if (editar && (!instancia || !(await itemVisivel(req, instancia.id)))) return naoEncontrado(res);
    const contexto = await contextoDaAgenda(banco, req.usuario, req.query);
    if (!contexto) return naoEncontrado(res);
    const equipes = await banco.consultar("SELECT id, nome FROM core_equipe ORDER BY nome");
    const pessoas=await colaboradoresDisponiveis(banco);
    const definicao = { ...DEFINICOES.itemagenda, campos: DEFINICOES.itemagenda.campos.map((c) => {
      if(c.nome==="colaboradores")return {...c,opcoes:pessoas.map(p=>[p.id,p.nome,{iniciais:p.nome.slice(0,2).toUpperCase()}])};
      if (c.nome === "equipes") return { ...c, opcoes: equipes.map((e) => [e.id, e.nome, { iniciais: e.nome.slice(0, 2).toUpperCase() }]) };
      if (c.nome === "visibilidade") return { ...c, padrao: "pessoal", opcoesOcultas: instancia?.visibilidade === "todos" ? [] : ["todos"] };
      return c;
    }) };
    const iniciais = { ...ficha.iniciais(req) };
    if(!editar && req.method==="GET" && req.query.origem){
      const origem=await compromissoDeOrigem(banco,req);
      if(!origem)return naoEncontrado(res);
      Object.assign(iniciais,origem,{visibilidade:"pessoal"});
    }
    if (req.query.modo) {
      iniciais.visibilidade = contexto.modo;
      if (contexto.modo === "equipe") iniciais.equipe = contexto.selecionadas[0] ?? "";
      if (contexto.modo === "conjunta") { iniciais.equipes = contexto.selecionadas; if(contexto.pessoas.length){iniciais.visibilidade="grupo";iniciais.colaboradores=contexto.pessoas;} }
    }
    return (editar ? fluxoDeEdicao : fluxoDeCriacao)(ctx, { ...ficha, definicao, iniciais: () => iniciais })(req, res);
  };
  app.route(ROTAS.criar_item_agenda).get(exigirEdicao, formulario(false)).post(exigirEdicao, formulario(false));
  app.route(ROTAS.editar_item_agenda).get(exigirEdicao, formulario(true)).post(exigirEdicao, formulario(true));
  const exclusao=fluxoDeExclusao(ctx,{...ficha,podeMexer:async(req,instancia)=>podeExcluir(req,await itemVisivel(req,instancia.id))});
  app.route(ROTAS.excluir_item_agenda).get(exigirEdicao,exclusao).post(exigirEdicao,exclusao);

  // A tela do item: capa grande, imagens e descricao. Abrir e leitura — a
  // Diretoria tambem ve a arte do post (se o item e dela de ver).
  app.get(ROTAS.item_agenda_detalhe, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const item = id ? await itemVisivel(req, id) : null;
    if (!item) return naoEncontrado(res);

    if (req.query.painel === "1") return res.renderizar("parciais/_zen_agenda_painel.html", { item, pode_excluir_agenda:podeExcluir(req,item), anexos: await anexosDoItem(banco, item), referencias: extrairReferencias(item.observacoes) });
    return paginaOuBloco(req, res, {
      pagina: "paginas/agenda_detalhe.html",
      blocos: { corpo: "parciais/_agenda_corpo.html", ficha: "parciais/_agenda_ficha.html" },
      dados: {
        aba: "agenda",
        titulo: item.titulo,
        subtitulo: `${item.tipo_rotulo} · ${formatarData(item.data, "l, d/m", config.fuso)}`,
        item,
        pode_excluir_agenda:podeExcluir(req,item),
        referencias: extrairReferencias(item.observacoes),
        anexos: await anexosDoItem(banco, item),
        aviso_imagens: AVISOS_DE_IMAGEM[req.query.imagens] ?? null,
        imagens: rotasDasImagens(IMAGENS_DO_ITEM, item.id),
        // Voltar para o mes do item, nao para o de hoje.
        mes_do_item: item.data.slice(0, 7),
        voltar_agenda: destinoSeguro(req, `${url("agenda")}?ver=mes&mes=${item.data.slice(0, 7)}`),
      },
    });
  });

  /**
   * Arrastar o cartao para outro dia. Manda o dia de destino (data=) e o dia
   * em que a pessoa viu o cartao (de=): se alguem ja o mudou, nao anda.
   */
  app.post(ROTAS.mover_item_agenda, exigirEdicao, async (req, res) => {
    const id = idDe(req.params.pk);
    const item = id ? await itemVisivel(req, id) : null;
    if (!item) return naoEncontrado(res);

    const para = String(req.body.data ?? "");
    const de = String(req.body.de ?? "") || item.data;
    let moveu = false;
    if (dataValida(para) && dataValida(de)) {
      moveu = para === de ? de === item.data : await servicos.moverItemAgenda(id, de, para);
    }
    return respostaDeMover(req, res, moveu, destinoSeguro(req, url("agenda")));
  });

  // ---------------------------------------- o botao direito (menu-agenda.js)

  /** Depois de uma acao do menu: 204 para a chamada de fundo, senao de volta a agenda. */
  const voltarDoMenu = (req, res) => (ehChamadaDeFundo(req) ? res.status(204).end() : res.redirect(destinoSeguro(req, url("agenda"))));

  /**
   * Duplicar: outro compromisso no mesmo dia e hora, com "(cópia)" no titulo, o mesmo
   * tipo, canal, observacoes e alcance (pessoal, equipe ou as equipes da conjunta).
   * O responsavel e quem duplicou, como em todo item criado; as imagens nao vao.
   */
  app.post(ROTAS.duplicar_item_agenda, exigirEdicao, async (req, res) => {
    const id = idDe(req.params.pk);
    if (!id || !(await itemVisivel(req, id))) return naoEncontrado(res);
    const original = await repositorio.obter(banco, "itemagenda", id);
    const r = await servicos.criar("itemagenda", {
      titulo: `${String(original.titulo).slice(0, 192)} (cópia)`,
      data: original.data, hora: original.hora, tipo: original.tipo, canal: original.canal,
      visibilidade: original.visibilidade, equipe: original.equipe_id ?? null,
      // As equipes da conjunta vão na mesma transação do item (repositorio.inserir).
      equipes: original.equipes ?? [], colaboradores:original.colaboradores??[],
      observacoes: original.observacoes, imagem: "",
      responsavel: await pessoaDoUsuario(banco, servicos, req.usuario),
    });
    if (!r.ok) return res.status(409).end();
    return voltarDoMenu(req, res);
  });

  /** Trocar o tipo (e com ele a cor do item) sem abrir o formulario. */
  app.post(ROTAS.tipo_item_agenda, exigirEdicao, async (req, res) => {
    const id = idDe(req.params.pk);
    if (!id || !(await itemVisivel(req, id))) return naoEncontrado(res);
    const tipo = String(req.body.tipo ?? "");
    if (!TIPOS_AGENDA.some(([valor]) => valor === tipo)) return res.status(422).json({ ok: false, erro: "Escolha um dos tipos da lista." });
    const r = await servicos.atualizar("itemagenda", id, { tipo });
    if (!r.ok) return naoEncontrado(res);
    return voltarDoMenu(req, res);
  });

  registrarImagens(app, ctx, IMAGENS_DO_ITEM);
}
