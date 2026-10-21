// A visao geral: tudo num lugar so — a esteira, as demandas dos seus quadros,
// vendas (CRM), anuncios, agenda, projetos e o mural — com os melhores graficos
// de cada um. E "de acordo com o uso de cada pessoa" (22/10/2026): as secoes sao
// as mesmas, mas a ORDEM muda com o perfil (quem edita ve primeiro o trabalho;
// a Diretoria ve primeiro os numeros), e o que cada bloco mostra e so o que a
// conta ve (sua agenda, seus quadros, seus trabalhos, seu mural).

import { alcanceDaAgenda, visaoGeral } from "../../dominio/consultas.js";
import { equipesDaPessoa } from "../../dominio/equipes.js";
import * as esteira from "../../dominio/esteira.js";
import * as mural from "../../dominio/mural.js";
import { podeAdministrar, podeEditar } from "../../dominio/permissoes.js";
import { demandasNaVisao } from "../../dominio/quadros.js";
import { montanha } from "../graficos.js";
import { ROTAS } from "../rotas.js";
import { exigirLogin } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { hojeDaEmpresa, paginaOuBloco } from "./comum.js";
import { formatarInteiro, montarNumeros } from "./numeros.js";

// O seletor do topo (o mesmo das Metricas): a tela traz sempre tudo, e a
// escolha (?ver=) so decide quais secoes aparecem.
const SECOES = [
  { chave: "tudo", nome: "Tudo", resumo: "a central inteira" },
  { chave: "esteira", nome: "Esteira", resumo: "o que está em produção", aba: "esteira" },
  { chave: "demandas", nome: "Demandas", resumo: "os prazos dos seus quadros" },
  { chave: "vendas", nome: "Vendas", resumo: "funil do RD Station CRM" },
  { chave: "anuncios", nome: "Anúncios", resumo: "leads, investimento e custo" },
  { chave: "agenda", nome: "Agenda e projetos", resumo: "sua agenda e o que está em andamento" },
  { chave: "mural", nome: "Mural", resumo: "os últimos avisos", aba: "mural" },
];

// A ordem das secoes por perfil: quem faz o trabalho ve o trabalho primeiro;
// quem so acompanha ve os numeros primeiro.
const ORDEM = {
  diretoria: ["vendas", "anuncios", "agenda", "esteira", "mural", "demandas"],
  marketing: ["esteira", "demandas", "agenda", "mural", "vendas", "anuncios"],
  administracao: ["esteira", "demandas", "vendas", "agenda", "mural", "anuncios"],
};

export function perfilDe(usuario) {
  if (podeAdministrar(usuario)) return "administracao";
  return podeEditar(usuario) ? "marketing" : "diretoria";
}

export function registrarInicio(app, ctx) {
  const { banco, config, env, funil } = ctx;

  app.get(ROTAS.visao_geral, exigirLogin, async (req, res) => {
    const hoje = hojeDaEmpresa(config);
    const numeros = await montarNumeros({ banco, config, env, funil });
    // A agenda e a de quem esta olhando: so o que essa conta ve (consultas.js).
    const visao = await visaoGeral(banco, hoje, alcanceDaAgenda(req.usuario));
    const minhas_equipes = req.usuario.responsavel?.id ? await equipesDaPessoa(banco, req.usuario.responsavel.id) : [];
    // As demandas sao as dos quadros de quem esta olhando — cada um ve as suas.
    const demandas = await demandasNaVisao(banco, req.usuario, hoje, config.fuso);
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
    const ordem = Object.fromEntries(ORDEM[perfil].map((chave, i) => [chave, i]));
    const ligada = { vendas: Boolean(numeros.funil.ligado), anuncios: numeros.canais.tem };
    const secoes = SECOES.filter((s) => !s.aba || ve(s.aba));
    return paginaOuBloco(req, res, {
      pagina: "paginas/visao_geral.html",
      blocos: { principal: "parciais/_visao.html" },
      dados: {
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
        ordem,
        secoes: secoes.map((s) => ({ ...s, ligada: ligada[s.chave] ?? true })),
        secao_ativa: secoes.some((s) => s.chave === req.query.ver) ? req.query.ver : "tudo",
      },
    });
  });
}
