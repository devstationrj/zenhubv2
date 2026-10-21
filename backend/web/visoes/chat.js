// O Chat: a lista de conversas a esquerda, a conversa aberta a direita, e o
// campo de escrever embaixo. Ler e gravar moram em dominio/chat.js. E uma aba
// em desenvolvimento (exigirAba). Quem nao entra numa conversa recebe 404.

import * as chat from "../../dominio/chat.js";
import { ROTAS, url } from "../rotas.js";
import { ehChamadaDeFundo, exigirAba } from "../seguranca.js";
import { hojeDaEmpresa, idDe, naoEncontrado, paginaOuBloco } from "./comum.js";

export function registrarChat(app, ctx) {
  const { banco, config, hub } = ctx;
  const gravar = chat.criarGravacoesDoChat({ banco, hub });

  async function tela(req, res, conversa) {
    const lista = await chat.conversasDaConta(banco, req.usuario);
    const aberta = conversa ?? lista[0] ?? null;
    // So a pagina inteira marca como lida: um bloco pedido pelo tempo real nao e leitura.
    if (aberta && !req.query.parcial) await gravar.marcarLida(req.usuario, aberta.id);
    const atual = aberta ? lista.find((c) => c.id === aberta.id) ?? aberta : null;
    return paginaOuBloco(req, res, {
      pagina: "paginas/chat.html",
      blocos: { lista: "parciais/_chat_lista.html", mensagens: "parciais/_chat_mensagens.html" },
      dados: {
        aba: "chat",
        titulo: "Chat",
        hoje: hojeDaEmpresa(config),
        subtitulo: atual ? (atual.tipo === "geral" ? "toda a empresa" : atual.tipo === "equipe" ? `a equipe ${atual.nome}` : `com ${atual.nome}`) : "conversas entre equipes e entre pessoas",
        grupos: [["geral", "Empresa"], ["equipe", "Equipes"], ["direta", "Pessoas"]].map(([tipo, nome]) => ({
          nome, conversas: lista.filter((c) => c.tipo === tipo).map((c) => ({ ...c, nao_lidas: atual && c.id === atual.id ? 0 : c.nao_lidas })),
        })).filter((g) => g.conversas.length),
        atual,
        mensagens: atual ? await chat.mensagens(banco, atual.id, req.usuario) : [],
        contatos: await chat.contasParaConversar(banco, req.usuario),
      },
    });
  }

  // /chat/ abre a primeira conversa (a geral): o endereco da pagina sempre diz
  // qual conversa esta aberta, e o tempo real pede os blocos desse endereco.
  app.get(ROTAS.chat, exigirAba("chat"), async (req, res) => {
    const lista = await chat.conversasDaConta(banco, req.usuario);
    if (lista.length) return res.redirect(url("conversa", lista[0].id));
    return tela(req, res, null);
  });

  // "com" antes de "/chat/:pk/": abre (ou acha) a conversa a dois com uma conta.
  app.post(ROTAS.conversar_com, exigirAba("chat"), async (req, res) => {
    const id = await gravar.abrirDireta(req.usuario, idDe(req.params.conta));
    if (!id) return naoEncontrado(res);
    hub.publicar(chat.ASSUNTO_LISTA);
    return res.redirect(url("conversa", id));
  });

  app.get(ROTAS.conversa, exigirAba("chat"), async (req, res) => {
    const id = idDe(req.params.pk);
    const conversa = id ? await chat.acessoAConversa(banco, req.usuario, id) : null;
    if (!conversa) return naoEncontrado(res);
    return tela(req, res, conversa);
  });

  app.post(ROTAS.enviar_mensagem, exigirAba("chat"), async (req, res) => {
    const id = idDe(req.params.pk);
    const conversa = id ? await chat.acessoAConversa(banco, req.usuario, id) : null;
    if (!conversa) return naoEncontrado(res);
    const enviou = await gravar.enviar(req.usuario, conversa, req.body.texto);
    if (ehChamadaDeFundo(req)) return res.status(enviou ? 204 : 422).end();
    return res.redirect(url("conversa", id));
  });
}
