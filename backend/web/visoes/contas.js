// Entrar, sair e trocar a propria senha e o proprio nome de usuario.

import * as contas from "../../dominio/contas.js";
import { conferirSenha, hashSenha } from "../../dominio/senhas.js";
import { DEFINICAO_SENHA_PROPRIA, DEFINICAO_USUARIO_PROPRIO } from "../definicoes.js";
import { Formulario } from "../formulario.js";
import { ROTAS, caminhoSeguro, url } from "../rotas.js";
import {
  LimiteDeTentativas, encerrarSessao, exigirLogin, garantirSessao, iniciarSessaoDe,
} from "../seguranca.js";

const ERRO_DE_LOGIN = "Usuário ou senha não conferem. A senha diferencia maiúscula de minúscula.";
const ERRO_DE_LIMITE = "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.";

export function registrarContas(app, ctx) {
  const { banco, config, hub } = ctx;
  const limite = ctx.limiteDeLogin ?? new LimiteDeTentativas();

  // Conferir uma senha custa tempo de CPU. Quando a conta nao existe, conferimos
  // contra um hash de mentira: o tempo da resposta nao entrega quais usuarios existem.
  let hashDeMentira = null;
  const mentira = async () => (hashDeMentira ??= await hashSenha("ninguem-usa-esta-senha"));

  async function telaDeEntrada(req, res, { erro = null, status = 200 } = {}) {
    const sessao = await garantirSessao(req, res, { config, banco });
    res.locals.csrf = sessao.csrf;
    return res.status(status).renderizar("contas/entrar.html", {
      erro,
      proximo: caminhoSeguro(req.body?.next || req.query.next, ""),
    });
  }

  app.get(ROTAS.entrar, async (req, res) => {
    if (req.usuario) return res.redirect(caminhoSeguro(req.query.next, url("visao_geral")));
    return telaDeEntrada(req, res);
  });

  app.post(ROTAS.entrar, async (req, res) => {
    const login = String(req.body.username ?? "").slice(0, 150);
    const senha = String(req.body.password ?? "").slice(0, 200);
    const ip = req.ip;

    if (limite.bloqueado(ip, login)) return telaDeEntrada(req, res, { erro: ERRO_DE_LIMITE, status: 429 });

    const conta = await contas.buscarPorUsername(banco, login);
    const confere = await conferirSenha(senha, conta?.password ?? (await mentira()));
    if (!conta || !confere || !conta.is_active) {
      limite.falhou(ip, login);
      return telaDeEntrada(req, res, { erro: ERRO_DE_LOGIN });
    }

    limite.acertou(ip, login);
    await contas.registrarLogin(banco, conta.id);
    await iniciarSessaoDe(req, res, { config, banco }, conta.id);
    return res.redirect(caminhoSeguro(req.body.next, url("visao_geral")));
  });

  // Sair e POST: um link de GET deslogaria quem so passasse o mouse por uma imagem de fora.
  app.post(ROTAS.sair, exigirLogin, async (req, res) => {
    hub.fecharDaSessao(req.sessao.idHash);
    await encerrarSessao(req, res, { config, banco });
    return res.redirect(url("entrar"));
  });

  // "Trocar a minha senha". Pede a atual: uma sessao esquecida aberta num
  // computador emprestado nao pode virar a posse da conta.
  const senhaPropria = async (req, res) => {
    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICAO_SENHA_PROPRIA, { dados: enviado ? req.body : null, usuario: req.usuario });

    if (enviado && (await form.validar())) {
      const guardada = (await contas.buscarPorUsername(banco, req.usuario.username)).password;
      if (!(await conferirSenha(form.valores.atual, guardada))) {
        form.erros.atual = ["A senha atual não confere."];
      } else {
        await contas.definirSenha(banco, req.usuario.id, form.valores.nova);
        await contas.destruirSessoesDoUsuario(banco, req.usuario.id, req.sessao.idHash);
        hub.fecharDaConta(req.usuario.id, { exceto: req.sessao.idHash });
        return res.redirect(url("visao_geral"));
      }
    }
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

  // "Trocar o meu nome de usuario". So a senha confirma: e a mesma barreira da
  // troca de senha, sem obrigar a pessoa a inventar uma senha nova junto.
  const usuarioProprio = async (req, res) => {
    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICAO_USUARIO_PROPRIO, { dados: enviado ? req.body : null, usuario: req.usuario });

    if (enviado && (await form.validar())) {
      const guardada = (await contas.buscarPorUsername(banco, req.usuario.username)).password;
      if (!(await conferirSenha(form.valores.atual, guardada))) {
        form.erros.atual = ["A senha não confere."];
      } else {
        await contas.definirUsername(banco, req.usuario.id, form.valores.novo);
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
