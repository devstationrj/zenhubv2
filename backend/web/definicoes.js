// Os formularios do painel: quais campos, em que ordem, com que dica.
//
// Convencao (a mesma de antes): a lista de campos e escrita a mao, nunca
// "todos os campos do modelo". Campo de integracao (trello_card_id,
// mlabs_post_id, origem) e coisa de sistema e nao aparece sozinho para quem
// cadastra.

import { equipesDaPessoa } from "../dominio/equipes.js";
import { alcanceDaEquipe, filtroDeEquipe } from "../dominio/alcance-equipe.js";
import { HEX_VALIDO } from "../dominio/paleta.js";
import { NIVEIS, podeAdministrar } from "../dominio/permissoes.js";
import { cuidaDoMural } from "../dominio/mural.js";
import { validarSenha } from "../dominio/senhas.js";
import * as contas from "../dominio/contas.js";
import * as repositorio from "../dominio/repositorio.js";

/**
 * As equipes que podem ver um item da agenda: as da pessoa que esta preenchendo.
 * Quem administra escolhe qualquer uma. A equipe ja gravada continua na lista
 * (senao editar um item apagaria a escolha sem ninguem pedir).
 */
async function equipesParaEscolher(banco, usuario, atual) {
  if (podeAdministrar(usuario)) return repositorio.opcoesDeRelacao(banco, "equipe");
  const minhas = usuario?.responsavel?.id ? await equipesDaPessoa(banco, usuario.responsavel.id) : [];
  const opcoes = minhas.map((e) => ({ valor: e.id, rotulo: e.nome }));
  if (atual && !opcoes.some((o) => o.valor === atual)) {
    const e = await banco.um("SELECT id, nome FROM core_equipe WHERE id = ?", [atual]);
    if (e) opcoes.push({ valor: e.id, rotulo: e.nome });
  }
  return opcoes;
}

/**
 * Os projetos que esta conta ve (04/11/2026): a lista do campo "projeto" do arquivo
 * e do trabalho. O projeto atual continua na lista mesmo fora do alcance.
 */
async function projetosParaEscolher(banco, usuario, atual) {
  const f = filtroDeEquipe(await alcanceDaEquipe(banco, usuario), "p.equipe_id");
  const linhas = await banco.consultar(`SELECT p.id, p.nome FROM core_projeto p WHERE ${f.sql} OR p.id = ? ORDER BY p.nome`, [...f.parametros, atual ?? 0]);
  return linhas.map((p) => ({ valor: p.id, rotulo: p.nome }));
}

/**
 * Projeto e arquivo sao sempre de uma equipe (05/11/2026): todo mundo, inclusive quem
 * administra, escolhe a equipe dona (o arquivo pode, em vez disso, ficar num projeto).
 * Quem nao esta em equipe nenhuma nao tem o que escolher e ouve isso.
 */
function exigirEquipe(form, { ouProjeto = false } = {}) {
  if (form.erros.equipe || form.valores.equipe) return;
  if (ouProjeto && form.valores.projeto) return;
  if (!(form.opcoes.equipe ?? []).length) { form.erros.equipe = ["Você não está em nenhuma equipe: peça à Administração para incluir você numa."]; return; }
  form.erros.equipe = [ouProjeto ? "Escolha a equipe dona do arquivo (ou um projeto dela)." : "Escolha a equipe dona do projeto."];
}

const SEM_RESPONSAVEL = { responsavel: "sem responsável" };
/** O que pode ser um nome de usuario (o mesmo que o Django aceitava). */
const USUARIO_VALIDO = /^[\w.@+-]{3,150}$/;

