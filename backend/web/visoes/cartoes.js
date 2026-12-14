import * as chat from "../../dominio/chat.js";
import { contasDoCartao, registrarAtividade } from "../../dominio/cartoes.js";
import { CORES_ANOTACAO } from "../../dominio/modelos.js";
import { notificarDemanda } from "../../dominio/notificacoes.js";
import { paletaDeCores } from "../../dominio/paleta.js";
import * as quadros from "../../dominio/quadros.js";
import { agoraParaBanco } from "../../dominio/tempo.js";
import { ROTAS, url } from "../rotas.js";
import { ehChamadaDeFundo, exigirAba, exigirLogin } from "../seguranca.js";
import { idDe, naoEncontrado } from "./comum.js";

export function registrarColaboracao(app, { banco, hub }, { gravar, confere }) {
  const gravarChat = chat.criarGravacoesDoChat({ banco, hub });
  async function acesso(req, res, nivel = "editar") {
    const a = await quadros.acessoPeloCartao(banco, req.usuario, idDe(req.params.pk));
    return confere(req, res, a, nivel) ? a : null;
  }
  const voltar = (req, res, id, erro = "") => {
    if (ehChamadaDeFundo(req)) return erro ? res.status(422).json({ ok: false, erro }) : res.status(204).end();
    return res.redirect(`${url("cartao_detalhe", id)}${erro ? `?erro=${encodeURIComponent(erro)}` : ""}#colaboracao`);
  };
  const avisar = (a) => gravar.avisar(a.quadro.id, { cartaoId: a.cartao.id });

  app.post(ROTAS.comentar_cartao, exigirLogin, async (req, res) => {
    const a = await acesso(req, res);
    if (!a) return;
    const texto = String(req.body.texto ?? "").trim();
    if (!texto || [...texto].length > 4000) return voltar(req, res, a.cartao.id, "Escreva um comentário de até 4.000 caracteres.");
    await banco.transacao(async (tx) => {
      await tx.inserir("core_cartaocomentario", { cartao_id: a.cartao.id, usuario_id: req.usuario.id, autor_externo: "", texto, criado_em: agoraParaBanco() });
      await registrarAtividade(tx, a.cartao.id, "adicionou um comentário");
    });
    await avisar(a);
    await notificarDemanda(banco, hub, { cartaoId: a.cartao.id, autor: req.usuario, frase: `comentou em “${a.cartao.titulo}”: ${texto.length > 80 ? `${texto.slice(0, 79)}…` : texto}` });
    return voltar(req, res, a.cartao.id);
  });

  app.post(ROTAS.excluir_comentario_cartao, exigirLogin, async (req, res) => {
    const a = await acesso(req, res);
    if (!a) return;
    const item = await banco.um("SELECT * FROM core_cartaocomentario WHERE id = ? AND cartao_id = ?", [idDe(req.params.item), a.cartao.id]);
    if (!item) return naoEncontrado(res);
    if (item.usuario_id !== req.usuario.id && !a.pode_gerir) return res.status(403).end();
    await banco.executar("DELETE FROM core_cartaocomentario WHERE id = ?", [item.id]);
    await avisar(a);
    return voltar(req, res, a.cartao.id);
  });

  // Dependências são orientativas, sem bloquear conclusão ou alterar prazos.
  app.post(ROTAS.dependencia_cartao, exigirLogin, async(req,res)=>{
    const a=await acesso(req,res);if(!a)return;
    if(a.lista_restrita||a.recebido_no_chat)return res.sendStatus(403);
    const alvo=idDe(req.body.requisito),remover=req.body.acao==="remover";
    if(!alvo||alvo===a.cartao.id)return res.sendStatus(422);
    const resultado=await banco.transacao(async tx=>{
      // Serializa a edição das relações no quadro para impedir ciclos concorrentes.
      await tx.executar("UPDATE core_quadro SET id=id WHERE id=?",[a.quadro.id]);
      const atual=await quadros.acessoAoQuadro(tx,req.usuario,a.quadro.id);
      if(!atual?.pode_editar)return 403;
      const rows=await tx.consultar("SELECT c.id,c.tipo,c.arquivado,l.arquivada FROM core_cartao c JOIN core_lista l ON l.id=c.lista_id WHERE l.quadro_id=? AND c.id IN (?,?)",[a.quadro.id,a.cartao.id,alvo]);
      if(rows.length!==2||rows.some(x=>x.tipo!=="demanda"))return 404;
      if(remover){await tx.executar("DELETE FROM core_cartao_dependencia WHERE cartao_id=? AND requisito_id=?",[a.cartao.id,alvo]);return 204;}
      if(rows.some(x=>x.arquivado||x.arquivada))return 422;
      const relacoes=await tx.consultar("SELECT d.cartao_id,d.requisito_id FROM core_cartao_dependencia d JOIN core_cartao c ON c.id=d.cartao_id JOIN core_lista l ON l.id=c.lista_id WHERE l.quadro_id=?",[a.quadro.id]);
      if(relacoes.filter(d=>d.cartao_id===a.cartao.id).length>=50)return 422;
      const visitados=new Set(),pendentes=[alvo];
      while(pendentes.length){const id=pendentes.pop();if(id===a.cartao.id)return 409;if(visitados.has(id))continue;visitados.add(id);for(const d of relacoes)if(d.cartao_id===id)pendentes.push(d.requisito_id);}
      await tx.executar("INSERT INTO core_cartao_dependencia(cartao_id,requisito_id) VALUES (?,?) ON CONFLICT(cartao_id,requisito_id) DO NOTHING",[a.cartao.id,alvo]);return 204;
    });
    if(resultado!==204)return res.sendStatus(resultado);
    await avisar(a);return voltar(req,res,a.cartao.id);
  });

  app.post(ROTAS.checklist_cartao, exigirLogin, async (req, res) => {
    const a = await acesso(req, res);
    if (!a) return;
    const texto = String(req.body.texto ?? "").trim();
    const grupo = String(req.body.grupo ?? "Checklist").trim() || "Checklist";
    if (!texto || [...texto].length > 500 || [...grupo].length > 200) return voltar(req, res, a.cartao.id, "Informe um item de até 500 caracteres e um nome de checklist de até 200.");
    const n = Number((await banco.um("SELECT COUNT(*) AS n FROM core_cartaoitem WHERE cartao_id = ?", [a.cartao.id])).n);
    if (n >= 500) return voltar(req, res, a.cartao.id, "Este cartão já tem 500 itens de checklist.");
    await banco.transacao(async (tx) => {
      const max = (await tx.um("SELECT MAX(posicao) AS p FROM core_cartaoitem WHERE cartao_id = ?", [a.cartao.id])).p;
      await tx.inserir("core_cartaoitem", { cartao_id: a.cartao.id, grupo, texto, feito: 0, posicao: Number(max ?? -1) + 1 });
      await registrarAtividade(tx, a.cartao.id, "adicionou um item ao checklist");
    });
    await avisar(a);
    return voltar(req, res, a.cartao.id);
  });

  for (const [rota, excluir] of [[ROTAS.item_checklist_cartao, false], [ROTAS.excluir_item_cartao, true]]) {
    app.post(rota, exigirLogin, async (req, res) => {
      const a = await acesso(req, res);
      if (!a) return;
      const item = await banco.um("SELECT id FROM core_cartaoitem WHERE id = ? AND cartao_id = ?", [idDe(req.params.item), a.cartao.id]);
      if (!item) return naoEncontrado(res);
      if (excluir) await banco.executar("DELETE FROM core_cartaoitem WHERE id = ?", [item.id]);
      else await banco.executar("UPDATE core_cartaoitem SET feito = ? WHERE id = ?", [req.body.feito === "1" ? 1 : 0, item.id]);
      await registrarAtividade(banco, a.cartao.id, excluir ? "removeu um item do checklist" : "atualizou o checklist");
      await avisar(a);
      return voltar(req, res, a.cartao.id);
    });
  }

  app.post(ROTAS.arquivar_cartao, exigirLogin, async (req, res) => {
    const a = await acesso(req, res);
    if (!a) return;
    if (a.recebido_no_chat) return res.status(403).end();
    const arquivado = req.body.arquivado === "1" ? 1 : 0;
    await banco.transacao(async (tx) => {
      await tx.executar("UPDATE core_cartao SET arquivado = ?, atualizado_em = ? WHERE id = ?", [arquivado, agoraParaBanco(), a.cartao.id]);
      await registrarAtividade(tx, a.cartao.id, arquivado ? "arquivou o cartão" : "restaurou o cartão");
    });
    await avisar(a);
    return voltar(req, res, a.cartao.id);
  });

  // Trocar a cor sem abrir o formulario (o botao direito do quadro). So cor que
  // existe: as fixas do cartao e as criadas na paleta.
  app.post(ROTAS.cor_cartao, exigirLogin, async (req, res) => {
    const a = await acesso(req, res);
    if (!a) return;
    const cor = String(req.body.cor ?? "");
    const validas = (await paletaDeCores(banco, CORES_ANOTACAO)).map(([valor]) => valor);
    if (!validas.includes(cor)) return voltar(req, res, a.cartao.id, "Escolha uma das cores da lista.");
    await banco.executar("UPDATE core_cartao SET cor = ?, atualizado_em = ? WHERE id = ?", [cor, agoraParaBanco(), a.cartao.id]);
    await registrarAtividade(banco, a.cartao.id, "mudou a cor do cartão");
    await avisar(a);
    return voltar(req, res, a.cartao.id);
  });

  /**
   * Duplicar: uma copia logo abaixo do original, na mesma lista, com titulo
   * "... (cópia)", texto, tipo, cor, prioridade, prazo, etiquetas e o checklist
   * (desmarcado). Nao vao: imagens e anexos, comentarios, historico, responsavel,
   * "concluida" e "arquivado" — a copia nasce aberta e de quem duplicou.
   */
  app.post(ROTAS.duplicar_cartao, exigirLogin, async (req, res) => {
    const a = await acesso(req, res);
    if (!a) return;
    // Quem so recebeu o cartao pelo chat nao cria cartoes no quadro dos outros.
    if (a.recebido_no_chat) return res.status(403).end();
    const novo = await banco.transacao(async (tx) => {
      const original = await tx.um("SELECT * FROM core_cartao WHERE id = ?", [a.cartao.id]);
      if (!original) return null;
      await tx.executar("UPDATE core_cartao SET posicao = posicao + 1 WHERE lista_id = ? AND posicao > ?", [original.lista_id, original.posicao]);
      const agora = agoraParaBanco();
      const { id: _id, ...campos } = original;
      const id = await tx.inserir("core_cartao", {
        ...campos,
        titulo: `${String(original.titulo).slice(0, 192)} (cópia)`,
        posicao: original.posicao + 1,
        imagem: "", concluida: 0, arquivado: 0, responsavel_id: null,
        criado_por_id: req.usuario.id, criado_em: agora, atualizado_em: agora,
      });
      const itens = await tx.consultar("SELECT grupo, texto, posicao FROM core_cartaoitem WHERE cartao_id = ? ORDER BY posicao, id", [original.id]);
      for (const item of itens) await tx.inserir("core_cartaoitem", { cartao_id: id, grupo: item.grupo, texto: item.texto, feito: 0, posicao: item.posicao });
      return id;
    });
    if (!novo) return naoEncontrado(res);
    await registrarAtividade(banco, novo, `duplicou o cartão de “${a.cartao.titulo}”`);
    await gravar.avisar(a.quadro.id, { cartaoId: novo });
    return voltar(req, res, novo);
  });

  app.post(ROTAS.atribuir_cartao, exigirLogin, async (req, res) => {
    const a = await acesso(req, res);
    if (!a) return;
    const id = idDe(req.body.conta);
    const contas = await contasDoCartao(banco, a.cartao.id);
    if (req.body.conta && (!id || !contas.some((c) => c.id === id))) return voltar(req, res, a.cartao.id, "Escolha alguém que já tenha acesso à demanda.");
    await banco.executar("UPDATE core_cartao SET responsavel_id = ?, atualizado_em = ? WHERE id = ?", [id, agoraParaBanco(), a.cartao.id]);
    await registrarAtividade(banco, a.cartao.id, "atualizou o responsável");
    await avisar(a);
    // So o novo responsavel e avisado: "Ana atribuiu “X” a você".
    if (id) await notificarDemanda(banco, hub, { cartaoId: a.cartao.id, autor: req.usuario, frase: `atribuiu “${a.cartao.titulo}” a você`, contas: [id] });
    return voltar(req, res, a.cartao.id);
  });

  app.post(ROTAS.enviar_cartao_chat, exigirAba("chat"), async (req, res) => {
    const a = await acesso(req, res, "ver");
    if (!a) return;
    const outra = idDe(req.body.conta);
    const texto = String(req.body.texto ?? "").trim();
    const editar = req.body.papel === "editor";
    if (editar && !a.pode_editar) return res.status(403).end();
    if ([...texto].length > 2000) return voltar(req, res, a.cartao.id, "A mensagem deve ter até 2.000 caracteres.");
    const conversaId = await gravarChat.abrirDireta(req.usuario, outra);
    if (!conversaId) return voltar(req, res, a.cartao.id, "Escolha uma pessoa ativa para enviar a demanda.");
    const enviou = await gravarChat.enviar(req.usuario, { id: conversaId, tipo: "direta" }, texto, { tipo: "cartao", ref_id: a.cartao.id, ref_edicao: editar });
    if (!enviou) return voltar(req, res, a.cartao.id, "Não foi possível enviar a demanda.");
    await registrarAtividade(banco, a.cartao.id, editar ? "compartilhou a demanda no chat com edição" : "compartilhou a demanda no chat para leitura");
    await avisar(a);
    return res.redirect(url("conversa", conversaId));
  });
}
