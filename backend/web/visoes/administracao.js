// Administracao — pessoas, contas e niveis.
//
// Existe para o dia a dia de quem entra e sai da equipe nao depender de
// ferramenta de programador: as acoes sao poucas e explicadas.
//
// Toda rota daqui usa exigirAdministracao: quem edita demanda nao mexe em quem
// tem login. E mais uma regra, que e a que impede uma escalada de poder:
// conta de SUPERUSUARIO so e mexida por superusuario. Sem ela, um administrador
// comum trocaria a senha da conta de socorro e passaria a ser o dono de tudo.

import * as contas from "../../dominio/contas.js";
import { NIVEIS, nivelDe, podeMexerNaConta } from "../../dominio/permissoes.js";
import { pessoasEContas } from "../../dominio/consultas.js";
import { aceitarPedidoDeAcesso, salvarPessoaComConta } from "../../dominio/pessoas.js";
import { DEFINICAO_TROCAR_SENHA, definicaoDePessoa } from "../definicoes.js";
import { Formulario } from "../formulario.js";
import { ROTAS, url } from "../rotas.js";
import { exigirAdministracao } from "../seguranca.js";
import { idDe, naoEncontrado } from "./comum.js";

const MENSAGEM_DE_SUPERUSUARIO = "Só um superusuário mexe na conta de outro superusuário.";

export function registrarAdministracao(app, ctx) {
  const { banco, hub } = ctx;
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
    const linhas = pessoas.map((p) => ({
      pessoa: p,
      conta: p.conta,
      nivel: p.conta ? nivelDe(p.conta) : "sem acesso",
      bloqueada: Boolean(p.conta && !p.conta.is_active),
      // Botoes que a pessoa nao pode usar nem aparecem.
      pode_mexer: !p.conta || podeMexerNaConta(req.usuario, p.conta),
      sou_eu: p.conta?.id === req.usuario.id,
    }));
    return res.renderizar("paginas/administracao.html", {
      aba: "administracao",
      titulo: "Administração",
      subtitulo: "pessoas da equipe, contas de acesso e níveis",
      linhas,
      soltas,
      pedidos,
      niveis: NIVEIS,
    });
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
      return res.redirect(url("administracao"));
    }
    return res.renderizar("paginas/formulario.html", {
      aba: "administracao",
      titulo: "Nova pessoa",
      subtitulo: "cadastra a pessoa e, se ela entrar no painel, o acesso dela",
      form,
      campos: form.campos(),
      voltar_para: url("administracao"),
    });
  };
  app.route(ROTAS.criar_pessoa).get(exigirAdministracao, criar).post(exigirAdministracao, criar);

  // --------------------------------------------------------------- editar

  const editar = async (req, res) => {
    const pessoa = await pessoaDaRota(req);
    if (!pessoa) return naoEncontrado(res);

    const conta = pessoa.usuario_id ? await contas.carregarUsuario(banco, pessoa.usuario_id) : null;
    if (conta && !podeMexerNaConta(req.usuario, conta)) {
      return res.status(403).renderizar("erros/403.html", { titulo: "Sem permissão", mensagem: MENSAGEM_DE_SUPERUSUARIO });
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
      if (r.contaDesligada) await derrubarAcesso(r.contaDesligada);
      anotar(req, r.contaDesligada
        ? `tirou o acesso de "${pessoa.nome}"`
        : `editou "${pessoa.nome}"${form.valores.usuario ? ` (conta "${form.valores.usuario}", ${form.valores.nivel})` : ""}`);
      hub.publicarVarios(["equipe", "agenda"]);
      return res.redirect(url("administracao"));
    }
    return res.renderizar("paginas/formulario.html", {
      aba: "administracao",
      titulo: "Editar pessoa e acesso",
      subtitulo: pessoa.nome,
      form,
      campos: form.campos(),
      objeto: pessoa,
      voltar_para: url("administracao"),
    });
  };
  app.route(ROTAS.editar_pessoa).get(exigirAdministracao, editar).post(exigirAdministracao, editar);

  // ---------------------------------------------------------------- senha

  const trocarSenha = async (req, res) => {
    const pessoa = await pessoaDaRota(req);
    const conta = pessoa?.usuario_id ? await contas.carregarUsuario(banco, pessoa.usuario_id) : null;
    if (!conta) return naoEncontrado(res, "Esta pessoa não tem conta de acesso.");
    if (!podeMexerNaConta(req.usuario, conta)) {
      return res.status(403).renderizar("erros/403.html", { titulo: "Sem permissão", mensagem: MENSAGEM_DE_SUPERUSUARIO });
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
      return res.redirect(url("administracao"));
    }
    return res.renderizar("paginas/formulario.html", {
      aba: "administracao",
      titulo: "Trocar senha",
      subtitulo: `${pessoa.nome} · usuario ${conta.username}`,
      form,
      campos: form.campos(),
      voltar_para: url("administracao"),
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
      return res.status(403).renderizar("erros/403.html", { titulo: "Sem permissão", mensagem: "Você não pode desligar o próprio acesso." });
    }
    if (!podeMexerNaConta(req.usuario, conta)) {
      return res.status(403).renderizar("erros/403.html", { titulo: "Sem permissão", mensagem: MENSAGEM_DE_SUPERUSUARIO });
    }

    const passaAAtiva = !conta.is_active;
    await contas.definirAtivo(banco, conta.id, passaAAtiva);
    if (!passaAAtiva) await derrubarAcesso(conta.id);
    anotar(req, `${passaAAtiva ? "liberou" : "bloqueou"} o acesso de "${conta.username}"`);
    hub.publicar("equipe");
    return res.redirect(url("administracao"));
  });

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
      return res.status(400).renderizar("erros/403.html", {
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
