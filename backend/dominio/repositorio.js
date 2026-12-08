// Gravar, ler e apagar qualquer modelo descrito em modelos.js.
//
// Duas decisoes que valem para todos:
//
//  1. A trava de edicao e UMA instrucao so: UPDATE ... WHERE id = ? AND
//     atualizado_em = <versao que a pessoa viu>. Se outra pessoa gravou no meio,
//     nenhuma linha muda e o chamador sabe que houve conflito. Conferir e depois
//     gravar (dois passos) deixaria duas gravacoes simultaneas passarem.
//
//  2. Apagar e explicito. O banco criado pelo Django nao tem ON DELETE, entao
//     quem apaga uma pessoa limpa as referencias a ela (SET NULL) e quem apaga
//     uma demanda leva o historico junto (CASCADE) — tudo numa transacao.

import { montarAtribuicoes } from "../banco/sql.js";
import { MODELOS } from "./modelos.js";
import { agoraParaBanco } from "./tempo.js";
import { iniciarEsteiraDoProjeto } from "./projetos.js";
import { definirEquipesDoItem, equipesDoItem, definirColaboradoresDoItem, colaboradoresDoItem } from "./agenda.js";

const colunaDe = (nome, campo) => campo.coluna ?? nome;

function modeloDe(chave) {
  const modelo = MODELOS[chave];
  if (!modelo) throw new Error(`modelo desconhecido: ${chave}`);
  return modelo;
}

/** O que gravar num campo que ninguem preencheu. */
function valorPadrao(campo) {
  if ("padrao" in campo) return typeof campo.padrao === "boolean" ? Number(campo.padrao) : campo.padrao;
  if (campo.nulo) return null;
  if (campo.tipo === "booleano" || campo.tipo === "inteiro" || campo.tipo === "decimal") return 0;
  return "";
}

function paraBanco(campo, valor) {
  return campo.tipo === "booleano" ? Number(Boolean(valor)) : valor;
}

/** Linha do banco -> objeto da aplicacao (booleano de verdade, nao 0/1). */
function hidratar(chave, linha) {
  if (!linha) return undefined;
  const resultado = { ...linha };
  for (const [nome, campo] of Object.entries(modeloDe(chave).campos)) {
    if (campo.tipo === "booleano" && nome in linha) resultado[nome] = Boolean(linha[nome]);
  }
  return resultado;
}

export async function obter(banco, chave, id) {
  const modelo = modeloDe(chave);
  const registro = hidratar(chave, await banco.um(`SELECT * FROM ${modelo.tabela} WHERE id = ?`, [id]));
  if (registro && chave === "itemagenda") { registro.equipes = (await equipesDoItem(banco, id)).map((e) => e.id); registro.colaboradores=(await colaboradoresDoItem(banco,id)).map(c=>c.id); }
  return registro;
}

export async function existe(banco, chave, id) {
  return Boolean(await banco.um(`SELECT id FROM ${modeloDe(chave).tabela} WHERE id = ?`, [id]));
}

/** Insere. `valores` traz so o que a pessoa preencheu; o resto recebe o padrao. */
export async function inserir(banco, chave, valores) {
  const modelo = modeloDe(chave);
  const agora = agoraParaBanco();
  const dados = {};
  for (const [nome, campo] of Object.entries(modelo.campos)) {
    const coluna = colunaDe(nome, campo);
    if (campo.automatico) dados[coluna] = agora;
    else dados[coluna] = paraBanco(campo, nome in valores ? valores[nome] : valorPadrao(campo));
  }
  if (chave === "projeto") {
    const criar = async (tx) => {
    const id = await tx.inserir(modelo.tabela, dados);
    await iniciarEsteiraDoProjeto(tx, id);
    return id;
    };
    return banco.transacao ? banco.transacao(criar) : criar(banco);
  }
  if (chave === "itemagenda") {
    const criar = async (tx) => {
      const id = await tx.inserir(modelo.tabela, dados);
      await definirEquipesDoItem(tx, id, dados.visibilidade, valores.equipes);
      await definirColaboradoresDoItem(tx,id,dados.visibilidade,valores.colaboradores);
      return id;
    };
    return banco.transacao ? banco.transacao(criar) : criar(banco);
  }
  return banco.inserir(modelo.tabela, dados);
}

/**
 * Atualiza os campos informados.
 *
 * `versao` e o atualizado_em que a pessoa viu ao abrir o formulario. Se passada,
 * so grava se o registro continua nessa versao.
 * Devolve { ok: true, versao } | { ok: false, conflito: true } | { ok: false, inexistente: true }.
 */
