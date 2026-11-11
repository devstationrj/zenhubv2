// Registro dos cadastros simples do painel.
//
// Cinco modelos precisam da mesma coisa: uma tela de criar, uma de editar e uma
// de confirmar exclusao. Escrever quinze rotas quase iguais seria quinze
// lugares para o mesmo erro aparecer. Entao as rotas sao tres, genericas, e o
// que muda de um cadastro para o outro mora aqui.
//
// Para somar um cadastro novo: descreva o modelo em dominio/modelos.js, o
// formulario em web/definicoes.js e acrescente uma entrada abaixo. Nao ha rota
// nem template a criar.
//
// Demanda e ItemAgenda ficam de fora de proposito: tem tela de detalhe e
// comportamento proprio (mover de etapa, anexar arte), entao tem rotas proprias.

import { STATUS_INFLUENCIADOR, STATUS_PROJETO, TIPOS_ARQUIVO, rotuloDe } from "../dominio/modelos.js";

// chave da URL -> o que as rotas genericas precisam saber
//   definicao  o formulario (web/definicoes.js)
//   modelo     o modelo (dominio/modelos.js)
//   singular   aparece no titulo da tela ("Novo projeto", "Editar projeto")
//   artigo     "o" ou "a" — portugues tem genero, e "Nova metrica" != "Novo metrica"
//   volta      nome da rota da lista de onde veio, para o Cancelar
//   aba        qual item do menu lateral fica aceso
//   texto      como o registro se chama na tela
//   descreve   resumo de uma linha na tela de exclusao
//   imagemPropria   { campo, pasta }: o cadastro tem UMA imagem, guardada na propria
//                   linha (a foto da pessoa). Troca-se e remove-se pelo formulario.
export const CADASTROS = {
  responsavel: {
    definicao: "responsavel",
    modelo: "responsavel",
    singular: "pessoa da equipe",
    artigo: "a",
    volta: "equipe",
    aba: "equipe",
    // Pessoa da equipe e assunto de quem administra (11/11/2026): pelo cadastro generico o
    // Marketing desativava, renomeava e excluia colegas (e a pessoa do superusuario).
    somenteAdministracao: true,
    imagemPropria: { campo: "foto", pasta: "equipe" },
    texto: (o) => o.nome,
    descreve: (o) => o.area || "sem área",
  },
  projeto: {
    definicao: "projeto",
    modelo: "projeto",
    singular: "projeto",
    artigo: "o",
    volta: "projetos",
    aba: "projetos",
    imagemPropria: { campo: "capa", pasta: "projetos" },
    texto: (o) => o.nome,
    descreve: (o) => `${rotuloDe(STATUS_PROJETO, o.status)}. Excluir remove também todos os trabalhos e etapas da esteira deste projeto. Os arquivos vinculados são mantidos sem projeto.`,
  },
  // Arquivos tem aba propria (22/10/2026), separada dos projetos.
  arquivo: {
    definicao: "arquivo",
    modelo: "arquivo",
    singular: "arquivo",
    artigo: "o",
    volta: "arquivos",
    aba: "arquivos",
    imagemPropria: { campo: "capa", pasta: "arquivos" },
    // O arquivo de verdade (05/11/2026), guardado em media/arquivos/docs/.
    documentoProprio: { campo: "arquivo", pasta: "arquivos/docs" },
    texto: (o) => o.nome,
    descreve: (o) => `${rotuloDe(TIPOS_ARQUIVO, o.tipo)}${o.arquivo ? ` · o arquivo anexado (${o.arquivo_nome}) também é apagado` : ""}`,
  },
  // A metrica nao e cadastro: os numeros vem integrados das plataformas
  // (integracoes/servico.js). Lancar ou corrigir a mao saiu do painel em 29/09/2026.
  influenciador: {
    definicao: "influenciador",
    modelo: "influenciador",
    singular: "influenciador",
    artigo: "o",
    volta: "influenciadores",
    aba: "influenciadores",
    imagemPropria: { campo: "capa", pasta: "influenciadores" },
    texto: (o) => o.nome,
    descreve: (o) => rotuloDe(STATUS_INFLUENCIADOR, o.status),
  },
  // A paleta de cores (dominio/paleta.js): apagar uma cor devolve o que a usava ao padrao.
  cor: {
    definicao: "cor",
    modelo: "cor",
    singular: "cor",
    artigo: "a",
    volta: "administracao",
    aba: "administracao",
    texto: (o) => `${o.nome} (${o.hex})`,
    descreve: () => "Equipes, projetos, quadros, listas e anotações que usam esta cor voltam para a cor padrão.",
  },
  perfil: {
    definicao: "perfil",
    modelo: "perfil",
    singular: "perfil corporativo",
    artigo: "o",
    volta: "perfis",
    aba: "perfis",
    texto: (o) => o.nome,
    descreve: (o) => o.cargo || "sem cargo",
  },
};

/** A ficha do cadastro pela chave da URL, ou null (chave errada = 404). */
export const cadastroDe = (tipo) => (Object.hasOwn(CADASTROS, tipo) ? CADASTROS[tipo] : null);