export const DEFINICOES = {
  // ----------------------------------------------- os quadros (Demandas)
  //
  // O campo "lista" do cartao chega com as opcoes montadas na hora, pela rota:
  // sao as listas dos quadros em que a pessoa pode escrever (visoes/demandas.js).

  cartao_demanda: {
    modelo: "cartao",
    campos: [
      { nome: "titulo", placeholder: "Ex.: Carrossel sobre seguro residencial" },
      { nome: "tipo_demanda" },
      { nome: "lista", tipo: "escolha", opcoes: [], rotulo: "lista" },
      { nome: "prazo" },
      { nome: "prioridade" },
      { nome: "cor", ajuda: "A cor identifica a demanda no quadro e na ficha." },
      { nome: "etiquetas", tipo: "texto", max: 300, ajuda: "Separe por vírgulas. Ex.: Instagram, Campanha, Revisão." },
      { nome: "concluida", ajuda: "Marque quando estiver pronta. Dá para marcar direto no quadro também." },
      {
        nome: "imagem", rotulo: "imagem de capa", somenteNovo: true,
        ajuda: "Opcional. Outras imagens se anexam depois, no próprio cartão.",
      },
      { nome: "texto", linhas: 6, placeholder: "O que precisa sair, para quem, com que tom." },
    ],
    vazio: { lista: "escolha a lista" },
  },

  cartao_separador: {
    modelo: "cartao",
    campos: [
      { nome: "titulo", placeholder: "Ex.: MAIO, JUNHO, Campanha de Natal" },
      { nome: "lista", tipo: "escolha", opcoes: [], rotulo: "lista" },
      { nome: "cor" },
    ],
    vazio: { lista: "escolha a lista" },
  },

  cartao_anotacao: {
    modelo: "cartao",
    campos: [
      { nome: "titulo", placeholder: "Ex.: Ideias para a campanha de dezembro" },
      { nome: "lista", tipo: "escolha", opcoes: [], rotulo: "lista" },
      { nome: "cor", ajuda: "A cor do post-it no quadro." },
      {
        nome: "imagem", rotulo: "imagem de capa", somenteNovo: true,
        ajuda: "Opcional. Outras imagens se anexam depois, no próprio cartão.",
      },
      { nome: "texto", rotulo: "anotação", linhas: 10, placeholder: "Escreva à vontade." },
    ],
    vazio: { lista: "escolha a lista" },
  },

  quadro: {
    modelo: "quadro",
    campos: [
      { nome: "nome", placeholder: "Ex.: Calendário editorial, Influenciadores" },
      { nome: "cor" },
      { nome: "capa", ajuda: "Uma imagem para identificar o quadro e usar como fundo. Até 8 MB." },
      { nome: "descricao", linhas: 3, placeholder: "O que a equipe organiza neste quadro?" },
    ],
  },

  lista: {
    modelo: "lista",
    campos: [{ nome: "nome", placeholder: "Ex.: Ideias, Para revisar, Feito" }, { nome: "cor" }],
  },

  // Chamar alguem para o quadro. As contas chegam com as opcoes montadas pela rota.
  membro: {
    campos: [
      { nome: "conta", tipo: "escolha", rotulo: "quem", opcoes: [] },
      {
        nome: "papel", tipo: "escolha", rotulo: "o que pode fazer", padrao: "leitor",
        opcoes: [["leitor", "Só vê"], ["editor", "Pode editar"]],
      },
    ],
    vazio: { conta: "escolha a pessoa" },
  },

  itemagenda: {
    modelo: "itemagenda",
    campos: [
      { nome: "titulo", placeholder: "Ex.: Gravação do episódio 12" },
      { nome: "data" },
      { nome: "hora" },
      { nome: "tipo" },
      { nome: "canal" },
      {
        nome: "visibilidade", rotulo: "quem vê",
        ajuda: "Pessoal fica com você. Da equipe usa uma equipe sua. Conjunta compartilha o compromisso com equipes ou colaboradores escolhidos.",
      },
      { nome: "equipe", opcoesPara: equipesParaEscolher, ajuda: "Só vale com “Só uma equipe”." },
      { nome: "equipes", tipo: "multipla", numerico: true, branco: true, opcoes: [], rotulo: "equipes da agenda conjunta", ajuda: "Escolha uma ou mais equipes. Todas acompanham o mesmo compromisso, sem duplicar.", grupoAgenda: "conjunta" },
      { nome:"colaboradores", tipo:"multipla", numerico:true, branco:true, opcoes:[], rotulo:"colaboradores do grupo", ajuda:"Selecione pessoas de qualquer setor. Não compartilha agendas particulares.", grupoAgenda:"grupo" },
      {
        nome: "imagem", rotulo: "imagem de capa", somenteNovo: true,
        ajuda: "Opcional. Outras imagens se anexam depois, no próprio item.",
      },
      { nome: "observacoes", linhas: 4 },
    ],
    vazio: { equipe: "escolha a equipe" },
    // "Só uma equipe" pede a equipe; nas outras escolhas a equipe nao faz sentido e sai.
    async validar(form) {
      if (form.erros.visibilidade || form.erros.equipe || form.erros.equipes || form.erros.colaboradores) return;
      if (form.valores.visibilidade === "equipe") {
        if (!form.valores.equipe) form.erros.equipe = ["Escolha a equipe que vê este item."];
      } else {
        form.valores.equipe = null;
      }
      if (form.valores.visibilidade === "conjunta") {
        if (!form.valores.equipes?.length) form.erros.equipes = ["Escolha ao menos uma equipe para compartilhar este compromisso."];
        else if (form.valores.equipes.length > 100) form.erros.equipes = ["Escolha até 100 equipes por compromisso."];
      } else form.valores.equipes = [];
      if(form.valores.visibilidade==="grupo"){if(!form.valores.colaboradores?.length||form.valores.colaboradores.length>100)form.erros.colaboradores=["Escolha de 1 a 100 colaboradores."];}
      else form.valores.colaboradores=[];
    },
  },

  // ------------------------------------------------- a esteira (22/10/2026)
  trabalho: {
    modelo: "trabalho",
    campos: [
      { nome: "titulo", placeholder: "Ex.: Carrossel sobre seguro residencial" },
      { nome: "tipo" },
      { nome: "etapa", ajuda: "Em que ponto da esteira está. Dá para arrastar depois." },
      { nome: "prazo" },
      { nome: "prioridade" },
      { nome: "urgente", ajuda: "Põe a bandeira vermelha no cartão." },
      { nome: "equipe", opcoesPara: equipesParaEscolher, ajuda: "Quem é dono deste trabalho: só a equipe (e quem administra) mexe nele." },
      { nome: "responsavel" },
      { nome: "projeto" },
      { nome: "aprovacao" },
      { nome: "descricao", linhas: 6, placeholder: "O que precisa sair, para quem, com que tom, referências." },
    ],
    vazio: { equipe: "sem equipe (todo mundo mexe)", responsavel: "sem responsável", projeto: "sem projeto", aprovacao: "sem aprovação" },
  },

  etapa: {
    modelo: "etapa",
    campos: [
      { nome: "nome", placeholder: "Ex.: Revisão" },
      { nome: "descricao", linhas: 3, placeholder: "O que acontece com o trabalho nesta etapa." },
      { nome: "cor" },
      { nome: "equipe", ajuda: "Quem recebe o trabalho quando ele chega aqui. Aparece nas etapas do projeto." },
      { nome: "entregue", ajuda: "Marque na etapa final: os cartões nela ficam apagados e saem dos prazos." },
    ],
    vazio: { equipe: "ninguém em especial" },
  },

  // ------------------------------------------------- o mural (22/10/2026)
  aviso: {
    modelo: "aviso",
    campos: [
      { nome: "titulo", placeholder: "Ex.: Reunião geral na sexta às 10h" },
      { nome: "capa", ajuda: "Opcional, em paisagem. Aparece no destaque, nos importantes e na esteira do mural." },
      { nome: "fixado", somenteQuem: cuidaDoMural, ajuda: "Vira o destaque do mural, em cima de todos os outros." },
      { nome: "texto", linhas: 8, placeholder: "O recado. Cada linha vira uma chamada embaixo do título." },
    ],
  },

  projeto: {
    modelo: "projeto",
    campos: [
      { nome: "nome" },
      { nome: "status" },
      { nome: "equipe", opcoesPara: equipesParaEscolher, ajuda: "Só essa equipe (e quem administra) vê o projeto, a esteira e os arquivos dele." },
      { nome: "responsavel" },
      { nome: "prazo" },
      { nome: "progresso", passo: 5 },
      { nome: "pasta", placeholder: "https://drive.google.com/..." },
      { nome: "descricao", linhas: 5 },
      { nome: "capa", ajuda: "Opcional. Aparece no topo do cartão do projeto, em formato paisagem." },
      { nome: "cor", ajuda: "A faixa e os detalhes do cartão." },
      { nome: "borda" },
      { nome: "fonte" },
    ],
    vazio: { ...SEM_RESPONSAVEL, equipe: "escolha a equipe" },
    async validar(form) { exigirEquipe(form); },
  },

  influenciador: {
    modelo: "influenciador",
    campos: [
      { nome: "nome" },
      { nome: "rede" },
      { nome: "handle", placeholder: "@perfil" },
      { nome: "seguidores" },
      { nome: "status" },
      { nome: "contrato_ate" },
      { nome: "entregas_mes" },
      { nome: "proxima_entrega" },
      { nome: "observacoes", linhas: 4 },
      { nome: "capa", ajuda: "Opcional. A foto ou um print do perfil, para reconhecer de longe." },
    ],
  },

  perfil: {
    modelo: "perfil",
    campos: [
      { nome: "nome" },
      { nome: "cargo" },
      { nome: "rede" },
      { nome: "handle", placeholder: "@perfil" },
      { nome: "meta_semanal" },
      { nome: "posts_semana" },
      { nome: "ultimo_post" },
      { nome: "observacoes", linhas: 5 },
    ],
  },

  arquivo: {
    modelo: "arquivo",
    campos: [
      { nome: "nome" },
      { nome: "tipo" },
      { nome: "projeto", opcoesPara: projetosParaEscolher, ajuda: "Com projeto, o arquivo é da equipe do projeto." },
      { nome: "equipe", opcoesPara: equipesParaEscolher, ajuda: "Sem projeto, só essa equipe (e quem administra) vê o arquivo." },
      { nome: "arquivo", ajuda: "PDF, Word, Excel, PowerPoint, CSV, TXT, ZIP, áudio, PSD e afins, até 25 MB. Fica guardado no Zen Plus e só quem vê o arquivo baixa." },
      { nome: "url", placeholder: "https://drive.google.com/...", ajuda: "Opcional: o link no Drive ou onde mais o arquivo estiver." },
      { nome: "observacoes", linhas: 4 },
      { nome: "capa", ajuda: "Opcional. Um print ou a arte, para reconhecer o arquivo de longe." },
    ],
    vazio: { projeto: "nenhum projeto", equipe: "escolha a equipe" },
    async validar(form) { exigirEquipe(form, { ouProjeto: true }); },
  },

  // A paleta de cores (dominio/paleta.js): nome e o hexadecimal, como #FF1234.
  cor: {
    modelo: "cor",
    campos: [
      { nome: "nome", placeholder: "Ex.: Vermelho Zen" },
      { nome: "hex", placeholder: "#FF1234", ajuda: "Escolha no mapa, na régua de brilho, nas cores básicas ou nas suas cores. O código aparece ao lado." },
    ],
    async validar(form) {
      if (form.erros.hex) return;
      const hex = String(form.valores.hex ?? "").trim();
      if (!HEX_VALIDO.test(hex)) form.erros.hex = ["Use o formato #RRGGBB, como #FF1234."];
      else form.valores.hex = hex.toUpperCase();
    },
  },

  // Responsavel e sempre uma PESSOA, nunca um setor: o setor vai no campo
  // `area`. "Marketing" como responsavel nao diz a ninguem quem vai fazer.
  //
  // Ligar uma conta de acesso a pessoa e coisa de quem administra: quem so edita
  // o trabalho do dia nao escolhe quem entra no painel.
  responsavel: {
    modelo: "responsavel",
    campos: [
      { nome: "nome", placeholder: "Ex.: Thais" },
      { nome: "area", placeholder: "Ex.: Design, Audiovisual, Diretoria" },
      { nome: "foto", ajuda: "Opcional. Aparece inteira no cartão da pessoa, em retrato — prefira uma foto em pé." },
      { nome: "bio", linhas: 4, placeholder: "Ex.: Cuida das artes e dos vídeos curtos. Na Zen desde 2024.",
        ajuda: "Opcional. Um parágrafo curto (até 400 caracteres), mostrado no cartão da pessoa." },
      {
        nome: "ativo",
        ajuda: "Desmarque quando a pessoa sair: ela some das listas de escolha, mas o histórico dela fica.",
      },
    ],
  },
};

