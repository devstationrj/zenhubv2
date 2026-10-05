// Os modelos da central, descritos como dados.
//
// Cada modelo diz o que seus campos sao (tipo, rotulo, limites, opcoes). E daqui
// que saem, sem repeticao, a validacao do formulario, o SQL de gravar e o que
// aparece na tela. Modelo novo = uma entrada aqui, uma em formularios.js e
// uma linha em cadastros.js.
//
// Convencoes:
//   branco  o campo de texto pode ficar vazio (grava "")
//   nulo    o campo pode ficar sem valor (grava NULL) — datas, numeros, relacoes
//   sistema o campo e da integracao, nao de quem cadastra: nao entra em formulario
//
// Os rotulos (o que aparece na tela) levam acento: "Tráfego pago". Os valores
// (o que fica gravado no banco, como "trafego") continuam sem, e nao mudam.

export const CANAIS = [
  ["instagram", "Instagram"],
  ["kwai", "Kwai"],
  ["youtube", "YouTube"],
  ["podcast", "Podcast"],
  ["trafego", "Tráfego pago"],
  ["google_ads", "Google Ads"],
  ["tiktok", "TikTok"],
  ["whatsapp", "WhatsApp"],
  ["interno", "Interno"],
];

export const PRIORIDADES = [
  ["alta", "Alta"],
  ["media", "Média"],
  ["baixa", "Baixa"],
];

export const ETAPAS = [
  ["backlog", "Backlog"],
  ["producao", "Produção"],
  ["aprovacao", "Aprovação"],
  ["agendado", "Agendado"],
  ["publicado", "Publicado"],
];

export const STATUS_PROJETO = [
  ["planejamento", "Planejamento"],
  ["andamento", "Em andamento"],
  ["pausado", "Pausado"],
  ["concluido", "Concluído"],
];

export const TIPOS_AGENDA = [
  ["gravacao", "Gravação"],
  ["live", "Live"],
  ["publicacao", "Publicação"],
  ["reuniao", "Reunião"],
  ["edicao", "Edição"],
  ["entrega", "Entrega"],
];

export const STATUS_INFLUENCIADOR = [
  ["prospeccao", "Prospecção"],
  ["negociacao", "Negociação"],
  ["ativo", "Ativo"],
  ["pausado", "Pausado"],
  ["encerrado", "Encerrado"],
];

export const TIPOS_ARQUIVO = [
  ["pasta", "Pasta"],
  ["documento", "Documento"],
  ["planilha", "Planilha"],
  ["arte", "Arte"],
  ["video", "Vídeo"],
  ["roteiro", "Roteiro"],
  ["contrato", "Contrato"],
  ["relatorio", "Relatório"],
];

/** Texto de exibicao de um valor de `escolha`. Valor desconhecido volta como veio. */
export function rotuloDe(opcoes, valor) {
  return opcoes.find(([v]) => v === valor)?.[1] ?? valor ?? "";
}

// ------------------------------------------------------ construtores de campo

const SMALLINT = 32767;
const INT = 2147483647;

const texto = (rotulo, max, extra = {}) => ({ tipo: "texto", rotulo, max, ...extra });
const longo = (rotulo, extra = {}) => ({ tipo: "longo", rotulo, branco: true, ...extra });
const escolha = (rotulo, opcoes, extra = {}) => ({ tipo: "escolha", rotulo, opcoes, ...extra });
const inteiro = (rotulo, max = INT, extra = {}) => ({ tipo: "inteiro", rotulo, min: 0, max, padrao: 0, ...extra });
const data = (rotulo, extra = {}) => ({ tipo: "data", rotulo, nulo: true, ...extra });
const relacao = (nome, rotulo, para, extra = {}) => ({
  tipo: "relacao", rotulo, para, coluna: `${nome}_id`, nulo: true, ...extra,
});
const auto = (tipo) => ({ tipo, automatico: true });

// --------------------------------------------------------------------- modelos

