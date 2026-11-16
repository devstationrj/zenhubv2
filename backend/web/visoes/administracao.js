// Administracao — pessoas, contas e niveis.
//
// Existe para o dia a dia de quem entra e sai da equipe nao depender de
// ferramenta de programador: as acoes sao poucas e explicadas.
//
// Toda rota daqui usa exigirAdministracao: quem edita demanda nao mexe em quem
// tem login. E mais uma regra, que e a que impede uma escalada de poder:
// conta de SUPERUSUARIO so e mexida por superusuario. Sem ela, um administrador
// comum trocaria a senha da conta de socorro e passaria a ser o dono de tudo.

import { estaAberta as pesquisaAberta } from "../../dominio/pesquisa.js";
import { ABAS_OCULTAVEIS, abasLiberadas, liberarAba, acessosDaEquipe, salvarAbasDaEquipe, soDaAdministracao } from "../../dominio/configuracao.js";
import * as contas from "../../dominio/contas.js";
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
import { caminhoSeguro, ROTAS, url } from "../rotas.js";
import { ehChamadaDeFundo, exigirAdministracao } from "../seguranca.js";
import { destinoSeguro, idDe, naoEncontrado } from "./comum.js";
import { registrarFotoDePessoa } from "./foto-pessoa.js";
import { coresPersonalizadas } from "../../dominio/paleta.js";

const MENSAGEM_DE_SUPERUSUARIO = "Só um superusuário mexe na conta de outro superusuário.";