// ------------------------------------------------------- pessoa e conta juntas
//
// Nao e ModelForm: mexe em duas tabelas (Responsavel e a conta) que precisam
// nascer ou mudar juntas. A senha so aparece enquanto a pessoa ainda nao tem
// conta (ao criar a pessoa, ou ao dar acesso a quem ja estava na equipe) —
// trocar depois e outra tela, de proposito.

const opcoesDeNivel = [
  ["", "sem acesso ao painel"],
  ...NIVEIS.map(([grupo, rotulo, explicacao]) => [grupo, `${rotulo} — ${explicacao}`]),
];

/** Definicao do formulario de pessoa+conta. `pessoa` = quem esta sendo editado (ou null). */
export function definicaoDePessoa(pessoa) {
  // Sem conta ainda: se o formulario ganhar um usuario, a conta nasce agora e
  // precisa de senha. Sem ela, a conta existiria sem conseguir entrar.
  const semConta = !pessoa?.usuario_id;
  return {
    campos: [
      { nome: "nome", tipo: "texto", rotulo: "nome", max: 80, placeholder: "Ex.: Thais" },
      { nome: "area", tipo: "texto", rotulo: "área", max: 60, branco: true, placeholder: "Ex.: Design, Audiovisual",
        ajuda: "O setor da pessoa. Serve para leitura, não muda permissão." },
      { nome: "usuario", tipo: "texto", rotulo: "usuário de acesso", max: 150, branco: true, placeholder: "Ex.: thais",
        ajuda: semConta ? "Deixe em branco para quem não entra no painel — um freelancer, por exemplo." : "O vínculo da conta é permanente. Use Bloquear para suspender o acesso." },
      { nome: "email", tipo: "texto", email: true, rotulo: "e-mail", max: 254, branco: true },
      ...(semConta
        ? [{ nome: "senha", tipo: "senha", rotulo: "senha inicial", branco: true,
             ajuda: "Só quando a conta é criada. A pessoa deve trocar no primeiro acesso." }]
        : []),
      { nome: "nivel", tipo: "escolha", rotulo: "nível de acesso", opcoes: opcoesDeNivel, branco: true },
      { nome: "ativo", tipo: "booleano", rotulo: "ativo", padrao: true,
        ajuda: "Desmarque quando a pessoa sair: ela some das listas, mas o histórico dela fica." },
    ],

    async validar(form) {
      const v = form.valores;
      const banco = form.banco;

      if (!semConta && !v.usuario) {
        form.erros.usuario = ["Não é permitido remover o vínculo da conta. Use Bloquear para suspender o acesso."];
      }
      if (semConta && pessoa && v.usuario && await banco.um("SELECT id FROM core_itemagenda WHERE responsavel_id = ? AND visibilidade IN ('pessoal','grupo') LIMIT 1", [pessoa.id])) {
        form.erros.usuario = ["Este cadastro possui dados pessoais antigos. Não é permitido atribuí-los a uma nova conta."];
      }

      if (!form.erros.nome && (await repositorio.jaExiste(banco, "responsavel", ["nome"], { nome: v.nome }, pessoa?.id ?? null))) {
        form.erros.nome = ["Já existe uma pessoa na equipe com este nome."];
      }

      // A mesma regra de quando a propria pessoa troca o nome de usuario (abaixo).
      if (v.usuario && !form.erros.usuario && !USUARIO_VALIDO.test(v.usuario)) {
        form.erros.usuario = ["Use de 3 a 150 caracteres: letras, números e . _ - @ +, sem espaço."];
      }
      if (v.usuario && !form.erros.usuario && (await contas.loginEmUso(banco, v.usuario, pessoa?.usuario_id ?? null))) {
        form.erros.usuario = ["Já existe uma conta com este usuário."];
      }
      // So acrescenta um erro onde o campo ainda nao tem um: se "nivel" veio
      // invalido, a mensagem certa ja esta la e nao pode ser trocada por outra.
      if (v.nivel && !v.usuario && !form.erros.usuario) {
        form.erros.usuario = ["Para dar um nível de acesso, a pessoa precisa de um usuário."];
      }
      if (v.usuario && !v.nivel && !form.erros.nivel) {
        form.erros.nivel = ["Escolha o que esta pessoa pode fazer no painel."];
      }

      if (semConta && v.usuario && !v.senha && !form.erros.senha) {
        // Conta nova sem senha nao consegue entrar e ninguem percebe ate ela tentar.
        form.erros.senha = ["Defina uma senha inicial para a pessoa conseguir entrar."];
      }
      if (semConta && v.usuario && v.senha) {
        const motivos = validarSenha(v.senha, { usuario: v.usuario, email: v.email, nome: v.nome });
        if (motivos.length) form.erros.senha = motivos;
      }
    },
  };
}

