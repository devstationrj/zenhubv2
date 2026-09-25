// Registro dos cadastros simples do painel.
//
// Sete modelos precisam da mesma coisa: uma tela de criar, uma de editar e uma
// de confirmar exclusao. Escrever vinte e uma rotas quase iguais seria vinte e
// um lugares para o mesmo erro aparecer. Entao as rotas sao tres, genericas, e o
// que muda de um cadastro para o outro mora aqui.
//
// Para somar um cadastro novo: descreva o modelo em dominio/modelos.js, o
// formulario em web/definicoes.js e acrescente uma entrada abaixo. Nao ha rota
// nem template a criar.
//
// Demanda e ItemAgenda ficam de fora de proposito: tem tela de detalhe e
// comportamento proprio (mover de etapa, anexar arte), entao tem rotas proprias.

import {
  CANAIS, STATUS_INFLUENCIADOR, STATUS_NOVELINHA, STATUS_PROJETO, TIPOS_ARQUIVO, rotuloDe,
} from "../dominio/modelos.js";
import { formatarData } from "./templates.js";

// chave da URL -> o que as rotas genericas precisam saber
//   definicao  o formulario (web/definicoes.js)
//   modelo     o modelo (dominio/modelos.js)
//   singular   aparece no titulo da tela ("Novo projeto", "Editar projeto")
//   artigo     "o" ou "a" — portugues tem genero, e "Nova metrica" != "Novo metrica"
//   volta      nome da rota da lista de onde veio, para o Cancelar
//   aba        qual item do menu lateral fica aceso
//   texto      como o registro se chama na tela
//   descreve   resumo de uma linha na tela de exclusao
export const CADASTROS = {
  responsavel: {
    definicao: "responsavel",
    modelo: "responsavel",
    singular: "pessoa da equipe",
    artigo: "a",
    volta: "equipe",
    aba: "equipe",
    texto: (o) => o.nome,
    descreve: (o) => o.area || "sem area",
  },
  projeto: {
    definicao: "projeto",
    modelo: "projeto",
    singular: "projeto",
    artigo: "o",
    volta: "projetos",
    aba: "projetos",
    texto: (o) => o.nome,
    descreve: (o) => rotuloDe(STATUS_PROJETO, o.status),
  },
  arquivo: {
    definicao: "arquivo",
    modelo: "arquivo",
    singular: "arquivo",
    artigo: "o",
    volta: "projetos",
    aba: "projetos",
    texto: (o) => o.nome,
    descreve: (o) => rotuloDe(TIPOS_ARQUIVO, o.tipo),
  },
  metrica: {
    definicao: "metrica",
    modelo: "metrica",
    singular: "lancamento",
    artigo: "o",
    volta: "canais",
    aba: "canais",
    texto: (o, fuso) => `${rotuloDe(CANAIS, o.canal)} — ${formatarData(o.periodo, "m/Y", fuso)}`,
    descreve: (o, fuso) => `${rotuloDe(CANAIS, o.canal)} · ${formatarData(o.periodo, "m/Y", fuso)}`,
    // Lancado ou corrigido por uma pessoa, o numero passa a ser dela: a coleta
    // automatica nao o sobrescreve (o formulario nao tem o campo `origem` de proposito).
    extras: { origem: "manual" },
  },
  influenciador: {
    definicao: "influenciador",
    modelo: "influenciador",
    singular: "influenciador",
    artigo: "o",
    volta: "influenciadores",
    aba: "influenciadores",
    texto: (o) => o.nome,
    descreve: (o) => rotuloDe(STATUS_INFLUENCIADOR, o.status),
  },
  novelinha: {
    definicao: "novelinha",
    modelo: "novelinha",
    singular: "novelinha",
    artigo: "a",
    volta: "novelinhas",
    aba: "novelinhas",
    texto: (o) => `Ep. ${o.episodio || "?"} — ${o.titulo}`,
    descreve: (o) => rotuloDe(STATUS_NOVELINHA, o.status),
  },
  perfil: {
    definicao: "perfil",
    modelo: "perfil",
    singular: "perfil de diretor",
    artigo: "o",
    volta: "perfis",
    aba: "perfis",
    texto: (o) => o.nome,
    descreve: (o) => o.cargo || "sem cargo",
  },
};

/** A ficha do cadastro pela chave da URL, ou null (chave errada = 404). */
export const cadastroDe = (tipo) => (Object.hasOwn(CADASTROS, tipo) ? CADASTROS[tipo] : null);
