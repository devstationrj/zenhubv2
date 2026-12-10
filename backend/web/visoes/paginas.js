// As telas de consulta (projetos, canais, influenciadores...) e as rotas
// genericas de cadastro dos cinco modelos simples.

import path from "node:path";
import * as consultas from "../../dominio/consultas.js";
import * as repositorio from "../../dominio/repositorio.js";
import { arvoreDeEquipes, listarEquipes, niveisDaArvore, organogramaDaConta, pessoasElegiveis, raizDoOrganograma } from "../../dominio/equipes.js";
import { alcanceDaEquipe, veArquivo, veProjeto } from "../../dominio/alcance-equipe.js";
import { fontesDaConta } from "../../dominio/configuracao.js";
import { PREFIXO, limparUsosDaCor } from "../../dominio/paleta.js";
import { primeiroDoMes } from "../../dominio/tempo.js";
import { estado, INTEGRACOES, temColetaAutomatica } from "../../integracoes/registro.js";
import { avisosDaColeta, CANAL_DA_INTEGRACAO } from "../../integracoes/servico.js";
import { CADASTROS, cadastroDe } from "../cadastros.js";
import { ROTAS, url } from "../rotas.js";
import { exigirAba, exigirEdicao, exigirLogin } from "../seguranca.js";
import { podeAdministrar, podeMexerNaConta } from "../../dominio/permissoes.js";
import { fluxoDeCriacao, fluxoDeEdicao, fluxoDeExclusao } from "./crud.js";
import { hojeDaEmpresa, idDe, naoEncontrado, paginaOuBloco } from "./comum.js";
import { montarConversas, montarMarketing, montarNumeros, montarYoutube, pizzasDosCanais } from "./numeros.js";

