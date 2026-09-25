// Os formularios do painel: quais campos, em que ordem, com que dica.
//
// Convencao (a mesma de antes): a lista de campos e escrita a mao, nunca
// "todos os campos do modelo". Campo de integracao (trello_card_id,
// mlabs_post_id, origem) e coisa de sistema e nao aparece sozinho para quem
// cadastra.

import { NIVEIS, podeAdministrar } from "../dominio/permissoes.js";
import { validarSenha } from "../dominio/senhas.js";
import * as contas from "../dominio/contas.js";
import * as repositorio from "../dominio/repositorio.js";

const SEM_RESPONSAVEL = { responsavel: "sem responsavel" };

export const DEFINICOES = {
  demanda: {
    modelo: "demanda",
    campos: [
      { nome: "titulo", placeholder: "Ex.: Carrossel sobre seguro residencial" },
      { nome: "canal" },
      { nome: "etapa" },
      { nome: "prioridade" },
      { nome: "prazo" },
      { nome: "responsavel" },
      { nome: "projeto" },
      { nome: "imagem" },
      { nome: "observacoes", linhas: 6, placeholder: "O briefing da peca: o que precisa sair, para quem, com que tom." },
    ],
    vazio: { ...SEM_RESPONSAVEL, projeto: "nenhum projeto" },
  },

  itemagenda: {
    modelo: "itemagenda",
    campos: [
      { nome: "titulo", placeholder: "Ex.: Gravacao do episodio 12" },
      { nome: "data" },
      { nome: "hora" },
      { nome: "tipo" },
      { nome: "canal" },
      { nome: "responsavel" },
      { nome: "observacoes", linhas: 4 },
    ],
    vazio: SEM_RESPONSAVEL,
  },

  projeto: {
    modelo: "projeto",
    campos: [
      { nome: "nome" },
      { nome: "status" },
      { nome: "responsavel" },
      { nome: "prazo" },
      { nome: "progresso", passo: 5 },
      { nome: "pasta", placeholder: "https://drive.google.com/..." },
      { nome: "descricao", linhas: 5 },
    ],
    vazio: SEM_RESPONSAVEL,
  },

  metrica: {
    modelo: "metrica",
    campos: [
      { nome: "canal" },
      { nome: "periodo" },
      { nome: "investimento" },
      { nome: "alcance" },
      { nome: "leads" },
      { nome: "conversas" },
      { nome: "observacoes", linhas: 4 },
    ],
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
    ],
  },

  novelinha: {
    modelo: "novelinha",
    campos: [
      { nome: "titulo" },
      { nome: "episodio" },
      { nome: "status" },
      { nome: "canal" },
      { nome: "responsavel" },
      { nome: "publicacao" },
      { nome: "sinopse", linhas: 6 },
    ],
    vazio: SEM_RESPONSAVEL,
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
      { nome: "projeto" },
      { nome: "url", placeholder: "https://drive.google.com/..." },
      { nome: "observacoes", linhas: 4 },
    ],
    vazio: { projeto: "nenhum projeto" },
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
      { nome: "usuario", somenteQuem: podeAdministrar },
      {
        nome: "ativo",
        ajuda: "Desmarque quando a pessoa sair: ela some das listas de escolha, mas continua nas demandas antigas.",
      },
    ],
    vazio: { usuario: "sem conta de acesso" },
  },

  comentario: {
    campos: [
      {
        nome: "texto",
        tipo: "longo",
        rotulo: "",
        branco: false,
        linhas: 3,
        placeholder: "Escreva um recado para quem esta nesta demanda...",
      },
    ],
  },
};

// ------------------------------------------------------- pessoa e conta juntas
//
// Nao e ModelForm: mexe em duas tabelas (Responsavel e a conta) que precisam
// nascer ou mudar juntas. A senha so aparece na criacao — trocar depois e outra
// tela, de proposito.

const opcoesDeNivel = [
  ["", "sem acesso ao painel"],
  ...NIVEIS.map(([grupo, rotulo, explicacao]) => [grupo, `${rotulo} — ${explicacao}`]),
];

/** Definicao do formulario de pessoa+conta. `pessoa` = quem esta sendo editado (ou null). */
export function definicaoDePessoa(pessoa) {
  const criando = !pessoa;
  return {
    campos: [
      { nome: "nome", tipo: "texto", rotulo: "nome", max: 80, placeholder: "Ex.: Thais" },
      { nome: "area", tipo: "texto", rotulo: "area", max: 60, branco: true, placeholder: "Ex.: Design, Audiovisual",
        ajuda: "O setor da pessoa. Serve para leitura, nao muda permissao." },
      { nome: "usuario", tipo: "texto", rotulo: "usuario de acesso", max: 150, branco: true, placeholder: "Ex.: thais",
        ajuda: "Deixe em branco para quem nao entra no painel — um freelancer, por exemplo." },
      { nome: "email", tipo: "texto", email: true, rotulo: "e-mail", max: 254, branco: true },
      ...(criando
        ? [{ nome: "senha", tipo: "senha", rotulo: "senha inicial", branco: true,
             ajuda: "So na criacao. A pessoa deve trocar no primeiro acesso." }]
        : []),
      { nome: "nivel", tipo: "escolha", rotulo: "nivel de acesso", opcoes: opcoesDeNivel, branco: true },
      { nome: "ativo", tipo: "booleano", rotulo: "ativo", padrao: true,
        ajuda: "Desmarque quando a pessoa sair: ela some das listas, mas continua nas demandas antigas." },
    ],

    async validar(form) {
      const v = form.valores;
      const banco = form.banco;

      if (!form.erros.nome && (await repositorio.jaExiste(banco, "responsavel", ["nome"], { nome: v.nome }, pessoa?.id ?? null))) {
        form.erros.nome = ["Já existe uma pessoa na equipe com este nome."];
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

      if (criando && v.usuario && !v.senha && !form.erros.senha) {
        // Conta nova sem senha nao consegue entrar e ninguem percebe ate ela tentar.
        form.erros.senha = ["Defina uma senha inicial para a pessoa conseguir entrar."];
      }
      if (criando && v.senha) {
        const motivos = validarSenha(v.senha, { usuario: v.usuario, email: v.email, nome: v.nome });
        if (motivos.length) form.erros.senha = motivos;
      }
    },
  };
}

export const DEFINICAO_TROCAR_SENHA = {
  campos: [
    { nome: "senha", tipo: "senha", rotulo: "senha nova",
      ajuda: "Combine com a pessoa e peca para ela trocar depois de entrar." },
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