export const MODELOS = {
  responsavel: {
    tabela: "core_responsavel",
    singular: "pessoa da equipe",
    campos: {
      nome: texto("nome", 80, { unico: true, mensagemUnico: "Já existe uma pessoa na equipe com este nome." }),
      area: texto("área", 60, { branco: true }),
      ativo: { tipo: "booleano", rotulo: "ativo", padrao: true },
      foto: texto("foto", 100, { branco: true, imagem: true }),
      lider: { tipo: "booleano", rotulo: "líder da equipe", padrao: false },
      bio: longo("biografia", { max: 400 }),
      usuario: relacao("usuario", "conta de acesso", "usuario", {
        unico: true,
        mensagemUnico: "Esta conta já está ligada a outra pessoa da equipe.",
      }),
      atualizado_em: auto("atualizado_em"),
    },
    // O que muda na tela quando este cadastro muda.
    assuntos: ["equipe", "demandas", "agenda", "projetos", "visao"],
    aoExcluir: [
      ["core_demanda", "responsavel_id"],
      ["core_itemagenda", "responsavel_id"],
      ["core_projeto", "responsavel_id"],
    ],
  },

  projeto: {
    tabela: "core_projeto",
    singular: "projeto",
    campos: {
      nome: texto("nome", 140),
      status: escolha("status", STATUS_PROJETO, { padrao: "planejamento" }),
      responsavel: relacao("responsavel", "responsável", "responsavel"),
      prazo: data("prazo"),
      progresso: inteiro("progresso (%)", 100),
      pasta: texto("link da pasta", 200, { branco: true, url: true }),
      descricao: longo("descrição"),
      criado_em: auto("criado_em"),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["projetos", "visao"],
    aoExcluir: [
      ["core_demanda", "projeto_id"],
      ["core_arquivo", "projeto_id"],
    ],
  },

  demanda: {
    tabela: "core_demanda",
    singular: "demanda",
    campos: {
      titulo: texto("título", 200),
      canal: escolha("canal", CANAIS, { branco: true }),
      etapa: escolha("etapa", ETAPAS, { padrao: "backlog" }),
      responsavel: relacao("responsavel", "responsável", "responsavel"),
      projeto: relacao("projeto", "projeto", "projeto"),
      prioridade: escolha("prioridade", PRIORIDADES, { padrao: "media" }),
      prazo: data("prazo"),
      observacoes: longo("observações"),
      imagem: texto("arte", 100, { branco: true, imagem: true }),
      trello_card_id: texto("id do card no Trello", 40, { branco: true, sistema: true }),
      criado_em: auto("criado_em"),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["demandas", "visao"],
    // A tela de uma demanda tambem se atualiza sozinha: assunto "demanda:<id>".
    assuntoDoRegistro: "demanda",
    aoExcluir: [],
    // Filhos apagados junto (o historico e as imagens nao vivem sem a demanda).
    // Os arquivos das imagens quem apaga do disco e a rota, depois.
    cascata: [["core_movimento", "demanda_id"], ["core_anexo", "demanda_id"]],
  },

  itemagenda: {
    tabela: "core_itemagenda",
    singular: "item da agenda",
    campos: {
      titulo: texto("título", 200),
      data: data("data", { nulo: false }),
      hora: { tipo: "hora", rotulo: "hora", nulo: true },
      tipo: escolha("tipo", TIPOS_AGENDA, { padrao: "publicacao" }),
      canal: escolha("canal", CANAIS, { branco: true }),
      responsavel: relacao("responsavel", "responsável", "responsavel"),
      observacoes: longo("observações"),
      imagem: texto("imagem", 100, { branco: true, imagem: true }),
      mlabs_post_id: texto("id do post no mLabs", 40, { branco: true, sistema: true }),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["agenda", "visao"],
    // A tela do item tambem se atualiza sozinha: assunto "itemagenda:<id>".
    assuntoDoRegistro: "itemagenda",
    aoExcluir: [],
    cascata: [["core_anexoagenda", "item_id"]],
  },

  metrica: {
    tabela: "core_metrica",
    singular: "lançamento",
    campos: {
      canal: escolha("canal", CANAIS),
      periodo: data("período", { nulo: false, diaUm: true, ajuda: "Use sempre o dia 1 do mês." }),
      investimento: { tipo: "decimal", rotulo: "investimento (R$)", digitos: 10, casas: 2, padrao: 0 },
      alcance: inteiro("alcance"),
      leads: inteiro("leads"),
      conversas: inteiro("conversas"),
      origem: texto("origem", 20, { padrao: "manual", sistema: true }),
      observacoes: longo("observações"),
      atualizado_em: auto("atualizado_em"),
    },
    unicos: [{ campos: ["canal", "periodo"], mensagem: "Já existe um lançamento deste canal neste mês. Edite o que existe." }],
    assuntos: ["canais"],
    aoExcluir: [],
  },

  influenciador: {
    tabela: "core_influenciador",
    singular: "influenciador",
    campos: {
      nome: texto("nome", 120),
      rede: escolha("rede principal", CANAIS, { branco: true }),
      handle: texto("@", 80, { branco: true }),
      seguidores: inteiro("seguidores"),
      status: escolha("status", STATUS_INFLUENCIADOR, { padrao: "prospeccao" }),
      contrato_ate: data("contrato até"),
      entregas_mes: inteiro("entregas por mês", SMALLINT),
      proxima_entrega: data("próxima entrega"),
      observacoes: longo("observações"),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["influenciadores"],
    aoExcluir: [],
  },

  perfil: {
    tabela: "core_perfildiretor",
    singular: "perfil corporativo",
    campos: {
      nome: texto("nome", 120),
      cargo: texto("cargo", 80, { branco: true }),
      rede: escolha("rede", CANAIS, { branco: true }),
      handle: texto("@", 80, { branco: true }),
      meta_semanal: inteiro("meta por semana", SMALLINT),
      posts_semana: inteiro("publicados nesta semana", SMALLINT),
      ultimo_post: data("último post"),
      observacoes: longo("pauta / observações"),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["perfis"],
    aoExcluir: [],
  },

  arquivo: {
    tabela: "core_arquivo",
    singular: "arquivo",
    campos: {
      nome: texto("nome", 160),
      tipo: escolha("tipo", TIPOS_ARQUIVO, { padrao: "pasta" }),
      projeto: relacao("projeto", "projeto", "projeto"),
      url: texto("link", 200, { branco: true, url: true }),
      observacoes: longo("observações"),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["projetos"],
    aoExcluir: [],
  },
};

/** Nome do modelo -> onde procurar as opcoes de uma relacao. */
export const TABELA_DA_RELACAO = {
  responsavel: "core_responsavel",
  projeto: "core_projeto",
  usuario: "auth_user",
};