export function registrarAdministracao(app, ctx) {
  const { banco, hub, config } = ctx;
  registrarFotoDePessoa(app, ctx);
  const gravarQuadros = quadros.criarGravacoesDosQuadros({ banco, hub });
  // Quem mexeu em conta de quem: fica no log do servidor, para se saber depois.
  const anotar = (req, texto) => ctx.registrar.log(`[administracao] ${req.usuario.username} (${req.ip}) ${texto}`);

  async function pessoaDaRota(req) {
    const id = idDe(req.params.pk);
    return id ? banco.um("SELECT * FROM core_responsavel WHERE id = ?", [id]) : null;
  }

  async function derrubarAcesso(contaId, { exceto = null } = {}) {
    await contas.destruirSessoesDoUsuario(banco, contaId, exceto);
    hub.fecharDaConta(contaId, { exceto });
  }

  app.get(ROTAS.administracao, exigirAdministracao, async (req, res) => {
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
      const consulta = new URLSearchParams();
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
      subtitulo: "pessoas da equipe, contas de acesso e níveis",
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

  const formularioDeEquipe = async (req, res, equipe) => {
    const enviado = req.method === "POST";
    const atuais = equipe ? [equipe.lider?.id, ...equipe.membros.map((m) => m.id)].filter(Boolean) : [];
    const pessoas = await equipes.pessoasElegiveis(banco, { incluir: atuais });
    // A equipe de cima: qualquer outra, menos a propria e as que ja estao abaixo dela.
    const todas = await equipes.listarEquipes(banco);
    const abaixo = new Set();
    if (equipe) { const pilha = [equipe.id]; while (pilha.length) { const id = pilha.pop(); abaixo.add(id); for (const e of todas) if (e.pai_id === id && !abaixo.has(e.id)) pilha.push(e.id); } }
    const pais = todas.filter((e) => !abaixo.has(e.id)).map((e) => [String(e.id), e.nome]);
    const form = new Formulario(banco, definicaoDeEquipe(pessoas, pais), {
      dados: enviado ? req.body : null,
      usuario: req.usuario,
      instancia: equipe ? { id: equipe.id, nome: equipe.nome, cor: equipe.cor, descricao: equipe.descricao, lider_id: equipe.lider?.id ?? null, sem_lider: Boolean(equipe.sem_lider), edita_mural: Boolean(equipe.edita_mural), pai: equipe.pai_id ? String(equipe.pai_id) : "", membros: atuais } : null,
    });
    await form.carregar(); // as cores da paleta no campo cor

    if (enviado && (await form.validar())) {
      const contasAntes = equipe ? await contasDaEquipe(banco, equipe.id) : [];
      const r = await equipes.salvarEquipe(banco, form.valores, equipe);
      hub.recarregarContas([...new Set([...contasAntes, ...await contasDaEquipe(banco, r.id)])], { exceto: req.usuario.id });
      anotar(req, `${equipe ? "editou" : "criou"} a equipe "${form.valores.nome}" (${r.membros.length} pessoa(s))`);
      hub.publicarVarios(["equipe", "administracao"]);
      return res.redirect(url("administracao"));
    }
    return res.renderizar("paginas/formulario.html", {
      aba: "administracao",
      titulo: equipe ? "Editar equipe" : "Nova equipe",
      subtitulo: equipe ? equipe.nome : "um setor ou grupo de trabalho, com líder e membros",
      form,
      campos: form.campos(),
      objeto: equipe,
      url_excluir: equipe ? url("excluir_equipe", equipe.id) : null,
      voltar_para: url("administracao"),
    });
  };

  // Arrastar uma pessoa no organograma (tela Equipe > Empresa e Administracao):
  // pessoa, de (equipe de origem ou vazio), para (destino ou vazio), modo = mover | clonar.
  // Quem administra move; a tela dos outros so mostra. Pelo fetch responde 204/erro em
  // JSON; sem JavaScript, volta para a tela de origem (next).
  app.post(ROTAS.mover_pessoa_equipe, exigirAdministracao, async (req, res) => {
    const pessoa = idDe(req.body.pessoa);
    const de = req.body.de ? idDe(req.body.de) : null;
    const para = req.body.para ? idDe(req.body.para) : null;
    const clonar = req.body.modo === "clonar";
    const fundo = ehChamadaDeFundo(req);
    const volta = caminhoSeguro(req.body.next, `${url("equipe")}?ver=empresa`);
    const recusar = (status, erro) => (fundo ? res.status(status).json({ ok: false, erro }) : res.status(status).renderizar("paginas/404.html", { titulo: "Não deu para mover", mensagem: erro }));
    if (!pessoa || (req.body.de && !de) || (req.body.para && !para)) return recusar(400, "Pedido incompleto.");
    try {
      const afetadas = new Set([...(de ? await contasDaEquipe(banco, de) : []), ...(para ? await contasDaEquipe(banco, para) : [])]);
      const r = await equipes.moverPessoa(banco, { pessoa, de, para, clonar });
      hub.recarregarContas([...afetadas], { exceto: req.usuario.id });
      anotar(req, r.clonou ? `pôs "${r.pessoa}" também em "${r.para}"` : r.para ? `moveu "${r.pessoa}" ${r.de ? `de "${r.de}" ` : ""}para "${r.para}"` : `tirou "${r.pessoa}" de "${r.de}"`);
      hub.publicarVarios(["equipe", "administracao"]);
    } catch (erro) {
      if (!erro.status) throw erro;
      return recusar(erro.status, erro.message);
    }
    return fundo ? res.status(204).end() : res.redirect(303, volta);
  });

  // Arrastar uma equipe no organograma: dentro de outra, ou antes/depois de uma irma.
  app.post(ROTAS.mover_equipe, exigirAdministracao, async (req, res) => {
    const equipe = idDe(req.body.equipe);
    const alvo = req.body.alvo ? idDe(req.body.alvo) : null;
    const modo = ["dentro", "antes", "depois"].includes(req.body.modo) ? req.body.modo : "dentro";
    const fundo = ehChamadaDeFundo(req);
    const recusar = (status, erro) => (fundo ? res.status(status).json({ ok: false, erro }) : res.status(status).renderizar("paginas/404.html", { titulo: "Não deu para mover", mensagem: erro }));
    if (!equipe || (req.body.alvo && !alvo)) return recusar(400, "Pedido incompleto.");
    try {
      const r = await equipes.moverEquipe(banco, { equipe, alvo, modo });
      anotar(req, `pôs a equipe "${r.equipe}" ${r.pai ? `abaixo de "${r.pai}"` : "no primeiro nível"}`);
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
        anotar(req, `${req.body.acao === "restaurar" ? "restaurou o padrão das" : "definiu as"} abas da equipe "${dados.equipe.nome}"`);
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

  const excluirEquipe = async (req, res) => {
    const equipe = await equipeDaRota(req);
    if (!equipe) return naoEncontrado(res, "Esta equipe não existe.");
    if (req.method === "POST") {
      const afetadas = await contasDaEquipe(banco, equipe.id);
      await equipes.excluirEquipe(banco, equipe.id);
      hub.recarregarContas(afetadas, { exceto: req.usuario.id });
      anotar(req, `apagou a equipe "${equipe.nome}"`);
      hub.publicarVarios(["equipe", "administracao"]);
      return res.redirect(url("administracao"));
    }
    return res.renderizar("paginas/confirmar_exclusao.html", {
      aba: "administracao",
      titulo: "Excluir equipe",
      subtitulo: "confirme antes — não dá para desfazer",
      objeto_texto: equipe.nome,
      descricao: `${equipe.total} pessoa(s). Ninguém é apagado: só a equipe deixa de existir.`,
      voltar_para: url("editar_equipe", equipe.id),
    });
  };
  app.route(ROTAS.excluir_equipe).get(exigirAdministracao, excluirEquipe).post(exigirAdministracao, excluirEquipe);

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
    anotar(req, `${visivel ? "liberou" : "escondeu"} a aba "${aba}"`);
    hub.publicar("administracao");
    return res.redirect(url("administracao"));
  });

  // ---------------------------------------------------------------- criar

  const criar = async (req, res) => {
    const enviado = req.method === "POST";
    const form = new Formulario(banco, definicaoDePessoa(null), { dados: enviado ? req.body : null, usuario: req.usuario });
    await form.carregar();

    if (enviado && (await form.validar())) {
      const r = await salvarPessoaComConta(banco, form.valores, null);
      anotar(req, `criou a pessoa "${form.valores.nome}"${r.contaId ? ` com a conta "${form.valores.usuario}" (${form.valores.nivel})` : ""}`);
      hub.publicarVarios(["equipe", "agenda"]);
      return res.redirect(destinoSeguro(req, url("administracao")));
    }
    return res.renderizar("paginas/formulario.html", {
      aba: "administracao",
      titulo: "Nova pessoa",
      lideranca_setores_url: `${url("administracao")}#equipes`,
      subtitulo: "cadastra a pessoa e, se ela entrar no painel, o acesso dela",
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
      anotar(req, r.contaDesligada
        ? `tirou o acesso de "${pessoa.nome}"`
        : `editou "${pessoa.nome}"${form.valores.usuario ? ` (conta "${form.valores.usuario}", ${form.valores.nivel})` : ""}`);
      hub.publicarVarios(["equipe", "agenda"]);
      return res.redirect(destinoSeguro(req, url("administracao")));
    }
    return res.renderizar("paginas/formulario.html", {
      aba: "administracao",
      titulo: "Editar pessoa e acesso",
      lideranca_setores_url: `${url("administracao")}#equipes`,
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
      return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: MENSAGEM_DE_SUPERUSUARIO });
    }

    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICAO_TROCAR_SENHA, {
      dados: enviado ? req.body : null, usuario: req.usuario, contexto: { alvo: conta },
    });
    if (enviado && (await form.validar())) {
      await contas.definirSenha(banco, conta.id, form.valores.senha);
      // A senha antiga pode estar na mao de quem nao deveria: todas as sessoes caem.
      await derrubarAcesso(conta.id, { exceto: conta.id === req.usuario.id ? req.sessao.idHash : null });
      anotar(req, `trocou a senha de "${conta.username}"`);
      return res.redirect(destinoSeguro(req, url("administracao")));
    }
    return res.renderizar("paginas/formulario.html", {
      aba: "administracao",
      titulo: "Trocar senha",
      subtitulo: `${pessoa.nome} · usuario ${conta.username}`,
      form,
      campos: form.campos(),
      voltar_para: destinoSeguro(req, url("administracao")),
    });
  };
  app.route(ROTAS.trocar_senha).get(exigirAdministracao, trocarSenha).post(exigirAdministracao, trocarSenha);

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

    const passaAAtiva = !conta.is_active;
    await contas.definirAtivo(banco, conta.id, passaAAtiva);
    if (!passaAAtiva) await derrubarAcesso(conta.id);
    anotar(req, `${passaAAtiva ? "liberou" : "bloqueou"} o acesso de "${conta.username}"`);
    hub.publicar("equipe");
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
      anotar(req, `apagou ${conta ? `a conta "${conta.username}" e ` : ""}a pessoa "${pessoa.nome}"`);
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

    await aceitarPedidoDeAcesso(banco, pedido, nivel);
    anotar(req, `aceitou o pedido de acesso de "${pedido.email}" (${nivel})`);
    hub.publicarVarios(["equipe", "agenda"]);
    return res.redirect(url("administracao"));
  });

  app.post(ROTAS.recusar_pedido, exigirAdministracao, async (req, res) => {
    const pedido = await pedidoDaRota(req);
    if (!pedido) return naoEncontrado(res, "Este pedido já foi atendido.");
    await contas.apagarPedido(banco, pedido.id);
    anotar(req, `recusou o pedido de acesso de "${pedido.email}"`);
    return res.redirect(url("administracao"));
  });
}
