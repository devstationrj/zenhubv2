// As tres telas de todo cadastro: criar, editar e excluir.
//
// Sao as mesmas para a demanda, o item da agenda e os sete cadastros simples.
// O que muda de um para o outro chega numa "ficha" (ver os que a usam):
//
//   chave         o modelo (dominio/modelos.js)
//   definicao     o formulario (web/definicoes.js)
//   aba, singular, artigo, volta, texto, descreve   como aparece na tela
//   comImagem     aceita a imagem de capa ao criar (demanda e agenda); as outras
//                 imagens sao anexadas depois, fora do formulario
//   pastaImagem   onde a imagem vai, dentro de media/ (padrao "quadros")
//   imagemPropria { campo, pasta }: UMA imagem guardada na propria linha (a foto da
//                 pessoa). Entra ao criar, e ao editar pode ser trocada ou removida
//   arquivos(id)  imagens do registro no disco, para apagar junto na exclusao
//   extras        valores fixos gravados junto (ex.: a metrica lancada aqui e sempre "manual")
//   automaticos(req)  valores que dependem de quem salva (o responsavel da demanda e da agenda)
//   podeMexer(req, instancia)  se esta conta alcanca este registro; false = 404, como se
//                 nao existisse (a agenda usa a regra de quem ve o item)
//   presenca      prefixo de "quem esta editando" (ex.: "demanda")
//   iniciais(req) valores sugeridos no formulario novo
//   destinoDepoisDeCriar(id) / destinoDepoisDeEditar(id) / destinoDepoisDeExcluir(id)
//   urlExcluir(id)         de onde se chega na tela de exclusao
//   voltarDaExclusao(id)   para onde o "Cancelar" da exclusao aponta
//   retrato / aoCriar / aoEditar / aoExcluir   ganchos (a demanda anota o historico)
//
// Regras que valem para todos:
//   - quem grava e sempre a rota, atras de exigirEdicao;
//   - editar confere a "versao" que a pessoa viu: se outra pessoa gravou no meio,
//     nada e sobrescrito e a tela mostra o que ela digitou junto com o aviso;
//   - depois de salvar, volta para onde a pessoa estava (?next=, so se for deste site).

import * as repositorio from "../../dominio/repositorio.js";
import { Formulario } from "../formulario.js";
import { DEFINICOES } from "../definicoes.js";
import { url } from "../rotas.js";
import { conferirImagem, guardarImagem, apagarImagem, nomeParaMostrar } from "../uploads.js";
import { tipoDoAnexo } from "../../arquivos.js";
import { destinoSeguro, idDe, naoEncontrado } from "./comum.js";

const MENSAGEM_DE_CONFLITO_UNICO = "Alguém acabou de criar um registro igual a este. Confira a lista antes de salvar de novo.";

function titulo(ficha, prefixo) {
  const artigo = ficha.artigo === "a" ? "Nova" : "Novo";
  return prefixo === "novo" ? `${artigo} ${ficha.singular}` : `Editar ${ficha.singular}`;
}

/** Confere a imagem (a capa, ou a imagem propria do cadastro), se veio. Devolve o que gravar depois, ou null. */
function planoDaImagem(ficha, form, req) {
  if (!ficha.comImagem && !ficha.imagemPropria) return null;
  const campo = ficha.imagemPropria?.campo ?? "imagem";
  if (req.arquivoRecusado) form.erros[campo] = [req.arquivoRecusado];
  else if (req.arquivo) {
    const c = conferirImagem(req.arquivo.buffer);
    if (c.erro) form.erros[campo] = [c.erro];
    else return { ext: c.ext, buffer: req.arquivo.buffer, nome: nomeParaMostrar(req.arquivo.nome) };
  }
  return null;
}

/**
 * O documento proprio do cadastro (ficha.documentoProprio = { campo, pasta }, 05/11/2026):
 * o arquivo anexado na aba Arquivos. Qualquer tipo que o chat aceita (PDF, documento,
 * planilha, apresentacao, ZIP, audio, imagem, video), conferido pelos primeiros bytes
 * e pela extensao; o nome original e o tamanho vao em <campo>_nome e <campo>_tamanho.
 */