// --------------------------------------------------------------------- equipe
//
// Nome, cor, líder e membros. Pessoas ativas, inclusive administradores e
// superusuários, chegam da rota; integrantes atuais continuam disponíveis.

/** Definicao do formulario de equipe. `pessoas` = pessoasElegiveis(...). */
export function definicaoDeEquipe(pessoas, pais = []) {
  const opcoes = pessoas.map((p) => [String(p.id), p.nome, { foto: p.foto, iniciais: p.iniciais, detalhe: p.area }]);
  return {
    modelo: "equipe",
    campos: [
      { nome: "nome", placeholder: "Ex.: Audiovisual, Design, Diretoria" },
      { nome: "cor", ajuda: "A cor da equipe no organograma e nos cartões." },
      { nome: "pai", tipo: "escolha", rotulo: "equipe de cima", opcoes: pais, branco: true,
        ajuda: "No organograma, esta equipe aparece abaixo da escolhida. Vazio = logo abaixo da administração." },
      { nome: "lider", tipo: "escolha", rotulo: "líder do setor", opcoes: opcoes.map(([v, r]) => [v, r]), branco: true,
        ajuda: "Escolha quem responde pelo setor. O líder entra automaticamente como membro. Isso não altera o nível de acesso da conta." },
      { nome: "sem_lider", ajuda: "Para grupos sem chefia, como os fundadores ou um comitê: o organograma deixa de mostrar a vaga \"Sem líder\". Marcar desfaz o líder escolhido acima." },
      { nome: "edita_mural", ajuda: "Quem está na equipe publica, edita, exclui e fixa qualquer aviso do Mural." },
      { nome: "membros", tipo: "multipla", rotulo: "membros", opcoes, numerico: true, branco: true,
        ajuda: "Uma pessoa pode participar de vários setores. Administradores e superusuários também podem ser membros e líderes." },
      { nome: "descricao", linhas: 3, placeholder: "Ex.: Grava, edita e entrega os vídeos do podcast e das redes." },
    ],
    vazio: { lider: "sem líder por enquanto", pai: "nenhuma (abaixo da administração)" },
    async validar(form) {
      form.valores.pai = form.valores.pai ? Number(form.valores.pai) : null;
      form.valores.sem_lider = Boolean(form.valores.sem_lider);
      form.valores.edita_mural = Boolean(form.valores.edita_mural);
      if (form.valores.lider && !form.valores.sem_lider) form.valores.lider = Number(form.valores.lider);
      else form.valores.lider = null;
    },
  };
}

