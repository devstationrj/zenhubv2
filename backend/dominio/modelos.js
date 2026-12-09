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

// Os cartoes dos quadros (Demandas): demanda tem prazo, prioridade e "concluida";
// anotacao e texto livre com cor de post-it.
export const TIPOS_CARTAO = [
  ["demanda", "Demanda"],
  ["anotacao", "Anotação"],
  ["separador", "Separador"],
];

/** A classificação do trabalho dentro de um cartão de demanda. */
export const TIPOS_DEMANDA = [
  ["geral", "Geral"],
  ["gravacao", "Gravação"],
  ["live", "Livestream"],
  ["workshop", "Workshop"],
  ["publicacao", "Publicação"],
  ["reuniao", "Reunião"],
  ["edicao", "Edição"],
  ["entrega", "Entrega"],
  ["evento", "Evento"],
];

export const CORES_ANOTACAO = [
  ["amarelo", "Amarelo"],
  ["laranja", "Laranja"],
  ["ciano", "Ciano"],
  ["verde", "Verde"],
  ["azul", "Azul"],
  ["rosa", "Rosa"],
  ["roxo", "Roxo"],
  ["cinza", "Cinza"],
];

/** As listas que todo quadro novo ganha (depois cada um renomeia, apaga ou cria outras). */
export const LISTAS_INICIAIS = ["A fazer", "Fazendo", "Feito"];

// A cor da equipe: a faixa do cartao no organograma e, depois, o selo nos cartoes
// e no calendario. Nomes, nao hexadecimais: cada tema (Dia/Noite) pinta do seu jeito.
export const CORES_EQUIPE = [
  ["azul", "Azul"],
  ["verde", "Verde"],
  ["laranja", "Laranja"],
  ["rosa", "Rosa"],
  ["roxo", "Roxo"],
  ["ciano", "Ciano"],
  ["cinza", "Cinza"],
];

// O cartao do projeto e personalizado (22/10/2026): cor (as mesmas das equipes),
// borda e a fonte do titulo. Sao classes de CSS, nao valores livres.
const BORDAS_PROJETO = [
  ["fina", "Fina"],
  ["grossa", "Grossa, na cor"],
  ["nenhuma", "Sem borda"],
];

const FONTES_TITULO = [
  ["padrao", "Padrão (DM Sans)"],
  ["destaque", "Destaque (caixa alta, pesada)"],
  ["serifa", "Serifa (editorial)"],
  ["mono", "Monoespaçada (técnica)"],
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
  ["evento", "Evento"],
];

// Quem ve um item da agenda (22/10/2026): todo mundo (como sempre foi), so uma
// equipe (equipe_id) ou so quem criou (o responsavel). A regra mora em consultas.js.
export const VISIBILIDADES_AGENDA = [
  ["todos", "Todo mundo"],
  ["equipe", "Só uma equipe"],
  ["pessoal", "Só eu"],
  ["conjunta", "Conjunta · equipes escolhidas"],
  ["grupo", "Conjunta · colaboradores escolhidos"],
];

// A esteira de producao (22/10/2026): o que e cada trabalho e em que pe esta a aprovacao.
export const TIPOS_TRABALHO = [
  ["post", "Post"],
  ["carrossel", "Carrossel"],
  ["reels", "Reels"],
  ["video", "Vídeo"],
  ["podcast", "Podcast"],
  ["texto", "Texto"],
  ["arte", "Arte"],
  ["campanha", "Campanha"],
  ["outro", "Outro"],
];

