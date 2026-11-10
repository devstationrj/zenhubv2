// As imagens de um registro, como no Trello: o cartao dos quadros e o item da
// agenda juntam quantas imagens precisarem, e uma delas e a capa que aparece no
// cartao. A primeira que chega vira capa.
//
// As tres rotas (anexar, por/tirar capa, remover) sao as mesmas para os dois;
// o que muda chega em `cfg`:
//
//   chave          o modelo ("cartao" | "itemagenda")
//   pasta          onde as imagens vao, dentro de media/
//   rotas          { anexar, capa, excluir } — nomes em rotas.js
//   detalhe(id)    a tela do registro, para onde se volta
//   exigir         o porteiro da rota (padrao: exigirEdicao, o grupo da conta)
//   podeMexer(req, id)  se esta conta mexe neste registro (padrao: o registro
//                  existir). O cartao usa o papel da conta no quadro.
//   depois(id)     depois de qualquer mudanca (o cartao avisa o quadro dele)

import * as repositorio from "../../dominio/repositorio.js";
import { ROTAS } from "../rotas.js";
import { exigirEdicao } from "../seguranca.js";
import {
  apagarImagem, conferirImagem, guardarImagem, IMAGENS_POR_ENVIO, nomeParaMostrar, TAMANHO_MAXIMO_DA_ARTE,
  TAMANHO_MAXIMO_DO_VIDEO,
} from "../uploads.js";
import { idDe, naoEncontrado } from "./comum.js";

// Envio de imagem recusado: a tela do detalhe mostra o motivo (?imagens=<codigo>).
// Recusa e sempre do envio inteiro — nada de "anexei 3 das 5", que obriga a
// pessoa a descobrir quais faltaram.
export const AVISOS_DE_IMAGEM = {
  formato: "Anexe imagens PNG, JPEG, GIF ou WebP e vídeos MP4, MOV ou WebM. Nada foi anexado.",
  grande: `Imagens podem ter até ${TAMANHO_MAXIMO_DA_ARTE / 1024 / 1024} MB e vídeos até ${TAMANHO_MAXIMO_DO_VIDEO / 1024 / 1024} MB. Nada foi anexado.`,
  muitas: `Envie no máximo ${IMAGENS_POR_ENVIO} imagens ou vídeos por vez. Nada foi anexado.`,
  nenhuma: "Escolha pelo menos uma imagem ou vídeo.",
  falha: "Não foi possível guardar os arquivos. Nada foi anexado; tente novamente.",
};

/** O que o bloco de imagens (parciais/_imagens.html) precisa para montar os formularios. */
export function rotasDasImagens(cfg, id) {
  return { dono: id, anexar: cfg.rotas.anexar, capa: cfg.rotas.capa, excluir: cfg.rotas.excluir };
}

export function registrarImagens(app, ctx, cfg) {
  const { banco, config, servicos } = ctx;
  const exigir = cfg.exigir ?? exigirEdicao;
  const podeMexer = cfg.podeMexer ?? ((req, id) => repositorio.existe(banco, cfg.chave, id));

  /** Anexa uma ou mais imagens (campo "imagem", varios arquivos). Tudo ou nada. */
  app.post(ROTAS[cfg.rotas.anexar], exigir, async (req, res) => {
    const id = idDe(req.params.pk);
    if (!id || !(await podeMexer(req, id))) return naoEncontrado(res);
    const voltar = (codigo) => res.redirect(`${cfg.detalhe(id)}${codigo ? `?imagens=${codigo}` : ""}#imagens`);

    if (req.motivoDaRecusa) return voltar(req.motivoDaRecusa);
    if (!req.arquivos.length && !req.anexos?.length) return voltar("nenhuma");
    const conferidas = req.arquivos.map((a) => ({ ...a, ...conferirImagem(a.buffer) }));
    if (conferidas.some((a) => a.erro)) return voltar("formato");
    if (res.destroyed) return;

    const guardadas = [...(req.anexos ?? [])];
    req.midiasEmGravacao = true;
    try {
      for (const a of conferidas) {
        guardadas.push({
          arquivo: await guardarImagem(config.pastaMidia, a.buffer, a.ext, new Date(), cfg.pasta),
          nome: nomeParaMostrar(a.nome),
        });
      }
      await servicos.anexarImagens(cfg.chave, id, req.usuario.id, guardadas);
      req.midiasConsumidas = true;
      req.midiasEmGravacao = false;
    } catch (erro) {
      // Registro apagado no meio, disco cheio...: nada fica pela metade no disco.
      for (const g of guardadas) await apagarImagem(config.pastaMidia, g.arquivo);
      req.midiasEmGravacao = false;
      throw erro;
    }

    await cfg.depois?.(id);
    return voltar(null);
  });

  /** Poe esta imagem de capa (acao=tirar tira a capa do cartao, sem apagar a imagem). */
  app.post(ROTAS[cfg.rotas.capa], exigir, async (req, res) => {
    const id = idDe(req.params.pk);
    const anexo = idDe(req.params.anexo);
    if (!id || !anexo || !(await podeMexer(req, id))) return naoEncontrado(res);
    const ok = await servicos.definirCapa(cfg.chave, id, req.body.acao === "tirar" ? null : anexo);
    if (!ok) return naoEncontrado(res);
    await cfg.depois?.(id);
    return res.redirect(`${cfg.detalhe(id)}#imagens`);
  });

  /** Tira a imagem do registro e apaga o arquivo do disco. */
  app.post(ROTAS[cfg.rotas.excluir], exigir, async (req, res) => {
    const id = idDe(req.params.pk);
    const anexoId = idDe(req.params.anexo);
    const anexo = id && anexoId && (await podeMexer(req, id)) ? await servicos.removerAnexo(cfg.chave, id, anexoId) : null;
    if (!anexo) return naoEncontrado(res);
    await apagarImagem(config.pastaMidia, anexo.arquivo);
    await cfg.depois?.(id);
    return res.redirect(`${cfg.detalhe(id)}#imagens`);
  });
}

/** Quem arrasta o cartao pede por fetch e so quer saber se deu: 204, ou 409 se alguem mexeu antes. */
export function respostaDeMover(req, res, moveu, voltar) {
  if (req.get("X-Requested-With") === "fetch") return res.status(moveu ? 204 : 409).end();
  return res.redirect(voltar);
}
