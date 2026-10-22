import * as chat from "../../dominio/chat.js";
import * as quadros from "../../dominio/quadros.js";
import { ROTAS, url } from "../rotas.js";
import { exigirAba, exigirLogin } from "../seguranca.js";
import { idDe, naoEncontrado } from "./comum.js";

export function registrarCompartilhamentoChat(app, { banco, hub }) {
  const gravar = chat.criarGravacoesDoChat({ banco, hub });
  const gravarQuadros = quadros.criarGravacoesDosQuadros({ banco, hub });
  for (const tipo of ["quadro", "lista"]) {
    app.route(ROTAS[tipo === "quadro" ? "enviar_quadro_chat" : "enviar_lista_chat"]).all(exigirAba("chat"), async (req, res) => {
      if (!["GET", "POST"].includes(req.method)) return res.status(405).end();
      const id = idDe(req.params.pk), a = await chat.acessoParaCompartilhar(banco, req.usuario, tipo, id);
      if (!a) return naoEncontrado(res);
      let erro = "";
      if (req.method === "POST") {
        const editar = req.body.papel === "editor";
        if (!["editor", "leitor"].includes(req.body.papel)) erro = "Escolha a permissão de leitura ou edição.";
        else if (tipo === "lista" && req.body.acao === "papel") {
          const membro = idDe(req.body.conta);
          await banco.executar("UPDATE core_listamembro SET pode_editar = ? WHERE lista_id = ? AND usuario_id = ?", [Number(editar), id, membro]);
          await gravarQuadros.avisar(a.quadro.id);
          if (membro) hub.publicar(`meus-quadros:${membro}`);
          return res.redirect(url("enviar_lista_chat", id));
        } else {
          const texto = String(req.body.texto ?? "").trim();
          if ([...texto].length > 2000) erro = "Escreva uma mensagem de até 2.000 caracteres.";
          else {
            const conversa = await gravar.abrirDireta(req.usuario, idDe(req.body.conta));
            if (!conversa) erro = "Escolha outra conta ativa para compartilhar.";
            else {
              const enviou = await gravar.enviar(req.usuario, { id: conversa, tipo: "direta" }, texto, { tipo, ref_id: id, ref_edicao: editar });
              if (enviou) return res.redirect(url("conversa", conversa));
              erro = "Não foi possível compartilhar. Confira o destinatário e tente de novo.";
            }
          }
        }
      }
      return res.status(erro ? 422 : 200).renderizar("paginas/enviar_chat.html", {
        aba: "demandas", titulo: `Enviar ${tipo} no chat`, subtitulo: tipo === "quadro" ? a.quadro.nome : `${a.lista.nome} · ${a.quadro.nome}`,
        tipo, objeto_id: id, quadro: a.quadro, erro, contatos: await chat.contasParaConversar(banco, req.usuario),
        membros: tipo === "lista" ? await quadros.membrosDaLista(banco, id) : [],
      });
    });
  }
  app.post(ROTAS.remover_membro_lista, exigirLogin, async (req, res) => {
    const a = await quadros.acessoPelaLista(banco, req.usuario, idDe(req.params.pk));
    if (!a) return naoEncontrado(res);
    if (!a.pode_gerir) return res.status(403).end();
    await gravarQuadros.removerMembroLista(a.lista.id, idDe(req.params.conta));
    return res.redirect(url("enviar_lista_chat", a.lista.id));
  });
  app.post(ROTAS.sair_da_lista, exigirLogin, async (req, res) => {
    const a = await quadros.acessoPelaLista(banco, req.usuario, idDe(req.params.pk));
    if (!a) return naoEncontrado(res);
    if (!a.pode_gerir) await gravarQuadros.removerMembroLista(a.lista.id, req.usuario.id);
    return res.redirect(url("demandas"));
  });
}
