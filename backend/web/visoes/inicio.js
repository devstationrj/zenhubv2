// A inicial acompanha prazos, compromissos, uso recente e a preferencia da
// conta. O perfil desempata; as consultas conservam o alcance de cada area.

import { alcanceDaAgenda, visaoGeral } from "../../dominio/consultas.js";
import { equipesDaPessoa } from "../../dominio/equipes.js";
import * as esteira from "../../dominio/esteira.js";
import * as mural from "../../dominio/mural.js";
import { podeAdministrar, podeEditar } from "../../dominio/permissoes.js";
import { demandasNaVisao } from "../../dominio/quadros.js";
import { organizarVisao, preferenciasDaVisao, salvarPrioridade } from "../../dominio/visao-pessoal.js";
import { montanha } from "../graficos.js";
import { ROTAS } from "../rotas.js";
import { onboardingPessoal, atualizarOnboarding } from "../../dominio/onboarding.js";
import { exigirLogin } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { hojeDaEmpresa, paginaOuBloco } from "./comum.js";
import { formatarInteiro, montarNumeros } from "./numeros.js";
import { alcanceDaEquipe } from "../../dominio/alcance-equipe.js";
import { fontesDaConta } from "../../dominio/configuracao.js";

// O seletor do topo (o mesmo das Metricas): a tela traz sempre tudo, e a
// escolha (?ver=) so decide quais secoes aparecem.
const SECOES = [
  { chave: "tudo", nome: "Tudo", resumo: "o Zen Plus inteiro" },
  { chave: "esteira", nome: "Projetos", resumo: "as esteiras dos projetos", aba: "projetos" },
  { chave: "demandas", nome: "Demandas", resumo: "os prazos dos seus quadros", aba: "demandas" },
  { chave: "vendas", nome: "Vendas", resumo: "funil do RD Station CRM", aba: "metricas" },
  { chave: "anuncios", nome: "Anúncios", resumo: "leads, investimento e custo", aba: "metricas" },
  { chave: "agenda", nome: "Agenda e projetos", resumo: "sua agenda e o que está em andamento", aba: "agenda" },
  { chave: "mural", nome: "Comunicados", resumo: "os últimos avisos", aba: "mural" },
];

function perfilDe(usuario) {
  if (podeAdministrar(usuario)) return "administracao";
  return podeEditar(usuario) ? "marketing" : "diretoria";
}