function planoDoDocumento(ficha, form, req) {
  if (!ficha.documentoProprio) return null;
  const campo = ficha.documentoProprio.campo;
  if (req.documentoRecusado) form.erros[campo] = [req.documentoRecusado];
  else if (req.documento) {
    const t = tipoDoAnexo(req.documento.buffer.subarray(0, 32), req.documento.nome);
    if (t.erro) form.erros[campo] = ["Esse tipo de arquivo não entra. Mande PDF, documento, planilha, apresentação, ZIP, áudio, imagem ou vídeo."];
    else return { ext: t.ext, buffer: req.documento.buffer, nome: nomeParaMostrar(req.documento.nome), tamanho: req.documento.buffer.length };
  }
  return null;
}
const camposDoDocumento = (ficha, caminho, plano) => (ficha.documentoProprio ? {
  [ficha.documentoProprio.campo]: caminho,
  [`${ficha.documentoProprio.campo}_nome`]: plano?.nome ?? "",
  [`${ficha.documentoProprio.campo}_tamanho`]: plano?.tamanho ?? 0,
} : {});

export function fluxoDeCriacao(ctx, ficha) {
  const { banco, config, servicos } = ctx;
  const definicao = typeof ficha.definicao === "object" ? ficha.definicao : DEFINICOES[ficha.definicao];

  return async (req, res) => {
    const enviado = req.method === "POST";
    const form = new Formulario(banco, definicao, {
      dados: enviado ? req.body : null,
      usuario: req.usuario,
      iniciais: ficha.iniciais?.(req) ?? {},
    });
    await form.carregar();

    if (enviado && (await form.validar())) {
      const plano = planoDaImagem(ficha, form, req);
      const documento = planoDoDocumento(ficha, form, req);
      if (!form.temErros) {
        let caminho = "";
        let caminhoDoDocumento = "";
        const pasta = ficha.imagemPropria?.pasta ?? ficha.pastaImagem;
        if (plano) caminho = await guardarImagem(config.pastaMidia, plano.buffer, plano.ext, new Date(), pasta);
        if (documento) caminhoDoDocumento = await guardarImagem(config.pastaMidia, documento.buffer, documento.ext, new Date(), ficha.documentoProprio.pasta);
        const valores = {
          ...form.valores,
          ...(ficha.comImagem ? { imagem: "" } : {}),
          ...(ficha.imagemPropria ? { [ficha.imagemPropria.campo]: caminho } : {}),
          ...camposDoDocumento(ficha, caminhoDoDocumento, documento),
          ...ficha.extras,
          ...(await ficha.automaticos?.(req)),
        };

        const r = await servicos.criar(ficha.chave, valores);
        if (r.ok) {
          await ficha.aoCriar?.({ id: r.id, req, imagem: caminho ? { arquivo: caminho, nome: plano.nome } : null });
          const padrao = ficha.destinoDepoisDeCriar?.(r.id) ?? url(ficha.volta);
          return res.redirect(destinoSeguro(req, padrao));
        }
        await apagarImagem(config.pastaMidia, caminho);
        await apagarImagem(config.pastaMidia, caminhoDoDocumento);
        form.erroGeral(MENSAGEM_DE_CONFLITO_UNICO);
      }
    }

    return res.renderizar("paginas/formulario.html", {
      aba: ficha.aba,
      titulo: ficha.tituloNovo ?? titulo(ficha, "novo"),
      subtitulo: ficha.subtituloNovo ?? "preencha e salve — volta para a lista depois",
      form,
      campos: form.campos(),
      voltar_para: destinoSeguro(req, url(ficha.volta)),
    });
  };
}

