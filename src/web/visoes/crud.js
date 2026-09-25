// As tres telas de todo cadastro: criar, editar e excluir.
//
// Sao as mesmas para a demanda, o item da agenda e os sete cadastros simples.
// O que muda de um para o outro chega numa "ficha" (ver os que a usam):
//
//   chave         o modelo (dominio/modelos.js)
//   definicao     o formulario (web/definicoes.js)
//   aba, singular, artigo, volta, texto, descreve   como aparece na tela
//   comImagem     aceita a arte (so a demanda)
//   extras        valores fixos gravados junto (ex.: a metrica lancada aqui e sempre "manual")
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
import { conferirImagem, guardarImagem, apagarImagem } from "../uploads.js";
import { destinoSeguro, idDe, naoEncontrado } from "./comum.js";

const MENSAGEM_DE_CONFLITO_UNICO = "Alguém acabou de criar um registro igual a este. Confira a lista antes de salvar de novo.";

function titulo(ficha, prefixo) {
  const artigo = ficha.artigo === "a" ? "Nova" : "Novo";
  return prefixo === "novo" ? `${artigo} ${ficha.singular}` : `Editar ${ficha.singular}`;
}

/** Confere o arquivo da arte (se veio) e diz o que fazer com ele depois de gravar. */
function planoDaImagem(ficha, form, req) {
  const plano = { nova: null, limpar: false };
  if (!ficha.comImagem) return plano;
  if (req.arquivoRecusado) form.erros.imagem = [req.arquivoRecusado];
  else if (req.arquivo) {
    const c = conferirImagem(req.arquivo.buffer);
    if (c.erro) form.erros.imagem = [c.erro];
    else plano.nova = { ext: c.ext, buffer: req.arquivo.buffer };
  } else if (req.body["imagem-limpar"]) plano.limpar = true;
  return plano;
}

export function fluxoDeCriacao(ctx, ficha) {
  const { banco, config, servicos } = ctx;
  const definicao = DEFINICOES[ficha.definicao];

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
      if (!form.temErros) {
        let caminho = "";
        if (plano.nova) caminho = await guardarImagem(config.pastaMidia, plano.nova.buffer, plano.nova.ext);
        const valores = { ...form.valores, ...(ficha.comImagem ? { imagem: caminho } : {}), ...ficha.extras };

        const r = await servicos.criar(ficha.chave, valores);
        if (r.ok) {
          await ficha.aoCriar?.({ id: r.id, req });
          const padrao = ficha.destinoDepoisDeCriar?.(r.id) ?? url(ficha.volta);
          return res.redirect(destinoSeguro(req, padrao));
        }
        await apagarImagem(config.pastaMidia, caminho);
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
  const definicao = DEFINICOES[ficha.definicao];

  return async (req, res) => {
    const id = idDe(req.params.pk);
    let instancia = id ? await repositorio.obter(banco, ficha.chave, id) : null;
    if (!instancia) return naoEncontrado(res);

    const enviado = req.method === "POST";
    const antes = ficha.retrato ? await ficha.retrato(id) : null;
    const form = new Formulario(banco, definicao, { dados: enviado ? req.body : null, instancia, usuario: req.usuario });
    await form.carregar();

    let conflitou = false;
    if (enviado && (await form.validar())) {
      const plano = planoDaImagem(ficha, form, req);
      if (!form.temErros) {
        let caminho = null;
        if (plano.nova) caminho = await guardarImagem(config.pastaMidia, plano.nova.buffer, plano.nova.ext);
        const valores = { ...form.valores, ...ficha.extras };
        if (ficha.comImagem && (plano.nova || plano.limpar)) valores.imagem = caminho ?? "";

        // A versao vem escondida no formulario. Sem ela (tela antiga, robo) nao ha trava.
        const versao = req.body.versao || null;
        const r = await servicos.atualizar(ficha.chave, id, valores, { versao });

        if (r.ok) {
          if (ficha.comImagem && (plano.nova || plano.limpar)) await apagarImagem(config.pastaMidia, instancia.imagem);
          await ficha.aoEditar?.({ id, antes, req });
          const padrao = ficha.destinoDepoisDeEditar?.(id) ?? url(ficha.volta);
          return res.redirect(destinoSeguro(req, padrao));
        }

        await apagarImagem(config.pastaMidia, caminho);
        if (r.inexistente) return naoEncontrado(res, "Este registro foi apagado enquanto voce editava.");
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

    if (req.method === "POST") {
      if (await servicos.excluir(ficha.chave, id)) {
        if (ficha.comImagem) await apagarImagem(config.pastaMidia, instancia.imagem);
        await ficha.aoExcluir?.({ id, instancia, req });
      }
      return res.redirect(ficha.destinoDepoisDeExcluir?.(id) ?? url(ficha.volta));
    }

    return res.renderizar("paginas/confirmar_exclusao.html", {
      aba: ficha.aba,
      titulo: `Excluir ${ficha.singular}`,
      subtitulo: "confirme antes — nao da para desfazer",
      objeto_texto: ficha.texto(instancia, config.fuso),
      descricao: ficha.descreve(instancia, config.fuso),
      voltar_para: ficha.voltarDaExclusao(id),
    });
  };
}
