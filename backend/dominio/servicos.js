// Gravar, com aviso.
//
// Toda gravacao do painel passa por aqui: grava no banco e, so se deu certo,
// avisa quem esta olhando (canal de tempo real). E este o ponto que faz "mudou
// para um, muda para todos" — nenhuma tela precisa lembrar de avisar.

import { randomUUID } from "node:crypto";
import { ehVideo } from "../arquivos.js";

import { autorAtual } from "./autor.js";
import { MODELOS } from "./modelos.js";
import { notificarAgenda } from "./notificacoes.js";
import * as repositorio from "./repositorio.js";
import { agoraParaBanco } from "./tempo.js";

// Como cada modelo aparece na frase do aviso ("Ana criou a demanda ..."):
// [com o nome do registro, sem o nome]. Modelo fora daqui nao gera frase.
// (Os cartoes dos quadros montam a frase deles em dominio/quadros.js.)
const NA_FRASE = {
  itemagenda: ["o item da agenda", "um item da agenda"],
  trabalho: ["o trabalho", "um trabalho da esteira"],
  etapa: ["a etapa", "uma etapa da esteira"],
  aviso: ["o aviso", "um aviso no mural"],
  projeto: ["o projeto", "um projeto"],
  arquivo: ["o arquivo", "um arquivo"],
  influenciador: ["o influenciador", "um influenciador"],
  perfil: ["o perfil", "um perfil corporativo"],
  responsavel: ["a pessoa", "uma pessoa da equipe"],
};
const cortar = (texto, n = 60) => (texto.length > n ? `${texto.slice(0, n - 1)}…` : texto);

// Onde moram as imagens de cada modelo que tem imagens. So estes:
// o nome da tabela entra no SQL, entao nunca vem de fora.
const IMAGENS = {
  cartao: { tabela: "core_anexocartao", coluna: "cartao_id", dono: "core_cartao" },
  itemagenda: { tabela: "core_anexoagenda", coluna: "item_id", dono: "core_itemagenda" },
};

// Modelos que só os membros de uma equipe veem: o aviso de tempo real vai sem frase.
const COM_EQUIPE = new Set(["projeto", "arquivo", "trabalho", "etapa"]);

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
    // Agenda e Visão geral têm assinantes de vários alcances. O título vai
    // somente pelo sino dos destinatários; aqui basta invalidar a leitura.
    // Projeto, arquivo, trabalho e etapa são de uma equipe (alcance-equipe.js), mas os
    // assuntos deles ("projetos", "arquivos", "visao") são de todo mundo: a frase com o
    // título chegava a quem não vê o registro (revisão de segurança de 11/11/2026).
    if (chave === "itemagenda" || COM_EQUIPE.has(chave) || !acao || !autor || !nomes) return hub.publicarVarios(assuntos);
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
        if (chave === "itemagenda") await notificarAgenda(banco, hub, { depois: await repositorio.obter(banco, chave, id), autor: autorAtual(), acao: "adicionou" });
        return { ok: true, id };
      } catch (erro) {
        if (repositorio.ehViolacaoDeUnico(erro)) return { ok: false, unico: true };
        throw erro;
      }
    },

    /** { ok: true, versao } | { ok: false, conflito|inexistente|unico: true } */
    async atualizar(chave, id, valores, opcoes) {
      try {
        const antes = chave === "itemagenda" ? await repositorio.obter(banco, chave, id) : null;
        const r = await repositorio.atualizar(banco, chave, id, valores, opcoes);
        if (r.ok) avisar(chave, id, { verbo: "alterou", nome: nomeDe(valores) });
        if (r.ok && antes) await notificarAgenda(banco, hub, { antes, depois: await repositorio.obter(banco, chave, id), autor: autorAtual() });
        return r;
      } catch (erro) {
        if (repositorio.ehViolacaoDeUnico(erro)) return { ok: false, unico: true };
        throw erro;
      }
    },

    async excluir(chave, id) {
      const antes = chave === "itemagenda" ? await repositorio.obter(banco, chave, id) : null;
      const apagou = await repositorio.excluir(banco, chave, id);
      if (apagou) avisar(chave, id, { verbo: "excluiu" });
      if (apagou && antes) await notificarAgenda(banco, hub, { antes, autor: autorAtual(), acao: "excluiu" });
      return apagou;
    },

    // ------------------------------------------------ imagens (cartao e agenda)
    //
    // A capa (core_cartao.imagem / core_itemagenda.imagem) muda sem mexer em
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
        const capa = arquivos.find((a) => !ehVideo(a.arquivo));
        if (capa) {
          await tx.executar(`UPDATE ${im.dono} SET imagem = ? WHERE id = ? AND imagem = ''`, [capa.arquivo, donoId]);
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
        if (!anexo || ehVideo(anexo.arquivo)) return false;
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
        if (chave === "cartao") await tx.executar("UPDATE core_cartaolink SET estado = 'removido', arquivo = '' WHERE cartao_id = ? AND arquivo = ?", [donoId, achado.arquivo]);
        await tx.executar(`DELETE FROM ${im.tabela} WHERE id = ?`, [anexoId]);
        await tx.executar(`UPDATE ${im.dono} SET imagem = '' WHERE id = ? AND imagem = ?`, [donoId, achado.arquivo]);
        return achado;
      });
      if (anexo) avisar(chave, donoId);
      return anexo;
    },

    /**
     * Leva o item da agenda para outro dia (arrastar o cartao) — so se ele ainda
     * estiver no dia que a pessoa viu: dois cliques rapidos (ou duas pessoas)
     * nao andam dois dias.
     */
    async moverItemAgenda(id, de, para) {
      const antes = await repositorio.obter(banco, "itemagenda", id);
      const r = await banco.executar(
        "UPDATE core_itemagenda SET data = ?, atualizado_em = ? WHERE id = ? AND data = ?",
        [para, agoraParaBanco(), id, de],
      );
      if (r.alterados === 1) {
        const item = await banco.um("SELECT titulo FROM core_itemagenda WHERE id = ?", [id]);
        const [ano, mes, dia] = String(para).split("-");
        avisar("itemagenda", id, { verbo: "passou", nome: item?.titulo, complemento: `para ${dia}/${mes}/${ano}` });
        await notificarAgenda(banco, hub, { antes, depois: { ...antes, data: para }, autor: autorAtual(), acao: "reagendou" });
      }
      return r.alterados === 1;
    },
  };
}
