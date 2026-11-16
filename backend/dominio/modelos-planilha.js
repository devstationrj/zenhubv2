// Modelos de exemplo das Áreas de trabalho (16/11/2026): bases prontas, com dados
// fictícios, para a equipe ver os gráficos funcionando antes de trazer a própria
// planilha. O modelo vira uma base comum: baixa-se o CSV, altera-se no Excel e
// importa-se de novo. Os números são sempre os mesmos (nada de sorteio): só as
// datas acompanham o mês em que o modelo é usado.
import { montarPlanilha } from "./planilhas.js";
import { hojeNoFuso } from "./tempo.js";

const dois = (n) => String(n).padStart(2, "0");
const reais = (n) => n.toFixed(2).replace(".", ",");
/** Um número "espalhado" e repetível a partir da posição da linha. */
const variar = (i, base, passo, modulo) => base + ((i * passo) % modulo);

function diasDoMes(hoje, quantos) {
  const [ano, mes] = hoje.split("-").map(Number);
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return Array.from({ length: quantos }, (_, i) => `${dois(1 + Math.floor((i * (ultimo - 1)) / Math.max(1, quantos - 1)))}/${dois(mes)}/${ano}`);
}

function mesesAte(hoje, quantos) {
  const [ano, mes] = hoje.split("-").map(Number);
  return Array.from({ length: quantos }, (_, i) => {
    const d = new Date(Date.UTC(ano, mes - quantos + i, 1));
    return `01/${dois(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  });
}

const MODELOS = [
  {
    chave: "vendas", nome: "Vendas do mês", icone: "💰",
    descricao: "Cada venda com vendedor, canal e produto. Bom para ver faturamento por dia e quem vendeu mais.",
    titulos: ["Data", "Vendedor", "Canal", "Produto", "Quantidade", "Valor"],
    linhas: (hoje) => {
      const vendedores = ["Ana", "Bruno", "Carla", "Diego"], canais = ["Indicação", "Instagram", "Google", "WhatsApp", "Site"], produtos = ["Plano Básico", "Plano Completo", "Plano Premium"];
      return diasDoMes(hoje, 36).map((dia, i) => {
        const quantidade = variar(i, 1, 3, 4);
        return [dia, vendedores[(i * 3) % 4], canais[(i * 2 + (i % 3)) % 5], produtos[i % 3], String(quantidade), reais(quantidade * (189.9 + (i % 3) * 110))];
      });
    },
  },
  {
    chave: "leads", nome: "Leads e funil", icone: "🎯",
    descricao: "Leads por origem e etapa, com o custo de cada dia. Bom para comparar canais e acompanhar o funil.",
    titulos: ["Data", "Origem", "Etapa", "Responsável", "Leads", "Custo"],
    linhas: (hoje) => {
      const origens = ["Meta Ads", "Google Ads", "Orgânico", "Indicação"], etapas = ["Novo", "Em contato", "Proposta", "Fechado", "Perdido"], pessoas = ["Ana", "Bruno", "Carla"];
      return diasDoMes(hoje, 32).map((dia, i) => {
        const origem = origens[i % 4], leads = variar(i, 3, 7, 12);
        return [dia, origem, etapas[(i * 3) % 5], pessoas[i % 3], String(leads), reais(origem.endsWith("Ads") ? leads * (6.5 + (i % 4)) : 0)];
      });
    },
  },
  {
    chave: "conteudo", nome: "Calendário de conteúdo", icone: "📅",
    descricao: "Posts por rede, formato e status, com alcance e interações. Bom para ver o que rende mais.",
    titulos: ["Data", "Rede", "Formato", "Responsável", "Status", "Alcance", "Interações"],
    linhas: (hoje) => {
      const redes = ["Instagram", "YouTube", "TikTok", "LinkedIn"], formatos = ["Reel", "Carrossel", "Vídeo longo", "Story"], pessoas = ["Thais", "Matheus", "Guilherme"], status = ["Publicado", "Publicado", "Agendado", "Em produção"];
      return diasDoMes(hoje, 28).map((dia, i) => {
        const alcance = variar(i, 800, 1370, 9000);
        return [dia, redes[i % 4], formatos[(i * 3) % 4], pessoas[i % 3], status[(i * 5) % 4], String(alcance), String(Math.round(alcance * (0.03 + (i % 5) * 0.012)))];
      });
    },
  },
  {
    chave: "orcamento", nome: "Orçamento do setor", icone: "📊",
    descricao: "Previsto e realizado por categoria, mês a mês. Bom para acompanhar gastos ao longo do semestre.",
    titulos: ["Mês", "Categoria", "Centro de custo", "Previsto", "Realizado"],
    linhas: (hoje) => {
      const categorias = [["Ferramentas", "Operação", 1200], ["Anúncios", "Aquisição", 6500], ["Produção", "Conteúdo", 2800], ["Eventos", "Marca", 1500], ["Freelancers", "Conteúdo", 2200]];
      return mesesAte(hoje, 6).flatMap((mes, m) => categorias.map(([categoria, centro, base], c) => {
        const previsto = base + m * 50;
        return [mes, categoria, centro, reais(previsto), reais(previsto * (0.82 + ((m * 5 + c * 3) % 9) * 0.045))];
      }));
    },
  },
  {
    chave: "atividades", nome: "Atividades da equipe", icone: "✅",
    descricao: "Tarefas por pessoa, projeto e status, com as horas gastas. Bom para ver a carga de cada um.",
    titulos: ["Data", "Pessoa", "Projeto", "Status", "Horas"],
    linhas: (hoje) => {
      const pessoas = ["Ana", "Bruno", "Carla", "Diego", "Elisa"], projetos = ["Site novo", "Campanha de fim de ano", "Atendimento", "Relatórios"], status = ["Concluída", "Concluída", "Em andamento", "A fazer"];
      return diasDoMes(hoje, 40).map((dia, i) => [dia, pessoas[(i * 2) % 5], projetos[(i * 3) % 4], status[(i * 7) % 4], reais(variar(i, 1, 5, 7) + (i % 2) * 0.5)]);
    },
  },
];

/** A vitrine: o que a tela mostra de cada modelo. */
export const modelosDisponiveis = () => MODELOS.map(({ chave, nome, icone, descricao, titulos }) => ({ chave, nome, icone, descricao, titulos }));

/** O modelo pronto para virar base: { nome, planilha } — ou null se a chave não existe. */
export function planilhaDoModelo(chave, hoje = hojeNoFuso()) {
  const modelo = MODELOS.find((m) => m.chave === chave);
  if (!modelo) return null;
  return { nome: `Modelo · ${modelo.nome}`, planilha: montarPlanilha([modelo.titulos, ...modelo.linhas(hoje)]) };
}