/** Redefinicao administrativa: a senha precisa ser valida para a conta de destino. */
export const DEFINICAO_TROCAR_SENHA = {
  campos: [
    { nome: "senha", tipo: "senha", rotulo: "senha nova",
      ajuda: "Combine com a pessoa e peça para ela trocar depois de entrar." },
    { nome: "repetir", tipo: "senha", rotulo: "repita a senha nova" },
  ],
  async validar(form) {
    const v = form.valores;
    if (v.senha && v.repetir && v.senha !== v.repetir) form.erros.repetir = ["As duas não conferem."];
    if (v.senha && !form.erros.senha) {
      const alvo = form.contexto.alvo ?? {};
      const motivos = validarSenha(v.senha, { usuario: alvo.username, email: alvo.email, nome: alvo.nome });
      if (motivos.length) form.erros.senha = motivos;
    }
  },
};

/** "Trocar a minha senha": pede a atual, para uma sessao esquecida aberta nao virar sequestro de conta. */
export const DEFINICAO_SENHA_PROPRIA = {
  campos: [
    { nome: "atual", tipo: "senha", rotulo: "senha atual" },
    { nome: "nova", tipo: "senha", rotulo: "senha nova" },
    { nome: "repetir", tipo: "senha", rotulo: "repita a senha nova" },
  ],
  async validar(form) {
    const v = form.valores;
    if (v.nova && v.repetir && v.nova !== v.repetir) form.erros.repetir = ["As duas não conferem."];
    if (v.nova && !form.erros.nova) {
      const eu = form.usuario ?? {};
      const motivos = validarSenha(v.nova, { usuario: eu.username, email: eu.email, nome: eu.nome });
      if (motivos.length) form.erros.nova = motivos;
    }
  },
};

