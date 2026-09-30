// As telas de consulta (projetos, canais, influenciadores...) e as rotas
// genericas de cadastro dos sete modelos simples.

import * as consultas from "../../dominio/consultas.js";
import { primeiroDoMes } from "../../dominio/tempo.js";
import { estado, INTEGRACOES, temColetaAutomatica } from "../../integracoes/registro.js";
import { avisosDaColeta } from "../../integracoes/servico.js";
import { CADASTROS, cadastroDe } from "../cadastros.js";
import { maiorDe, montanha } from "../graficos.js";
import { ROTAS, url } from "../rotas.js";
import { exigirEdicao, exigirLogin } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { fluxoDeCriacao, fluxoDeEdicao, fluxoDeExclusao } from "./crud.js";
import { hojeDaEmpresa, naoEncontrado, paginaOuBloco } from "./comum.js";

export function registrarPaginas(app, ctx) {
  const { banco, config, env, coleta, funil } = ctx;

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
    return paginaOuBloco(req, res, {
      pagina: "paginas/canais.html",
      blocos: { principal: "parciais/_canais.html" },
      dados: {
        aba: "canais",
        titulo: "Canais e métricas",
        subtitulo: "desempenho por canal e período",
        cartoes: await consultas.cartoesDeCanal(banco),
        tem_automatica: temColetaAutomatica(env),
        // Quem abre depois de uma falha tambem precisa saber dela.
        avisos: coleta.ultimo().avisos,
        // O funil do RD Station CRM (so contagens). Pedir aqui e o "alguem esta
        // olhando": a busca so acontece por causa desta tela, e nunca a faz esperar.
        funil: funil?.atual() ?? { ligado: false },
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
      return res.json({ ok: false, erro: "Não consegui buscar agora.", resultados: [], avisos: [] });
    }
  });

  // --------------------------------------------------------------- metricas
  //
  // Tudo aqui vem integrado: o funil do RD Station CRM (por dia, no mes) e os
  // numeros que a coleta trouxe das plataformas (por mes). Nada e digitado.
  // Graficos de montanha, uma serie cada (web/graficos.js).

  const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  const inteiro = new Intl.NumberFormat("pt-BR");

  app.get(ROTAS.metricas, exigirLogin, async (req, res) => {
    const f = funil?.atual() ?? { ligado: false };
    const r = f.resumo;
    const porDia = (lista, campo) => lista.map((d) => ({
      rotulo: formatarData(d.dia, "D, d/m", config.fuso), curto: formatarData(d.dia, "d/m", config.fuso), valor: d[campo],
    }));

    let crm = null;
    if (r) {
      const origens = r.origensPorDia.map((o) => ({ nome: o.nome, total: o.total, pontos: porDia(o.dias, "n") }));
      const escala = maiorDe(...origens.map((o) => o.pontos));
      const maiorAtendimento = Math.max(1, ...r.atendentes.map((a) => a.atendidas));
      crm = {
        ...r,
        entradas: montanha(porDia(r.dias, "n"), { formatar: (n) => inteiro.format(n) }),
        acumulado: montanha(porDia(r.dias, "acumulado"), { formatar: (n) => inteiro.format(n) }),
        // Mesma escala nas origens: a montanha maior e mesmo a origem que trouxe mais.
        origens_graficos: origens.map((o) => ({ ...o, grafico: montanha(o.pontos, { maximo: escala, formatar: (n) => inteiro.format(n) }) })),
        atendentes: r.atendentes.map((a) => ({
          ...a, valor_texto: reais.format(a.valor), pct: Math.round((a.atendidas / maiorAtendimento) * 100),
        })),
        lider: r.atendentes.find((a) => a.vendas > 0) ?? null,
        vendas_valor: reais.format(r.vendas.valor),
      };
      if (crm.lider) crm.lider = { ...crm.lider, valor_texto: reais.format(crm.lider.valor) };
    }

    const meses = await consultas.metricasPorMes(banco, hojeDaEmpresa(config));
    const porMes = (campo) => meses.map((m) => ({
      rotulo: formatarData(m.periodo, "F/Y", config.fuso), curto: formatarData(m.periodo, "M/y", config.fuso), valor: m[campo],
    }));
    const canais = {
      tem: meses.some((m) => m.leads || m.investimento),
      leads: montanha(porMes("leads"), { formatar: (n) => inteiro.format(n) }),
      investimento: montanha(porMes("investimento"), { formatar: (n) => reais.format(n) }),
      custo: montanha(porMes("custo_por_lead"), { formatar: (n) => reais.format(n) }),
    };

    return paginaOuBloco(req, res, {
      pagina: "paginas/metricas.html",
      blocos: { principal: "parciais/_metricas.html" },
      dados: {
        aba: "metricas",
        titulo: "Métricas",
        subtitulo: "o que as plataformas integradas trazem, em gráficos",
        funil: f,
        crm,
        canais,
        tem_automatica: temColetaAutomatica(env),
      },
    });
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
  lista(ROTAS.perfis, "perfis", "Perfis dos diretores",
    "meta de publicações por semana e o que já saiu", "perfil", "Perfil", consultas.perfis);

  // ---------------------------------------------------------------- equipe

  app.get(ROTAS.equipe, exigirLogin, async (req, res) =>
    paginaOuBloco(req, res, {
      pagina: "paginas/equipe.html",
      blocos: { principal: "parciais/_equipe.html" },
      dados: {
        aba: "equipe",
        titulo: "Equipe",
        subtitulo: "quem aparece na lista de responsável pelas demandas",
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
      titulo: "Conexões",
      subtitulo: `${ligadas} de ${integracoes.length} ferramentas ligadas`,
      integracoes,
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