export function registrarPaginas(app, ctx) {
  const { banco, config, env, coleta, funil, youtube, conversas, marketing } = ctx;

  // -------------------------------------------------------------- projetos

  app.get(ROTAS.projetos, exigirLogin, async (req, res) =>
    paginaOuBloco(req, res, {
      pagina: "paginas/projetos.html",
      blocos: { principal: "parciais/_projetos.html" },
      dados: {
        aba: "projetos",
        titulo: "Projetos",
        subtitulo: "objetivos, responsáveis e próximos prazos, cada projeto com a própria cara",
        projetos: await consultas.projetos(banco, await alcanceDaEquipe(banco, req.usuario)),
      },
    }));

  // Baixar o arquivo anexado (05/11/2026): so quem ve o arquivo (alcance-equipe.js), com o nome original.
  app.get(ROTAS.baixar_arquivo, exigirAba("arquivos"), async (req, res) => {
    const id = idDe(req.params.pk);
    const a = id ? await repositorio.obter(banco, "arquivo", id) : null;
    if (!a || !a.arquivo || !(await veArquivo(banco, await alcanceDaEquipe(banco, req.usuario), a))) return naoEncontrado(res);
    res.set("Cache-Control", "private, no-store");
    return res.download(path.resolve(config.pastaMidia, a.arquivo), a.arquivo_nome || `arquivo.${a.arquivo.split(".").pop()}`, { dotfiles: "deny" }, (erro) => {
      if (erro && !res.headersSent) res.status(404).type("text/plain").send("Não encontrado.");
    });
  });

  // Arquivos: aba propria (22/10/2026), agrupados por projeto, com filtro por tipo.
  app.get(ROTAS.arquivos, exigirLogin, async (req, res) =>
    paginaOuBloco(req, res, {
      pagina: "paginas/arquivos.html",
      blocos: { principal: "parciais/_arquivos.html" },
      dados: {
        aba: "arquivos",
        titulo: "Arquivos",
        subtitulo: "pastas, artes, roteiros e planilhas: onde cada coisa está",
        ...(await consultas.arquivos(banco, { tipo: String(req.query.tipo ?? ""), alcance: await alcanceDaEquipe(banco, req.usuario) })),
      },
    }));

  // ---------------------------------------------------------------- canais
  //
  // A tela de Canais foi para dentro das Metricas (01/10/2026): o endereco antigo
  // continua valendo para quem o guardou.

  app.get(ROTAS.canais, exigirLogin, (req, res) => res.redirect(url("metricas")));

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
  // Tudo aqui vem integrado: o RD Station (o funil do CRM e o atendimento do
  // Conversas, por dia no mes) e os numeros que a coleta trouxe das plataformas
  // (por mes). Nada e digitado.
  // Graficos de montanha, uma serie cada (web/graficos.js).

  // Hub de Marketing. Não é uma nova concessão de acesso: as permissões
  // de cada fonte, cadastro e área continuam independentes.
  app.get(ROTAS.marketing, exigirLogin, async (req,res) => {
    const podeMetricas=req.veAba("metricas"), podeInflu=req.veAba("influenciadores"), podePerfis=req.veAba("perfis");
    if(!podeMetricas&&!podeInflu&&!podePerfis)return naoEncontrado(res);
    res.set("Cache-Control","private, no-store");
    const fontes=podeMetricas?await fontesDaConta(banco,req.usuario):new Set();
    const fontesResumo=new Set([...fontes].filter(c=>["trafego","google_ads","rd_crm"].includes(c)));
    const [numeros,parceiros,perfis]=await Promise.all([
      podeMetricas?montarNumeros({banco,config,env,funil,fontes:fontesResumo}):null,
      podeInflu?consultas.influenciadores(banco):null,
      podePerfis?consultas.perfis(banco):null,
    ]);
    const rdm=fontes.has("rd_marketing")?montarMarketing(marketing?.atual()??{ligado:false},config):null;
    const mapa=[["rd_station","rd_marketing"],["rd_crm","rd_crm"],["rd_conversas","rd_conversas"],["meta_ads","trafego"],["google_ads","google_ads"],["youtube","youtube"]];
    const integracoes=mapa.filter(([,fonte])=>fontes.has(fonte)).map(([chave,fonte])=>{
      const i=INTEGRACOES.find(v=>v.chave===chave);
      return {nome:i.nome,situacao:estado(i,env)[0],href:url("metricas")+"?fonte="+(chave==="rd_station"?fonte:chave)};
    });
    return paginaOuBloco(req,res,{
      pagina:"paginas/marketing.html",blocos:{principal:"parciais/_marketing-painel.html"},
      dados:{aba:"marketing",titulo:"Marketing",subtitulo:"Campanhas, audiência e produção de conteúdo",
        pode_metricas:podeMetricas,pode_influ:podeInflu,pode_perfis:podePerfis,
        ve_crm:fontes.has("rd_crm"),ve_anuncios:fontes.has("trafego")||fontes.has("google_ads"),
        ve_rd:fontes.has("rd_marketing"),rdm,numeros,integracoes,
        parceiros_total:parceiros?.length??null,parceiros_ativos:parceiros?.filter(p=>p.status==="ativo").length??null,
        perfis_total:perfis?.length??null,
        proximas_entregas:parceiros?.filter(p=>p.status==="ativo"&&p.proxima_entrega&&p.proxima_entrega>=hojeDaEmpresa(config)).sort((a,b)=>String(a.proxima_entrega).localeCompare(String(b.proxima_entrega))).slice(0,5)??[],
      }
    });
  });

  app.get(ROTAS.metricas, exigirLogin, async (req, res) => {
    // Cada equipe ve so as suas fontes (configuracao.js, fontesDaConta): o resto nem e pedido.
    const fontesVisiveis = await fontesDaConta(banco, req.usuario);
    const ve = (chave) => fontesVisiveis.has(chave);
    const { funil: f, crm, canais, plataformas: semCartao } = await montarNumeros({ banco, config, env, funil, fontes: fontesVisiveis });
    // O retrato do mes de cada canal que a coleta gravou.
    const cartoes = (await consultas.cartoesDeCanal(banco)).filter((c) => ve(c.chave));
    // So aqui (e nao na Visao geral): pedir o retrato e o que faz o servidor ir ao YouTube.
    const yt = ve("youtube") ? montarYoutube(youtube?.atual() ?? { ligado: false }, config) : { ligado: false };
    const rdc = ve("rd_conversas") ? montarConversas(conversas?.atual() ?? { ligado: false }, config) : { ligado: false };
    const rdm = ve("rd_marketing") ? montarMarketing(marketing?.atual() ?? { ligado: false }, config) : { ligado: false };
    const plataformas = semCartao.map((p) => ({ ...p, cartao: cartoes.find((c) => c.chave === p.canal) ?? null }));
    const pizzas_canais = pizzasDosCanais(cartoes, config);

    // O RD Station tem tres produtos, cada um com a sua secao: o "RD Station" do
    // seletor abre uma segunda escolha, entre eles (Comercial e o CRM de vendas).
    const rdMarketing = INTEGRACOES.find((i) => i.chave === "rd_station");
    const produtosRd = [
      { chave: "rd_marketing", nome: "Marketing", resumo: "leads e conversões", ligada: Boolean(rdm.ligado), situacao: estado(rdMarketing, env)[0] },
      { chave: "rd_conversas", nome: "Conversas", resumo: "atendimento por setor", ligada: Boolean(rdc.ligado) },
      { chave: "rd_crm", nome: "Comercial", resumo: "funil de vendas e atendentes", ligada: Boolean(f.ligado) },
    ].filter((p) => ve(p.chave));

    // O seletor: "todas", o RD Station e cada plataforma. A escolha vai na URL
    // (?fonte=), mas a tela sempre traz todas as secoes — trocar e so visual.
    const fontes = [
      { chave: "todas", nome: "Todas", resumo: "o RD Station e a soma das plataformas", ligada: true },
      ...produtosRd,
      ...plataformas.map((p) => ({
        chave: p.chave, nome: p.nome, ligada: p.situacao === "configurada",
        resumo: p.chave === "youtube" ? "visualizações e interações" : "leads, investimento e custo",
      })),
    ];
    const fonteAtiva = fontes.some((x) => x.chave === req.query.fonte) ? req.query.fonte : "todas";
    // Clicar em "RD Station" vindo de fora dele abre o primeiro produto ligado.
    const rd = {
      produtos: produtosRd,
      ativo: produtosRd.some((p) => p.chave === fonteAtiva),
      abre: produtosRd.some((p) => p.chave === fonteAtiva)
        ? fonteAtiva
        : (produtosRd.find((p) => p.ligada) ?? produtosRd.at(-1))?.chave ?? "",
      ligado: produtosRd.some((p) => p.ligada),
      chaves: produtosRd.map((p) => p.chave).join(" "),
    };
    const fontesDoTopo = [
      fontes[0],
      ...(produtosRd.length ? [{ chave: rd.abre, nome: "RD Station", resumo: "marketing, conversas e comercial", ligada: rd.ligado, grupo: rd.chaves }] : []),
      ...fontes.slice(1 + produtosRd.length),
    ];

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
        cartoes,
        pizzas_canais,
        plataformas,
        yt,
        rdc,
        rdm,
        rd,
        // Quem abre depois de uma falha tambem precisa saber dela.
        avisos: coleta.ultimo().avisos,
        fontes: fontesDoTopo,
        fonte_ativa: fonteAtiva,
        fontes_visiveis: [...fontesVisiveis],
        tem_automatica: temColetaAutomatica(env),
      },
    });
  });

  // ---------------------------------------------------------- listas simples

  const lista = (rota, aba, titulo, subtitulo, modelo, rotuloNovo, buscar) =>
    app.get(rota, exigirAba(aba), async (req, res) =>
      paginaOuBloco(req, res, {
        pagina: "paginas/lista_simples.html",
        blocos: { principal: "parciais/_lista.html" },
        dados: { aba, titulo, subtitulo, objetos: await buscar(banco), modelo, rotulo_novo: rotuloNovo },
      }));

  lista(ROTAS.influenciadores, "influenciadores", "Influenciadores",
    "contrato, entregas combinadas e status de cada parceiro", "influenciador", "Influenciador", consultas.influenciadores);
  lista(ROTAS.perfis, "perfis", "Corporativo",
    "meta de publicações por semana e o que já saiu", "perfil", "Perfil", consultas.perfis);

  // ---------------------------------------------------------------- equipe

  // Online = a conta da pessoa tem alguma tela do painel aberta agora (o Hub sabe).
  // Quem nao tem conta, ou esta com ela bloqueada, nunca aparece online — e a tela
  // diz isso com outra palavra, para "offline" nao parecer que a pessoa so saiu.
  const comEstado = (pessoas) => pessoas.map((p) => ({
    ...p,
    estado: !p.usuario_id || !p.conta_ativa ? "sem-acesso" : ctx.hub.estaOnline(p.usuario_id) ? "online" : "offline",
  }));

  // Toda a empresa (?ver=empresa): o organograma inteiro, o mesmo da Administracao,
  // para qualquer conta logada. Quem administra arrasta as pessoas entre as equipes.
  async function organogramaDaEmpresa() {
    const equipes = await listarEquipes(banco);
    const alocadas = new Set(equipes.flatMap((e) => [e.lider?.id, ...e.membros.map((m) => m.id)]).filter(Boolean));
    return { equipes: niveisDaArvore(arvoreDeEquipes(equipes)), raiz: await raizDoOrganograma(banco), sem_equipe: (await pessoasElegiveis(banco)).filter((p) => !alocadas.has(p.id)) };
  }

  app.get(ROTAS.equipe, exigirLogin, async (req, res) => {
    const ver = req.query.ver === "empresa" ? "empresa" : "minha";
    const selecionada = req.query.equipe === undefined ? null : idDe(req.query.equipe);
    if (req.query.equipe !== undefined && !selecionada) return naoEncontrado(res);
    const minha = ver === "empresa" ? null : await organogramaDaConta(banco, req.usuario.id, selecionada);
    if (ver !== "empresa" && !minha) return naoEncontrado(res);
    const dados = { ver, editar_estrutura: ver === "empresa" && req.podeOrganograma && req.query.modo !== "visualizar", ...(ver === "empresa" ? await organogramaDaEmpresa() : minha) };
    if (dados.equipe) {
      const todos = comEstado([dados.equipe.lider, ...dados.equipe.membros].filter(Boolean));
      dados.equipe.lider = todos.find((p) => p.id === dados.equipe.lider_id) ?? null;
      dados.equipe.membros = todos.filter((p) => p.id !== dados.equipe.lider_id);
    }
    return paginaOuBloco(req, res, {
      pagina: "paginas/equipe.html",
      blocos: { principal: "parciais/_equipe.html" },
      dados: {
        aba: "equipe",
        titulo: "Pessoas",
        subtitulo: ver === "empresa" ? "o organograma da empresa inteira" : dados.equipe ? `seu time · ${dados.equipe.nome}` : "seu time e quem lidera",
        ...dados,
      },
    });
  });

  // -------------------------------------------------------------- conexoes

  /**
   * O que o Zen Plus puxa sozinha e o que ainda depende de alguem colar uma chave
   * no .env. Nao chama API nenhuma — so compara o catalogo com o ambiente. E de
   * proposito: a tela abre rapido e nunca quebra porque um servico de fora caiu.
   */
  app.get(ROTAS.conexoes, exigirAba("conexoes"), async (req, res) => {
    const colhido = await consultas.coletadoNoMes(banco, primeiroDoMes(hojeDaEmpresa(config)));
    const integracoes = INTEGRACOES.map((i) => {
      const [situacao, faltando] = estado(i, env);
      // So as plataformas de anuncio (e o YouTube) gravam o mes no banco; o RD e lido
      // na hora, enquanto alguem olha as Metricas, e nao tem "lancamento" para contar.
      const guarda = Object.hasOwn(CANAL_DA_INTEGRACAO, i.chave);
      return { ...i, situacao, faltando, guarda, colhido: colhido[i.chave] ?? 0 };
    });
    const ligadas = integracoes.filter((i) => i.situacao === "configurada").length;
    return res.renderizar("paginas/conexoes.html", {
      aba: "conexoes",
      titulo: "Integrações",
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
    imagemPropria: cadastro.imagemPropria,
    documentoProprio: cadastro.documentoProprio,
    // A foto (e o documento anexado) sai do disco junto com o registro.
    arquivos: cadastro.imagemPropria || cadastro.documentoProprio
      ? async (id) => { const o = await repositorio.obter(banco, cadastro.modelo, id); return [o?.[cadastro.imagemPropria?.campo], o?.[cadastro.documentoProprio?.campo]].filter(Boolean); }
      : undefined,
    texto: cadastro.texto,
    descreve: cadastro.descreve,
    urlExcluir: (id) => url("excluir_cadastro", tipo, id),
    voltarDaExclusao: (id) => url("editar_cadastro", tipo, id),
    ...(tipo === "projeto" ? { destinoDepoisDeCriar: (id) => url("projeto",id), destinoDepoisDeEditar: (id) => url("projeto",id) } : {}),
    // Projeto e arquivo de outra equipe: 404, como se nao existissem (alcance-equipe.js).
    ...(tipo === "projeto" ? { podeMexer: async (req, instancia) => veProjeto(await alcanceDaEquipe(banco, req.usuario), instancia) } : {}),
    ...(tipo === "arquivo" ? { podeMexer: async (req, instancia) => veArquivo(banco, await alcanceDaEquipe(banco, req.usuario), instancia) } : {}),
    // A pessoa ligada a uma conta segue a regra das contas: superusuario so por superusuario.
    ...(tipo === "responsavel" ? { podeMexer: async (req, instancia) => {
      if (!instancia.usuario_id) return true;
      const conta = await banco.um("SELECT is_superuser FROM auth_user WHERE id = ?", [instancia.usuario_id]);
      return podeMexerNaConta(req.usuario, { is_superuser: Boolean(conta?.is_superuser) });
    } } : {}),
    ...(tipo === "cor" ? { aoExcluir: async ({ id }) => limparUsosDaCor(banco, `${PREFIXO}${id}`) } : {}),
  });

  const deCadastro = (fluxo) => (req, res, next) => {
    const cadastro = cadastroDe(req.params.tipo);
    if (!cadastro) return naoEncontrado(res, `Não existe cadastro chamado '${req.params.tipo}'.`);
    // O cadastro de uma aba escondida (os perfis do Corporativo) some junto com ela.
    if (!req.veAba(cadastro.aba)) return naoEncontrado(res, "Esta página não existe.");
    if (cadastro.somenteAdministracao && !podeAdministrar(req.usuario)) return naoEncontrado(res, "Esta página não existe.");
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
