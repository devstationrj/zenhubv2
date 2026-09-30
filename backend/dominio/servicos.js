// Gravar, com aviso.
//
// Toda gravacao do painel passa por aqui: grava no banco e, so se deu certo,
// avisa quem esta olhando (canal de tempo real). E este o ponto que faz "mudou
// para um, muda para todos" — nenhuma tela precisa lembrar de avisar.

import { MODELOS } from "./modelos.js";
import * as repositorio from "./repositorio.js";
import { agoraParaBanco } from "./tempo.js";

// Onde moram as imagens de cada modelo que tem imagens. So estes dois:
// o nome da tabela entra no SQL, entao nunca vem de fora.
const IMAGENS = {
  demanda: { tabela: "core_anexo", coluna: "demanda_id", dono: "core_demanda" },
  itemagenda: { tabela: "core_anexoagenda", coluna: "item_id", dono: "core_itemagenda" },
};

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

    // ------------------------------------------------ imagens (demanda e agenda)
    //
    // A capa (core_demanda.imagem / core_itemagenda.imagem) muda sem mexer em
    // atualizado_em: ela nao esta no formulario de editar, entao nao ha o que a
    // trava proteger — e quem estivesse editando o texto levaria um "nao salvei" a toa.

    /** Anexa imagens ja gravadas no disco. A primeira vira capa se o registro nao tem. Devolve os ids. */
    async anexarImagens(chave, donoId, usuarioId, arquivos) {
      const im = IMAGENS[chave];
      const ids = await banco.transacao(async (tx) => {
        const criados = [];
        for (const a of arquivos) {
          criados.push(await tx.inserir(im.tabela, {
            [im.coluna]: donoId, arquivo: a.arquivo, nome: a.nome, criado_em: agoraParaBanco(), usuario_id: usuarioId ?? null,
          }));
        }
        if (arquivos.length) {
          await tx.executar(`UPDATE ${im.dono} SET imagem = ? WHERE id = ? AND imagem = ''`, [arquivos[0].arquivo, donoId]);
        }
        return criados;
      });
      avisar(chave, donoId);
      return ids;
    },

    /** Poe (ou tira, com anexoId null) a capa. So aceita imagem que e mesmo deste registro. */
    async definirCapa(chave, donoId, anexoId) {
      const im = IMAGENS[chave];
      let arquivo = "";
      if (anexoId) {
        const anexo = await banco.um(`SELECT arquivo FROM ${im.tabela} WHERE id = ? AND ${im.coluna} = ?`, [anexoId, donoId]);
        if (!anexo) return false;
        arquivo = anexo.arquivo;
      }
      const r = await banco.executar(`UPDATE ${im.dono} SET imagem = ? WHERE id = ?`, [arquivo, donoId]);
      if (r.alterados === 1) avisar(chave, donoId);
      return r.alterados === 1;
    },

    /** Tira a imagem do registro (e da capa, se era ela). Devolve o anexo apagado, para a rota apagar o arquivo. */
    async removerAnexo(chave, donoId, anexoId) {
      const im = IMAGENS[chave];
      const anexo = await banco.transacao(async (tx) => {
        const achado = await tx.um(`SELECT * FROM ${im.tabela} WHERE id = ? AND ${im.coluna} = ?`, [anexoId, donoId]);
        if (!achado) return null;
        await tx.executar(`DELETE FROM ${im.tabela} WHERE id = ?`, [anexoId]);
        await tx.executar(`UPDATE ${im.dono} SET imagem = '' WHERE id = ? AND imagem = ?`, [donoId, achado.arquivo]);
        return achado;
      });
      if (anexo) avisar(chave, donoId);
      return anexo;
    },

    /**
     * Leva o item da agenda para outro dia (arrastar o cartao) — so se ele ainda
     * estiver no dia que a pessoa viu, pelo mesmo motivo do moverEtapa.
     */
    async moverItemAgenda(id, de, para) {
      const r = await banco.executar(
        "UPDATE core_itemagenda SET data = ?, atualizado_em = ? WHERE id = ? AND data = ?",
        [para, agoraParaBanco(), id, de],
      );
      if (r.alterados === 1) avisar("itemagenda", id);
      return r.alterados === 1;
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