export async function atualizar(banco, chave, id, valores, { versao = null } = {}) {
  const modelo = modeloDe(chave);
  const agora = agoraParaBanco();
  const dados = {};
  for (const [nome, campo] of Object.entries(modelo.campos)) {
    if (campo.automatico) continue;
    if (nome in valores) dados[colunaDe(nome, campo)] = paraBanco(campo, valores[nome]);
  }
  dados.atualizado_em = agora;

  const [atribuicoes, parametros] = montarAtribuicoes(dados);
  let sql = `UPDATE ${modelo.tabela} SET ${atribuicoes} WHERE id = ?`;
  parametros.push(id);
  if (versao) {
    sql += " AND atualizado_em = ?";
    parametros.push(versao);
  }

  const gravar = async (tx) => {
    const r = await tx.executar(sql, parametros);
    if (r.alterados === 1 && chave === "itemagenda" && ("visibilidade" in valores || "equipes" in valores || "colaboradores" in valores)) {
      const visibilidade = valores.visibilidade ?? (await tx.um("SELECT visibilidade FROM core_itemagenda WHERE id = ?", [id])).visibilidade;
      const equipes = valores.equipes ?? (await equipesDoItem(tx, id)).map((e) => e.id);
      await definirEquipesDoItem(tx, id, visibilidade, equipes);
      const pessoas=valores.colaboradores??(await colaboradoresDoItem(tx,id)).map(c=>c.id);
      await definirColaboradoresDoItem(tx,id,visibilidade,pessoas);
    }
    return r;
  };
  const { alterados } = chave === "itemagenda" && banco.transacao ? await banco.transacao(gravar) : await gravar(banco);
  if (alterados === 1) return { ok: true, versao: agora };
  return (await existe(banco, chave, id)) ? { ok: false, conflito: true } : { ok: false, inexistente: true };
}

/** Apaga, limpando o que aponta para o registro. Devolve true se apagou. */
export async function excluir(banco, chave, id) {
  const modelo = modeloDe(chave);
  return banco.transacao(async (tx) => {
    for (const [tabela, coluna] of modelo.aoExcluir ?? []) {
      await tx.executar(`UPDATE ${tabela} SET ${coluna} = NULL WHERE ${coluna} = ?`, [id]);
    }
    for (const [tabela, coluna] of modelo.cascata ?? []) {
      await tx.executar(`DELETE FROM ${tabela} WHERE ${coluna} = ?`, [id]);
    }
    const r = await tx.executar(`DELETE FROM ${modelo.tabela} WHERE id = ?`, [id]);
    return r.alterados === 1;
  });
}

/** Ja existe outro registro com estes valores? `campos` e a lista de colunas que juntas devem ser unicas. */
export async function jaExiste(banco, chave, colunas, valores, exceto = null) {
  const modelo = modeloDe(chave);
  const onde = colunas.map((c) => `${c} = ?`).join(" AND ");
  const linha = await banco.um(
    `SELECT id FROM ${modelo.tabela} WHERE ${onde} AND id <> ?`,
    [...colunas.map((c) => valores[c]), exceto ?? 0],
  );
  return Boolean(linha);
}

/** O erro do banco e "ja existe" (duas pessoas gravando o mesmo ao mesmo tempo)? */
export function ehViolacaoDeUnico(erro) {
  return erro?.code === "23505" || /UNIQUE constraint failed/i.test(erro?.message ?? "");
}

// -------------------------------------------------- opcoes para campos de escolha

/**
 * As opcoes de um campo de relacao, como [{ valor, rotulo }].
 * `incluir` mantem na lista o valor que ja esta gravado, mesmo que ele nao
 * entrasse mais (pessoa desativada): sem isso, editar outra coisa na demanda
 * apagaria o responsavel em silencio.
 */
export async function opcoesDeRelacao(banco, para, { incluir = null } = {}) {
  let linhas;
  if (para === "responsavel") {
    linhas = await banco.consultar(
      "SELECT id, nome AS rotulo FROM core_responsavel WHERE ativo = 1 OR id = ? ORDER BY nome",
      [incluir ?? 0],
    );
  } else if (para === "projeto") {
    linhas = await banco.consultar("SELECT id, nome AS rotulo FROM core_projeto ORDER BY nome");
  } else if (para === "equipe") {
    linhas = await banco.consultar("SELECT id, nome AS rotulo FROM core_equipe ORDER BY nome");
  } else if (para === "etapa") {
    linhas = await banco.consultar("SELECT id, nome AS rotulo FROM core_etapa ORDER BY posicao, id");
  } else if (para === "usuario") {
    // Cada conta so pode estar ligada a uma pessoa da equipe.
    linhas = await banco.consultar(
      `SELECT u.id, u.username AS rotulo FROM auth_user u
        WHERE u.id NOT IN (SELECT usuario_id FROM core_responsavel WHERE usuario_id IS NOT NULL AND usuario_id <> ?)
        ORDER BY u.username`,
      [incluir ?? 0],
    );
  } else {
    throw new Error(`relacao desconhecida: ${para}`);
  }
  return linhas.map((l) => ({ valor: l.id, rotulo: l.rotulo }));
}
