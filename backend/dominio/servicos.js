// Gravar, com aviso.
//
// Toda gravacao do painel passa por aqui: grava no banco e, so se deu certo,
// avisa quem esta olhando (canal de tempo real). E este o ponto que faz "mudou
// para um, muda para todos" — nenhuma tela precisa lembrar de avisar.

import { randomUUID } from "node:crypto";

import { autorAtual } from "./autor.js";
import { ETAPAS, MODELOS } from "./modelos.js";
import * as repositorio from "./repositorio.js";
import { agoraParaBanco } from "./tempo.js";

// Como cada modelo aparece na frase do aviso ("Ana criou a demanda ..."):
// [com o nome do registro, sem o nome]. Modelo fora daqui nao gera frase.
const NA_FRASE = {
  demanda: ["a demanda", "uma demanda"],
  itemagenda: ["o item da agenda", "um item da agenda"],
  projeto: ["o projeto", "um projeto"],
  arquivo: ["o arquivo", "um arquivo"],
  influenciador: ["o influenciador", "um influenciador"],
  perfil: ["o perfil", "um perfil corporativo"],
  responsavel: ["a pessoa", "uma pessoa da equipe"],
};
const cortar = (texto, n = 60) => (texto.length > n ? `${texto.slice(0, n - 1)}…` : texto);

// Onde moram as imagens de cada modelo que tem imagens. So estes dois:
// o nome da tabela entra no SQL, entao nunca vem de fora.
const IMAGENS = {
  demanda: { tabela: "core_anexo", coluna: "demanda_id", dono: "core_demanda" },
  itemagenda: { tabela: "core_anexoagenda", coluna: "item_id", dono: "core_itemagenda" },
};

export function criarServicos({ banco, hub }) {
  /**
   * Avisa quem acompanha os assuntos do modelo. Com `acao` (e havendo alguem
   * logado fazendo o pedido), o aviso leva uma frase — "Ana moveu a demanda
   * “X” para Aprovação" — que a tela dos OUTROS mostra num cantinho
   * (static/js/tempo-real.js). `por` e o id de quem fez, para a propria
   * pessoa nao ser avisada do que acabou de fazer.
   */
  function avisar(chave, id, acao = null) {
    const modelo = MODELOS[chave];
    const assuntos = [...modelo.assuntos];
    if (modelo.assuntoDoRegistro && id !== undefined && id !== null) assuntos.push(`${modelo.assuntoDoRegistro}:${id}`);

    const autor = autorAtual();
    const nomes = NA_FRASE[chave];
    if (!acao || !autor || !nomes) return hub.publicarVarios(assuntos);
    const nome = String(acao.nome ?? "").trim();
    const oQue = nome ? `${nomes[0]} “${cortar(nome)}”` : nomes[1];
    const texto = `${autor.nome || autor.username} ${acao.verbo} ${oQue}${acao.complemento ? ` ${acao.complemento}` : ""}`;
    return hub.publicarVarios(assuntos, { novidade: { id: randomUUID(), por: autor.id, texto } });
  }
  const nomeDe = (valores) => valores?.titulo ?? valores?.nome ?? "";

  return {
    /** Devolve { ok: true, id } ou { ok: false, unico: true } (duas pessoas criando o mesmo). */
    async criar(chave, valores) {
      try {
        const id = await repositorio.inserir(banco, chave, valores);
        avisar(chave, id, { verbo: "criou", nome: nomeDe(valores) });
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
        if (r.ok) avisar(chave, id, { verbo: "alterou", nome: nomeDe(valores) });
        return r;
      } catch (erro) {
        if (repositorio.ehViolacaoDeUnico(erro)) return { ok: false, unico: true };
        throw erro;
      }
    },

    async excluir(chave, id) {
      const apagou = await repositorio.excluir(banco, chave, id);
      if (apagou) avisar(chave, id, { verbo: "excluiu" });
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
      if (r.alterados === 1) {
        const item = await banco.um("SELECT titulo FROM core_itemagenda WHERE id = ?", [id]);
        const [ano, mes, dia] = String(para).split("-");
        avisar("itemagenda", id, { verbo: "passou", nome: item?.titulo, complemento: `para ${dia}/${mes}/${ano}` });
      }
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
      if (r.alterados === 1) {
        const demanda = await banco.um("SELECT titulo FROM core_demanda WHERE id = ?", [id]);
        const etapa = ETAPAS.find(([valor]) => valor === para)?.[1] ?? para;
        avisar("demanda", id, { verbo: "moveu", nome: demanda?.titulo, complemento: `para ${etapa}` });
      }
      return r.alterados === 1;
    },
  };
}
