// Estrutura inicial da central: responsaveis, a rotina fixa da semana, os
// projetos ja mapeados e as pastas de arquivos padrao.
//
// Pode rodar de novo sem medo — nada e duplicado, porque cada item so entra se
// ainda nao existe.

import { inserirSeNaoExiste } from "./util.js";
import { diaDaSemana, hojeNoFuso, somarDias } from "../dominio/tempo.js";

// Responsavel e PESSOA, nunca setor: o setor vai na segunda coluna (`area`).
// A primeira versao deste comando semeava setores aqui ("Marketing", "Design"),
// e isso vazava para a tela de cadastro — "Marketing" como responsavel nao diz
// a ninguem quem vai fazer. A area fica em branco de proposito: quem sabe o
// setor de cada um e o Guilherme, e ele preenche na tela de Equipe.
const RESPONSAVEIS = ["Thais", "Erick", "Matheus Passos", "Guilherme", "Matsui"];

// dia da semana (0 = segunda) -> compromisso fixo
const ROTINA = [
  [0, "09:00:00", "Reuniao de pauta da semana", "reuniao", "interno"],
  [1, "21:00:00", "21 Live", "live", "21live"],
  [2, "14:00:00", "Gravacao do podcast", "gravacao", "podcast"],
  [3, "18:30:00", "Publicacao da novelinha", "publicacao", "novelinhas"],
  [4, "17:00:00", "Fechamento dos numeros da semana", "entrega", "interno"],
];

// [nome, status, responsavel, progresso, descricao]
const PROJETOS = [
  ["Central de Marketing", "andamento", "Guilherme", 30,
    "Reunir agenda, demandas, projetos, metricas e parceiros em um lugar so."],
  ["Trafego pago — cotacao de seguro", "andamento", null, 40,
    "Campanhas de Meta e Google voltadas para pedido de cotacao."],
  ["Novelinhas", "planejamento", null, 15,
    "Serie de videos curtos em formato de historia, para Instagram e Kwai."],
  ["Podcast", "andamento", null, 50,
    "Episodios quinzenais mais os cortes para os canais verticais."],
  ["Perfis da diretoria", "planejamento", null, 10,
    "Calendario de conteudo para os perfis pessoais dos diretores."],
  ["Influenciadores", "planejamento", null, 10,
    "Prospeccao, contrato e acompanhamento de entregas dos parceiros."],
];

// [nome, tipo, projeto, observacoes]
const ARQUIVOS = [
  ["Roteiros", "pasta", "Novelinhas", "Um documento por episodio."],
  ["Brutos de video", "pasta", "Podcast", "Material de gravacao, separado por data."],
  ["Artes finais", "pasta", "Central de Marketing", "Pecas aprovadas, prontas para publicar."],
  ["Planilha de trafego pago", "planilha", "Trafego pago — cotacao de seguro", "Base manual ate a API do Meta entrar."],
  ["Contratos de influenciadores", "pasta", "Influenciadores", ""],
  ["Identidade visual", "pasta", "Central de Marketing", "Logos, fontes e paleta da marca."],
];

/**
 * @param {object} banco
 * @param {{ semanas?: number, fuso: string, escrever?: (texto: string) => void }} opcoes
 */
export async function popularInicial(banco, { semanas = 4, fuso, escrever = () => {} }) {
  const pessoas = {};
  for (const nome of RESPONSAVEIS) {
    const { id, criado } = await inserirSeNaoExiste(banco, "responsavel", { nome }, { area: "", ativo: true });
    pessoas[nome] = id;
    if (criado) escrever(`  responsavel: ${nome}`);
  }

  const projetos = {};
  for (const [nome, status, responsavel, progresso, descricao] of PROJETOS) {
    const { id, criado } = await inserirSeNaoExiste(banco, "projeto", { nome }, {
      status, responsavel: pessoas[responsavel] ?? null, progresso, descricao,
    });
    projetos[nome] = id;
    if (criado) escrever(`  projeto: ${nome}`);
  }

  for (const [nome, tipo, projeto, observacoes] of ARQUIVOS) {
    const { criado } = await inserirSeNaoExiste(banco, "arquivo", { nome }, {
      tipo, projeto: projetos[projeto] ?? null, observacoes,
    });
    if (criado) escrever(`  pasta: ${nome}`);
  }

  // Rotina fixa das proximas semanas. A semana da agenda comeca no domingo, mas a
  // rotina e contada a partir da segunda (0 = segunda).
  const hoje = hojeNoFuso(fuso);
  const segunda = somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7));
  let criados = 0;
  for (let semana = 0; semana < semanas; semana++) {
    for (const [dia, hora, titulo, tipo, canal] of ROTINA) {
      const data = somarDias(segunda, semana * 7 + dia);
      if (data < hoje) continue; // nao cria compromisso no passado
      const r = await inserirSeNaoExiste(banco, "itemagenda", { titulo, data }, { hora, tipo, canal });
      if (r.criado) criados += 1;
    }
  }
  if (criados) escrever(`  agenda: ${criados} compromissos nas proximas ${semanas} semanas`);
  escrever("Estrutura inicial pronta.");
}