export function fluxoDeEdicao(ctx, ficha) {
  const { banco, config, servicos } = ctx;
  const definicao = typeof ficha.definicao === "object" ? ficha.definicao : DEFINICOES[ficha.definicao];

  return async (req, res) => {
    const id = idDe(req.params.pk);
    let instancia = id ? await repositorio.obter(banco, ficha.chave, id) : null;
    if (!instancia) return naoEncontrado(res);
    if (ficha.podeMexer && !(await ficha.podeMexer(req, instancia))) return naoEncontrado(res);

    const enviado = req.method === "POST";
    const antes = ficha.retrato ? await ficha.retrato(id) : null;
    const form = new Formulario(banco, definicao, { dados: enviado ? req.body : null, instancia, usuario: req.usuario });
    await form.carregar();

    let conflitou = false;
    const plano = enviado && (await form.validar()) ? planoDaImagem(ficha, form, req) : null;
    const documento = enviado && !form.temErros ? planoDoDocumento(ficha, form, req) : null;
    if (enviado && !form.temErros) {
      const valores = { ...form.valores, ...ficha.extras, ...(await ficha.automaticos?.(req)) };

      // O documento anexado: chegou um novo (troca), ou pediram para tirar.
      const campoDoDocumento = ficha.documentoProprio?.campo;
      const documentoAnterior = campoDoDocumento ? instancia[campoDoDocumento] : "";
      let documentoNovo = "";
      if (documento) {
        documentoNovo = await guardarImagem(config.pastaMidia, documento.buffer, documento.ext, new Date(), ficha.documentoProprio.pasta);
        Object.assign(valores, camposDoDocumento(ficha, documentoNovo, documento));
      } else if (campoDoDocumento && req.body[`${campoDoDocumento}-limpar`]) {
        Object.assign(valores, camposDoDocumento(ficha, "", null));
      }

      // A imagem propria (a foto da pessoa): chegou uma nova, ou pediram para tirar.
      // Sem uma coisa nem outra, o campo nem entra na gravacao e a atual fica.
      const campoDaImagem = ficha.imagemPropria?.campo;
      const anterior = campoDaImagem ? instancia[campoDaImagem] : "";
      let nova = "";
      if (plano) {
        nova = await guardarImagem(config.pastaMidia, plano.buffer, plano.ext, new Date(), ficha.imagemPropria.pasta);
        valores[campoDaImagem] = nova;
      } else if (campoDaImagem && req.body[`${campoDaImagem}-limpar`]) {
        valores[campoDaImagem] = "";
      }

      // A versao vem escondida no formulario. Sem ela (tela antiga, robo) nao ha trava.
      const versao = req.body.versao || null;
      const r = await servicos.atualizar(ficha.chave, id, valores, { versao });
      // Nada fica sobrando no disco: a que saiu, se gravou; a que chegou, se nao gravou.
      if (campoDaImagem && campoDaImagem in valores) await apagarImagem(config.pastaMidia, r.ok ? anterior : nova);
      if (campoDoDocumento && campoDoDocumento in valores) await apagarImagem(config.pastaMidia, r.ok ? documentoAnterior : documentoNovo);

      if (r.ok) {
        await ficha.aoEditar?.({ id, antes, req });
        const padrao = ficha.destinoDepoisDeEditar?.(id) ?? url(ficha.volta);
        return res.redirect(destinoSeguro(req, padrao));
      }

      if (r.inexistente) return naoEncontrado(res, "Este registro foi apagado enquanto você editava.");
      if (r.conflito) {
        conflitou = true;
        // O que a pessoa digitou fica na tela; a versao passa a ser a de agora,
        // para "salvar de novo" valer depois que ela decidir.
        instancia = (await repositorio.obter(banco, ficha.chave, id)) ?? instancia;
        form.instancia = instancia;
      } else if (r.unico) {
        form.erroGeral(MENSAGEM_DE_CONFLITO_UNICO);
      }
    }

    return res.renderizar("paginas/formulario.html", {
      aba: ficha.aba,
      titulo: titulo(ficha, "editar"),
      subtitulo: ficha.texto(instancia, config.fuso),
      form,
      campos: form.campos(),
      objeto: instancia,
      versao: instancia.atualizado_em,
      conflitou,
      presenca_chave: ficha.presenca ? `${ficha.presenca}:${id}` : null,
      url_excluir: ficha.urlExcluir(id),
      voltar_para: destinoSeguro(req, ficha.destinoDepoisDeEditar?.(id) ?? url(ficha.volta)),
    });
  };
}

export function fluxoDeExclusao(ctx, ficha) {
  const { banco, config, servicos } = ctx;

  return async (req, res) => {
    const id = idDe(req.params.pk);
    const instancia = id ? await repositorio.obter(banco, ficha.chave, id) : null;
    if (!instancia) return naoEncontrado(res);
    if (ficha.podeMexer && !(await ficha.podeMexer(req, instancia))) return naoEncontrado(res);

    if (req.method === "POST") {
      const arquivos = (await ficha.arquivos?.(id)) ?? [];
      if (await servicos.excluir(ficha.chave, id)) {
        for (const arquivo of arquivos) await apagarImagem(config.pastaMidia, arquivo);
        await ficha.aoExcluir?.({ id, instancia, req });
      }
      return res.redirect(ficha.destinoDepoisDeExcluir?.(id) ?? url(ficha.volta));
    }

    return res.renderizar("paginas/confirmar_exclusao.html", {
      aba: ficha.aba,
      titulo: `Excluir ${ficha.singular}`,
      subtitulo: "confirme antes — não dá para desfazer",
      objeto_texto: ficha.texto(instancia, config.fuso),
      descricao: ficha.descreve(instancia, config.fuso),
      voltar_para: ficha.voltarDaExclusao(id),
    });
  };
}