/** "Trocar o meu nome de usuario": confirma so com a senha atual — nome e senha nova nao sao pedidos juntos. */
export const DEFINICAO_USUARIO_PROPRIO = {
  campos: [
    { nome: "novo", tipo: "texto", rotulo: "nome de usuário novo", max: 150, placeholder: "Ex.: thais",
      ajuda: "É o que você digita para entrar. Letras, números e . _ - @ +, sem espaço." },
    { nome: "atual", tipo: "senha", rotulo: "sua senha", ajuda: "Para confirmar que é você mesmo." },
  ],
  async validar(form) {
    const v = form.valores;
    const eu = form.usuario ?? {};
    if (!v.novo || form.erros.novo) return;
    if (!USUARIO_VALIDO.test(v.novo)) {
      form.erros.novo = ["Use de 3 a 150 caracteres: letras, números e . _ - @ +, sem espaço."];
    } else if (v.novo === eu.username) {
      form.erros.novo = ["Esse já é o seu nome de usuário."];
    } else if (await contas.loginEmUso(form.banco, v.novo, eu.id)) {
      form.erros.novo = ["Já existe uma conta com este usuário."];
    }
  },
};

// -------------------------------------------------------------- pedir acesso
//
// Quem nao tem conta pede pelo e-mail na tela de entrar (21/10/2026). O pedido
// so vira conta quando alguem da Administracao aceita; ate la, nada entra. O
// e-mail vai ser o login, por isso passa pela mesma regra de senha parecida.

