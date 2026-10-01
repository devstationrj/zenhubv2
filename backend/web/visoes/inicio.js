// A visao geral: tudo num lugar so — demandas, vendas (CRM), anuncios, agenda
// e projetos — com os melhores graficos de cada um.

import { demandasPorSemana, visaoGeral } from "../../dominio/consultas.js";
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
  { chave: "demandas", nome: "Demandas", resumo: "prazos, etapas e ritmo" },
  { chave: "vendas", nome: "Vendas", resumo: "funil do RD Station CRM" },
  { chave: "anuncios", nome: "Anúncios", resumo: "leads, investimento e custo" },
  { chave: "agenda", nome: "Agenda e projetos", resumo: "hoje e o que está em andamento" },
];

export function registrarInicio(app, ctx) {
  const { banco, config, env, funil } = ctx;

  app.get(ROTAS.visao_geral, exigirLogin, async (req, res) => {
    const hoje = hojeDaEmpresa(config);
    const numeros = await montarNumeros({ banco, config, env, funil });
    // "funil", na tela, e o do CRM; o das demandas (por etapa) vai como "etapas".
    const { funil: etapas, ...visao } = await visaoGeral(banco, hoje);

    const semanas = await demandasPorSemana(banco, hoje, config.fuso);
    const criadas = montanha(
      semanas.map((s) => ({
        rotulo: `semana de ${formatarData(s.inicio, "d/m", config.fuso)}`,
        curto: formatarData(s.inicio, "d/m", config.fuso),
        valor: s.n,
      })),
      { formatar: formatarInteiro },
    );

    const ligada = { vendas: Boolean(numeros.funil.ligado), anuncios: numeros.canais.tem };
    return paginaOuBloco(req, res, {
      pagina: "paginas/visao_geral.html",
      blocos: { principal: "parciais/_visao.html" },
      dados: {
        aba: "visao",
        titulo: "Visão geral",
        subtitulo: "demandas, vendas, anúncios, agenda e projetos num lugar só",
        ...visao,
        etapas,
        ...numeros,
        criadas,
        criadas_total: semanas.reduce((soma, s) => soma + s.n, 0),
        secoes: SECOES.map((s) => ({ ...s, ligada: ligada[s.chave] ?? true })),
        secao_ativa: SECOES.some((s) => s.chave === req.query.ver) ? req.query.ver : "tudo",
      },
    });
  });
}