export const APROVACOES = [
  ["pendente", "Pendente"],
  ["aprovado", "Aprovado"],
  ["reprovado", "Reprovado"],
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
    assuntos: ["equipe", "agenda", "projetos", "visao"],
    aoExcluir: [
      ["core_itemagenda", "responsavel_id"],
      ["core_projeto", "responsavel_id"],
    ],
  },

  // A equipe (um setor, um grupo de trabalho). Os membros ficam em core_equipemembro,
  // fora do descritor: dominio/equipes.js grava os dois juntos.
  equipe: {
    tabela: "core_equipe",
    singular: "equipe",
    campos: {
      nome: texto("nome", 80, { unico: true, mensagemUnico: "Já existe uma equipe com este nome." }),
      cor: escolha("cor", CORES_EQUIPE, { padrao: "azul", paleta: true }),
      descricao: longo("o que a equipe faz", { max: 300 }),
      lider: relacao("lider", "líder", "responsavel"),
      // Equipe sem lider de proposito (06/11/2026): nem a vaga "Sem lider" aparece.
      sem_lider: { tipo: "booleano", rotulo: "esta equipe não tem líder", padrao: false },
      // Equipe que edita o Mural (10/11/2026): os membros cuidam de todos os avisos.
      edita_mural: { tipo: "booleano", rotulo: "esta equipe edita o Mural", padrao: false },
      // A hierarquia do organograma (04/11/2026): a equipe de cima e a ordem entre irmas.
      pai: relacao("pai", "equipe de cima", "equipe"),
      posicao: inteiro("posição", INT),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["equipe", "administracao"],
    aoExcluir: [],
    cascata: [["core_agendaequipe", "equipe_id"], ["core_equipemembro", "equipe_id"]],
  },

  // A esteira: as etapas (Zen Fluxo) e os trabalhos que andam por elas.
  etapa: {
    tabela: "core_etapa",
    singular: "etapa",
    campos: {
      nome: texto("nome", 60),
      projeto: relacao("projeto", "projeto", "projeto", { sistema: true }),
      descricao: longo("o que acontece nesta etapa", { max: 300 }),
      cor: escolha("cor", CORES_EQUIPE, { padrao: "azul", paleta: true }),
      equipe: relacao("equipe", "equipe que recebe o trabalho", "equipe"),
      entregue: { tipo: "booleano", rotulo: "é o fim da esteira (trabalho entregue)", padrao: false },
      posicao: inteiro("posição", INT, { sistema: true }),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["esteira", "pauta", "fluxo", "projetos", "visao"],
    aoExcluir: [],
  },

  trabalho: {
    tabela: "core_trabalho",
    singular: "trabalho",
    campos: {
      titulo: texto("título", 200),
      tipo: escolha("tipo", TIPOS_TRABALHO, { padrao: "post" }),
      descricao: longo("descrição"),
      etapa: relacao("etapa", "etapa", "etapa", { nulo: false }),
      posicao: inteiro("posição", INT, { sistema: true }),
      prioridade: escolha("prioridade", PRIORIDADES, { padrao: "media" }),
      urgente: { tipo: "booleano", rotulo: "urgente", padrao: false },
      prazo: data("prazo"),
      aprovacao: escolha("aprovação", APROVACOES, { padrao: "", branco: true }),
      equipe: relacao("equipe", "equipe", "equipe"),
      responsavel: relacao("responsavel", "responsável", "responsavel"),
      projeto: relacao("projeto", "projeto", "projeto"),
      criado_por: relacao("criado_por", "criado por", "usuario", { sistema: true }),
      criado_em: auto("criado_em"),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["esteira", "pauta", "fluxo", "projetos", "visao"],
    assuntoDoRegistro: "trabalho",
    aoExcluir: [],
  },

  // O aviso do Mural: para toda a empresa (sem equipe) ou para uma equipe.
  aviso: {
    tabela: "core_aviso",
    singular: "aviso",
    campos: {
      titulo: texto("título", 160),
      texto: longo("aviso", { branco: false }),
      capa: texto("imagem de capa", 100, { branco: true, imagem: true }),
      equipe: relacao("equipe", "para quem", "equipe"),
      fixado: { tipo: "booleano", rotulo: "fixado no topo", padrao: false },
      criado_por: relacao("criado_por", "criado por", "usuario", { sistema: true }),
      criado_em: auto("criado_em"),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["mural", "visao"],
    aoExcluir: [],
  },

  projeto: {
    tabela: "core_projeto",
    singular: "projeto",
    campos: {
      nome: texto("nome", 140),
      status: escolha("status", STATUS_PROJETO, { padrao: "planejamento" }),
      responsavel: relacao("responsavel", "responsável", "responsavel"),
      // A equipe dona (04/11/2026): so ela ve o projeto; sem equipe, a empresa inteira.
      equipe: relacao("equipe", "equipe", "equipe"),
      prazo: data("prazo"),
      progresso: inteiro("progresso (%)", 100, { ajuda: "Usado enquanto o projeto não tem trabalhos. Depois, o avanço é calculado pelas entregas da esteira." }),
      pasta: texto("link da pasta", 200, { branco: true, url: true }),
      descricao: longo("descrição"),
      capa: texto("imagem de capa", 100, { branco: true, imagem: true }),
      cor: escolha("cor do cartão", CORES_EQUIPE, { padrao: "azul", paleta: true }),
      borda: escolha("borda", BORDAS_PROJETO, { padrao: "fina" }),
      fonte: escolha("fonte do título", FONTES_TITULO, { padrao: "padrao" }),
      criado_em: auto("criado_em"),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["projetos", "arquivos", "visao"],
    aoExcluir: [
      ["core_arquivo", "projeto_id"],
    ],
    cascata: [["core_trabalho", "projeto_id"], ["core_etapa", "projeto_id"]],
  },

  // ------------------------------------------- os quadros (aba Demandas)
  //
  // Quem pode ver e mexer num quadro nao sai do grupo da conta, e sim de ser o
  // dono ou membro dele (dominio/quadros.js). Por isso estes tres modelos nao
  // passam pelas rotas genericas de cadastro nem pelo servicos.criar: quem grava
  // e avisa e dominio/quadros.js, no assunto do quadro ("quadro:<id>").

  quadro: {
    tabela: "core_quadro",
    singular: "quadro",
    campos: {
      nome: texto("nome do quadro", 80),
      descricao: longo("descrição", { max: 2000 }),
      cor: escolha("cor do quadro", CORES_EQUIPE, { padrao: "azul", paleta: true }),
      capa: texto("capa do quadro", 100, { branco: true, imagem: true }),
      dono: relacao("dono", "dono", "usuario", { nulo: false, sistema: true }),
      criado_em: auto("criado_em"),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: [],
    aoExcluir: [],
  },

  lista: {
    tabela: "core_lista",
    singular: "lista",
    campos: {
      nome: texto("nome da lista", 60),
      cor: escolha("cor da lista", CORES_EQUIPE, { padrao: "cinza", paleta: true }),
      arquivada: { tipo: "booleano", rotulo: "arquivada", padrao: false },
      quadro: relacao("quadro", "quadro", "quadro", { nulo: false, sistema: true }),
      posicao: inteiro("posição", INT, { sistema: true }),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: [],
    aoExcluir: [],
  },

  cartao: {
    tabela: "core_cartao",
    singular: "cartão",
    campos: {
      titulo: texto("título", 200),
      tipo: escolha("tipo", TIPOS_CARTAO, { padrao: "demanda", sistema: true }),
      tipo_demanda: escolha("tipo da demanda", TIPOS_DEMANDA, { padrao: "geral" }),
      lista: relacao("lista", "lista", "lista", { nulo: false }),
      texto: longo("descrição"),
      etiquetas: longo("etiquetas", { max: 2000, padrao: "[]" }),
      arquivado: { tipo: "booleano", rotulo: "arquivado", padrao: false },
      responsavel: relacao("responsavel", "responsável", "usuario"),
      origem_url: texto("origem", 500, { branco: true, sistema: true }),
      extras_trello: longo("informações do Trello", { padrao: "{}", sistema: true }),
      prazo: data("prazo"),
      prioridade: escolha("prioridade", PRIORIDADES, { padrao: "media" }),
      concluida: { tipo: "booleano", rotulo: "concluída", padrao: false },
      cor: escolha("cor", CORES_ANOTACAO, { padrao: "amarelo", paleta: true }),
      posicao: inteiro("posição", INT, { sistema: true }),
      imagem: texto("imagem", 100, { branco: true, imagem: true }),
      criado_por: relacao("criado_por", "criado por", "usuario", { sistema: true }),
      criado_em: auto("criado_em"),
      atualizado_em: auto("atualizado_em"),
    },
    // A tela do cartao se atualiza sozinha (assunto "cartao:<id>"); o quadro, pelo
    // assunto dele, que dominio/quadros.js avisa.
    assuntos: [],
    assuntoDoRegistro: "cartao",
    aoExcluir: [],
    cascata: [["core_anexocartao", "cartao_id"]],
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
      visibilidade: escolha("quem vê", VISIBILIDADES_AGENDA, { padrao: "todos" }),
      equipe: relacao("equipe", "equipe", "equipe"),
      observacoes: longo("observações"),
      imagem: texto("imagem", 100, { branco: true, imagem: true }),
      mlabs_post_id: texto("id do post no mLabs", 40, { branco: true, sistema: true }),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["agenda", "visao"],
    // A tela do item tambem se atualiza sozinha: assunto "itemagenda:<id>".
    assuntoDoRegistro: "itemagenda",
    aoExcluir: [],
    cascata: [["core_agendacolaborador","item_id"],["core_agendaequipe", "item_id"], ["core_anexoagenda", "item_id"]],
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
      capa: texto("imagem", 100, { branco: true, imagem: true }),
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

  // A paleta de cores personalizada (dominio/paleta.js): nome e hexadecimal.
  cor: {
    tabela: "core_cor",
    singular: "cor",
    campos: {
      nome: texto("nome", 40, { unico: true, mensagemUnico: "Já existe uma cor com este nome." }),
      hex: texto("cor", 7, { seletorDeCor: true }),
      posicao: inteiro("posição", INT),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["administracao", "equipe", "projetos", "demandas", "visao"],
    aoExcluir: [],
  },

  arquivo: {
    tabela: "core_arquivo",
    singular: "arquivo",
    campos: {
      nome: texto("nome", 160),
      tipo: escolha("tipo", TIPOS_ARQUIVO, { padrao: "pasta" }),
      projeto: relacao("projeto", "projeto", "projeto"),
      // Sem projeto, a equipe dona do arquivo; com projeto, vale a equipe do projeto.
      equipe: relacao("equipe", "equipe", "equipe"),
      // O arquivo de verdade (05/11/2026): caminho em media/arquivos/docs/, nome original e tamanho.
      arquivo: texto("arquivo anexado", 200, { branco: true, documento: true }),
      arquivo_nome: texto("nome do arquivo", 255, { branco: true }),
      arquivo_tamanho: inteiro("tamanho do arquivo"),
      url: texto("link", 200, { branco: true, url: true }),
      observacoes: longo("observações"),
      capa: texto("imagem", 100, { branco: true, imagem: true }),
      atualizado_em: auto("atualizado_em"),
    },
    assuntos: ["arquivos", "projetos"],
    aoExcluir: [],
  },
};