export const DEFINICAO_PEDIR_ACESSO = {
  campos: [
    { nome: "nome", tipo: "texto", rotulo: "seu nome", max: 80, placeholder: "Ex.: Thais Souza" },
    { nome: "email", tipo: "texto", email: true, rotulo: "seu e-mail", max: 254, placeholder: "voce@zenseguros.com.br",
      ajuda: "Vai ser o seu usuário para entrar." },
    { nome: "senha", tipo: "senha", rotulo: "escolha uma senha" },
    { nome: "repetir", tipo: "senha", rotulo: "repita a senha" },
  ],

  async validar(form) {
    const v = form.valores;
    const banco = form.banco;
    if (v.email && !form.erros.email) {
      if (await contas.emailEmUso(banco, v.email)) {
        form.erros.email = ["Já existe uma conta com este e-mail. Se for a sua, é só entrar."];
      } else if (await contas.pedidoPorEmail(banco, v.email)) {
        form.erros.email = ["Já existe um pedido com este e-mail esperando liberação."];
      }
    }
    if (v.senha && v.repetir && v.senha !== v.repetir) form.erros.repetir = ["As duas não conferem."];
    if (v.senha && !form.erros.senha) {
      const motivos = validarSenha(v.senha, { usuario: v.email, email: v.email, nome: v.nome });
      if (motivos.length) form.erros.senha = motivos;
    }
  },
};
