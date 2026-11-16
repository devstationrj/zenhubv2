// Modelos de planilha das Áreas de trabalho: só a ESTRUTURA (os títulos das colunas), em
// branco. A pessoa baixa, preenche no Excel com os dados dela e importa. Nenhum modelo traz
// dado de exemplo (16/11/2026, a pedido): o que aparece numa área é sempre, e somente, o que
// veio da planilha importada.

const MODELOS = [
  {
    chave: "vendas", nome: "Vendas do mês", icone: "💰",
    descricao: "Uma linha por venda. Dá faturamento por dia, por vendedor e por canal.",
    titulos: ["Data", "Vendedor", "Canal", "Produto", "Quantidade", "Valor"],
  },
  {
    chave: "leads", nome: "Leads e funil", icone: "🎯",
    descricao: "Leads por origem e etapa, com o custo do dia. Dá a comparação entre canais.",
    titulos: ["Data", "Origem", "Etapa", "Responsável", "Leads", "Custo"],
  },
  {
    chave: "conteudo", nome: "Calendário de conteúdo", icone: "📅",
    descricao: "Uma linha por post, com alcance e interações. Dá o que rende mais por rede e formato.",
    titulos: ["Data", "Rede", "Formato", "Responsável", "Status", "Alcance", "Interações"],
  },
  {
    chave: "orcamento", nome: "Orçamento do setor", icone: "📊",
    descricao: "Previsto e realizado por categoria, mês a mês. Dá o acompanhamento dos gastos.",
    titulos: ["Mês", "Categoria", "Centro de custo", "Previsto", "Realizado"],
  },
  {
    chave: "atividades", nome: "Atividades da equipe", icone: "✅",
    descricao: "Tarefas por pessoa, projeto e status, com as horas. Dá a carga de cada um.",
    titulos: ["Data", "Pessoa", "Projeto", "Status", "Horas"],
  },
];

/** A vitrine: o que a tela mostra de cada modelo. */
export const modelosDisponiveis = () => MODELOS.map((m) => ({ ...m }));

/** O modelo em branco: { nome, colunas } — ou null se a chave não existe. */
export function modeloEmBranco(chave) {
  const modelo = MODELOS.find((m) => m.chave === chave);
  return modelo ? { nome: `modelo-${modelo.nome}`, colunas: modelo.titulos.map((titulo) => ({ titulo })) } : null;
}
