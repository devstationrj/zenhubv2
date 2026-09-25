// As telas de consulta (projetos, canais, influenciadores...) e as rotas
// genericas de cadastro dos sete modelos simples.

import * as consultas from "../../dominio/consultas.js";
import { CANAIS } from "../../dominio/modelos.js";
import { primeiroDoMes } from "../../dominio/tempo.js";
import { estado, INTEGRACOES, temColetaAutomatica } from "../../integracoes/registro.js";
import { avisosDaColeta } from "../../integracoes/servico.js";
import { CADASTROS, cadastroDe } from "../cadastros.js";
import { ROTAS, url } from "../rotas.js";
import { exigirEdicao, exigirLogin } from "../seguranca.js";
import { fluxoDeCriacao, fluxoDeEdicao, fluxoDeExclusao } from "./crud.js";
import { hojeDaEmpresa, naoEncontrado, paginaOuBloco } from "./comum.js";

export function registrarPaginas(app, ctx) {
  const { banco, config, env, coleta } = ctx;

  // -------------------------------------------------------------- projetos

  app.get(ROTAS.projetos, exigirLogin, async (req, res) =>
    paginaOuBloco(req, res, {
      pagina: "paginas/projetos.html",
      blocos: { principal: "parciais/_projetos.html" },
      dados: {
        aba: "projetos",
        titulo: "Projetos e arquivos",
        subtitulo: "projetos em andamento e onde ficam os arquivos",
        ...(await consultas.projetosEArquivos(banco)),
      },
    }));

  // ---------------------------------------------------------------- canais

  app.get(ROTAS.canais, exigirLogin, async (req, res) => {
    const canalDoGrafico = String(req.query.canal ?? "");
    return paginaOuBloco(req, res, {
      pagina: "paginas/canais.html",
      blocos: { principal: "parciais/_canais.html" },
      dados: {
        aba: "canais",
        titulo: "Canais e metricas",
        subtitulo: "desempenho por canal e periodo",
        cartoes: await consultas.cartoesDeCanal(banco),
        ...(await consultas.metricasEGrafico(banco, canalDoGrafico)),
        canais: CANAIS,
        canal_atual: canalDoGrafico,
        tem_automatica: temColetaAutomatica(env),
        // Quem abre depois de uma falha tambem precisa saber dela.
        avisos: coleta.ultimo().avisos,
      },
    });
  });

  /**
   * "Atualizar agora": busca nas APIs. Os freios (5 minutos de validade, piso de
   * 30 segundos) moram em integracoes/servico.js e valem aqui.
   * Quem so acompanha (Diretoria) nao dispara busca: o botao nem aparece para
   * ela, e a rota tambem barra.
   */
  app.post(ROTAS.atualizar_canais, exigirEdicao, async (req, res) => {
    try {
      const resultados = await coleta.coletar({ forcar: req.body.forcar === "1" });
      return res.json({
        ok: true,
        resultados,
        avisos: avisosDaColeta(resultados),
        mudou: resultados.some((r) => r.situacao === "gravado"),
      });
    } catch (erro) {
      ctx.registrar.error(`[coleta] erro inesperado: ${erro.stack ?? erro}`);
      return res.json({ ok: false, erro: "Nao consegui buscar agora.", resultados: [], avisos: [] });
    }
  });

  // ---------------------------------------------------------- listas simples

  const lista = (rota, aba, titulo, subtitulo, modelo, rotuloNovo, buscar) =>
    app.get(rota, exigirLogin, async (req, res) =>
      paginaOuBloco(req, res, {
        pagina: "paginas/lista_simples.html",
        blocos: { principal: "parciais/_lista.html" },
        dados: { aba, titulo, subtitulo, objetos: await buscar(banco), modelo, rotulo_novo: rotuloNovo },
      }));

  lista(ROTAS.influenciadores, "influenciadores", "Influenciadores",
    "contrato, entregas combinadas e status de cada parceiro", "influenciador", "Influenciador", consultas.influenciadores);
  lista(ROTAS.novelinhas, "novelinhas", "Novelinhas",
    "episodios em roteiro, gravacao, edicao e no ar", "novelinha", "Novelinha", consultas.novelinhas);
  lista(ROTAS.perfis, "perfis", "Perfis dos diretores",
    "meta de publicacoes por semana e o que ja saiu", "perfil", "Perfil", consultas.perfis);

  // ---------------------------------------------------------------- equipe

  app.get(ROTAS.equipe, exigirLogin, async (req, res) =>
    paginaOuBloco(req, res, {
      pagina: "paginas/equipe.html",
      blocos: { principal: "parciais/_equipe.html" },
      dados: {
        aba: "equipe",
        titulo: "Equipe",
        subtitulo: "quem aparece na lista de responsavel pelas demandas",
        ...(await consultas.equipe(banco)),
      },
    }));

  // -------------------------------------------------------------- conexoes

  /**
   * O que a central puxa sozinha e o que ainda depende de alguem colar uma chave
   * no .env. Nao chama API nenhuma — so compara o catalogo com o ambiente. E de
   * proposito: a tela abre rapido e nunca quebra porque um servico de fora caiu.
   */
  app.get(ROTAS.conexoes, exigirLogin, async (req, res) => {
    const colhido = await consultas.coletadoNoMes(banco, primeiroDoMes(hojeDaEmpresa(config)));
    const integracoes = INTEGRACOES.map((i) => {
      const [situacao, faltando] = estado(i, env);
      return { ...i, situacao, faltando, colhido: colhido[i.chave] ?? 0 };
    });
    const ligadas = integracoes.filter((i) => i.situacao === "configurada").length;
    return res.renderizar("paginas/conexoes.html", {
      aba: "conexoes",
      titulo: "Conexoes",
      subtitulo: `${ligadas} de ${integracoes.length} ferramentas ligadas`,
      integracoes,
      manuais: await consultas.totalDeManuais(banco),
    });
  });

  // ------------------------------------------------- cadastros genericos

  const fichaDoCadastro = (cadastro, tipo) => ({
    chave: cadastro.modelo,
    definicao: cadastro.definicao,
    aba: cadastro.aba,
    singular: cadastro.singular,
    artigo: cadastro.artigo,
    volta: cadastro.volta,
    presenca: tipo,
    extras: cadastro.extras,
    texto: cadastro.texto,
    descreve: cadastro.descreve,
    urlExcluir: (id) => url("excluir_cadastro", tipo, id),
    voltarDaExclusao: (id) => url("editar_cadastro", tipo, id),
  });

  const deCadastro = (fluxo) => (req, res, next) => {
    const cadastro = cadastroDe(req.params.tipo);
    if (!cadastro) return naoEncontrado(res, `Nao existe cadastro chamado '${req.params.tipo}'.`);
    return fluxo(ctx, fichaDoCadastro(cadastro, req.params.tipo))(req, res, next);
  };

  for (const [rota, fluxo] of [
    [ROTAS.criar_cadastro, fluxoDeCriacao],
    [ROTAS.editar_cadastro, fluxoDeEdicao],
    [ROTAS.excluir_cadastro, fluxoDeExclusao],
  ]) {
    app.route(rota).get(exigirEdicao, deCadastro(fluxo)).post(exigirEdicao, deCadastro(fluxo));
  }

  return Object.keys(CADASTROS);
}