export function registrarInicio(app, ctx) {
  const { banco, config, env, funil } = ctx;

  app.get(ROTAS.onboarding,exigirLogin,async(req,res)=>{
    const onboarding=await onboardingPessoal(banco,req);
    res.set("Cache-Control","private, no-store");
    return res.renderizar("paginas/onboarding.html",{aba:"",titulo:"Primeiros passos",subtitulo:"Organize seu acesso e suas preferências.",onboarding});
  });
  app.post(ROTAS.onboarding,exigirLogin,async(req,res)=>{
    const acao=req.body.acao,etapa=req.body.etapa;
    if(typeof acao!=="string"||!await atualizarOnboarding(banco,req,acao,etapa))return res.sendStatus(422);
    return res.redirect(303,ROTAS.onboarding);
  });
  app.post(ROTAS.preferencia_visao, exigirLogin, async (req, res) => {
    const prioridade = String(req.body.prioridade ?? "");
    const permitida = prioridade === "auto" || SECOES.some((s) => s.chave === prioridade && (!s.aba || req.veAba(s.aba)));
    if (!permitida || !await salvarPrioridade(banco, req.usuario.id, prioridade)) return res.status(400).type("text/plain").send("Escolha uma area disponivel.");
    ctx.hub.publicar(`meus-quadros:${req.usuario.id}`);
    return res.redirect(303, ROTAS.visao_geral);
  });

  app.get(ROTAS.visao_geral, exigirLogin, async (req, res) => {
    const hoje = hojeDaEmpresa(config);
    const numeros = req.veAba("metricas") ? await montarNumeros({ banco, config, env, funil, fontes: await fontesDaConta(banco, req.usuario) }) : { funil: { ligado: false }, canais: { tem: false } };
    // A agenda e a de quem esta olhando: so o que essa conta ve (consultas.js); os
    // projetos, so os da equipe dela (alcance-equipe.js).
    const visao = await visaoGeral(banco, hoje, alcanceDaAgenda(req.usuario), await alcanceDaEquipe(banco, req.usuario));
    if (!req.veAba("agenda")) { visao.hoje_agenda = []; visao.proximos = []; visao.publicacoes_semana = 0; }
    if (!req.veAba("projetos")) { visao.projetos = []; visao.projetos_ativos = 0; }
    const minhas_equipes = req.usuario.responsavel?.id ? await equipesDaPessoa(banco, req.usuario.responsavel.id) : [];
    // As demandas sao as dos quadros de quem esta olhando — cada um ve as suas.
    const demandas = req.veAba("demandas") ? await demandasNaVisao(banco, req.usuario, hoje, config.fuso)
      : { abertas: 0, atrasadas: 0, vencem_logo: 0, n_quadros: 0, recentes: [], atencao: [], por_semana: [] };
    const criadas = montanha(
      demandas.por_semana.map((s) => ({
        rotulo: `semana de ${formatarData(s.inicio, "d/m", config.fuso)}`,
        curto: formatarData(s.inicio, "d/m", config.fuso),
        valor: s.n,
      })),
      { formatar: formatarInteiro },
    );
    // A esteira e o mural so entram para quem ve essas abas (em desenvolvimento ate liberar).
    const ve = (aba) => req.veAba(aba);
    const trabalho = ve("esteira") ? await esteira.esteiraNaVisao(banco, hoje, await esteira.alcanceNaEsteira(banco, req.usuario)) : null;
    const avisos = ve("mural") ? await mural.avisos(banco, req.usuario, { limite: 3 }) : [];

    const perfil = perfilDe(req.usuario);
    const ligada = { vendas: Boolean(numeros.funil.ligado), anuncios: numeros.canais.tem };
    const secoes = SECOES.filter((s) => !s.aba || ve(s.aba));
    const pessoal = organizarVisao({ secoes, perfil, preferencias: await preferenciasDaVisao(banco, req.usuario.id), demandas, visao, trabalho, avisos, ligada });
    const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: config.fuso, hour: "numeric", hourCycle: "h23" }).format(new Date()));
    const nome = req.usuario.nome || req.usuario.responsavel?.nome || req.usuario.username;
    const proximidade = visao.hoje_agenda[0] ?? visao.proximos[0];
    return paginaOuBloco(req, res, {
      pagina: "paginas/visao_geral.html",
      blocos: { principal: "parciais/_visao.html" },
      dados: {
        onboarding: req.query.parcial ? null : await onboardingPessoal(banco,req,{resumo:true}),
        aba: "visao",
        titulo: "Visão geral",
        subtitulo: "o seu dia, num lugar só",
        ...visao,
        ...numeros,
        minhas_equipes,
        demandas,
        criadas,
        criadas_total: demandas.por_semana.reduce((soma, s) => soma + s.n, 0),
        trabalho,
        avisos,
        perfil,
        ...pessoal,
        saudacao: hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite",
        primeiro_nome: nome.trim().split(/\s+/)[0],
        data_de_hoje: `${formatarData(hoje, "l, d", config.fuso)} de ${formatarData(hoje, "F", config.fuso)}`,
        proximo_compromisso: proximidade,
        secoes: secoes.map((s) => ({ ...s, ligada: ligada[s.chave] ?? true })),
        secao_ativa: secoes.some((s) => s.chave === req.query.ver) ? req.query.ver : "tudo",
      },
    });
  });
}
