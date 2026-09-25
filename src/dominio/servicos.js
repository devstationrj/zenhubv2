// Gravar, com aviso.
//
// Toda gravacao do painel passa por aqui: grava no banco e, so se deu certo,
// avisa quem esta olhando (canal de tempo real). E este o ponto que faz "mudou
// para um, muda para todos" — nenhuma tela precisa lembrar de avisar.

import { MODELOS } from "./modelos.js";
import * as repositorio from "./repositorio.js";
import { agoraParaBanco } from "./tempo.js";

export function criarServicos({ banco, hub }) {
  function avisar(chave, id) {
    const modelo = MODELOS[chave];
    const assuntos = [...modelo.assuntos];
    if (modelo.assuntoDoRegistro && id !== undefined && id !== null) assuntos.push(`${modelo.assuntoDoRegistro}:${id}`);
    hub.publicarVarios(assuntos);
  }

  return {
    /** Devolve { ok: true, id } ou { ok: false, unico: true } (duas pessoas criando o mesmo). */
    async criar(chave, valores) {
      try {
        const id = await repositorio.inserir(banco, chave, valores);
        avisar(chave, id);
        return { ok: true, id };
      } catch (erro) {
        if (repositorio.ehViolacaoDeUnico(erro)) return { ok: false, unico: true };
        throw erro;
      }
    },

    /** { ok: true, versao } | { ok: false, conflito|inexistente|unico: true } */
    async atualizar(chave, id, valores, opcoes) {
      try {
        const r = await repositorio.atualizar(banco, chave, id, valores, opcoes);
        if (r.ok) avisar(chave, id);
        return r;
      } catch (erro) {
        if (repositorio.ehViolacaoDeUnico(erro)) return { ok: false, unico: true };
        throw erro;
      }
    },

    async excluir(chave, id) {
      const apagou = await repositorio.excluir(banco, chave, id);
      if (apagou) avisar(chave, id);
      return apagou;
    },

    /** Uma linha na linha do tempo da demanda: comentario, mudanca de etapa ou alteracao. */
    async registrarMovimento(demandaId, usuarioId, tipo, texto) {
      await banco.inserir("core_movimento", {
        tipo, texto, criado_em: agoraParaBanco(), demanda_id: demandaId, usuario_id: usuarioId ?? null,
      });
      hub.publicar(`demanda:${demandaId}`);
    },

    /**
     * Anda a demanda para outra etapa — so se ela ainda estiver na etapa que a
     * pessoa viu. Dois cliques rapidos (ou duas pessoas) nao andam duas casas.
     */
    async moverEtapa(id, de, para) {
      const r = await banco.executar(
        "UPDATE core_demanda SET etapa = ?, atualizado_em = ? WHERE id = ? AND etapa = ?",
        [para, agoraParaBanco(), id, de],
      );
      if (r.alterados === 1) avisar("demanda", id);
      return r.alterados === 1;
    },
  };
}
