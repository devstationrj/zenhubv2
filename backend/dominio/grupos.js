// Os grupos do chat (22/10/2026): a comunicacao de todas as equipes do Zen Plus.
//
// Um grupo (core_conversa.tipo = "grupo") tem nome, quem criou, quando nasceu e, se
// for temporario, a data em que encerra sozinho (encerra_em). Os MEMBROS sao pessoas
// da equipe (core_responsavel), em core_conversapessoa (entrou_em / saiu_em). Um grupo
// "entre equipes" convida seus integrantes atuais, cada um com sua propria linha.
// Mudar uma equipe depois nao concede nem retira acesso ao historico privado.
// Quem criou gerencia as entradas e saidas explicitamente (entrou_em / saiu_em).
//
// Regras (padrao; quem administra ajusta depois):
//   - qualquer conta logada conversa, inclusive quem so le o resto do painel;
//   - qualquer um cria grupo; quem criou gerencia membros,
//     renomeiam e encerram; grupo entre equipes so por quem esta numa delas;
//   - grupo encerrado some da lista, mas o historico fica e abre em "Arquivados".

import { podeAdministrar } from "./permissoes.js";
import { agoraParaBanco, dataValida } from "./tempo.js";

export const NOME_MAXIMO = 80;

/** Encerrado de vez, ou passou da data em que encerrava sozinho. */
export function estaEncerrado(conversa, hoje) {
  if (!conversa) return false;
  if (conversa.encerrada_em) return true;
  return Boolean(conversa.encerra_em && String(conversa.encerra_em).slice(0, 10) < hoje);
}

/** Quem criou gerencia o grupo; administracao nao concede acesso pessoal. */
export function podeGerir(usuario, conversa) {
  if (!usuario || !conversa || conversa.tipo !== "grupo") return false;
  return conversa.criado_por_id === usuario.id;
}

/** As equipes ligadas ao grupo. */
export async function equipesDoGrupo(banco, conversaId) {
  return banco.consultar(
    "SELECT e.id, e.nome, e.cor FROM core_conversaequipe ce JOIN core_equipe e ON e.id = ce.equipe_id WHERE ce.conversa_id = ? ORDER BY e.nome",
    [conversaId],
  );
}

/**
 * Os participantes convidados que nao sairam. Equipes sao informacao de perfil;
 * mudar seus membros nao altera a participacao neste grupo privado.
 */
export async function membrosDoGrupo(banco, conversaId) {
  const proprias = await banco.consultar("SELECT pessoa_id, usuario_id, saiu_em FROM core_conversapessoa WHERE conversa_id = ?", [conversaId]);
  // Conserva a precedencia das saidas antigas, inclusive se houver linhas duplicadas.
  const sairam = new Set(proprias.filter((p) => p.saiu_em).map((p) => p.pessoa_id));
  const ids = [...new Set(proprias.filter((p) => !sairam.has(p.pessoa_id)).map((p) => p.pessoa_id))];
  if (!ids.length) return [];
  const marcas = ids.map(() => "?").join(",");
  const pessoas = (await banco.consultar(
    `SELECT r.id, r.nome, r.foto, r.ativo, r.usuario_id FROM core_responsavel r WHERE r.id IN (${marcas}) ORDER BY r.nome`,
    ids,
  )).filter((pessoa) => pessoa.usuario_id && proprias.some((convite) => convite.pessoa_id === pessoa.id && convite.usuario_id === pessoa.usuario_id));
  const equipes = await banco.consultar(
    `SELECT m.pessoa_id, e.nome, e.cor FROM core_equipemembro m JOIN core_equipe e ON e.id = m.equipe_id WHERE m.pessoa_id IN (${marcas}) ORDER BY e.nome`,
    ids,
  );
  return pessoas.map((p) => ({
    ...p,
    ativo: Boolean(p.ativo),
    equipes: equipes.filter((e) => e.pessoa_id === p.id).map((e) => ({ nome: e.nome, cor: e.cor })),
    via: "convite",
  }));
}

/** Esta pessoa e membro do grupo agora? */
export async function ehMembro(banco, conversaId, pessoaId, usuarioId) {
  if (!pessoaId || !usuarioId) return false;
  return (await membrosDoGrupo(banco, conversaId)).some((m) => m.id === pessoaId && m.usuario_id === usuarioId && m.ativo);
}

/** As contas (ativas) dos membros do grupo. */
export async function contasDoGrupo(banco, conversaId) {
  return (await membrosDoGrupo(banco, conversaId)).filter((m) => m.usuario_id && m.ativo).map((m) => m.usuario_id);
}

/**
 * Os ids dos grupos desta conta: os de que a pessoa dela e membro.
 * `arquivados` = so os encerrados; senao, so os ativos.
 */
export async function idsDosGruposDaConta(banco, usuario, hoje, { arquivados = false } = {}) {
  const todos = await banco.consultar("SELECT id, encerrada_em, encerra_em FROM core_conversa WHERE tipo = 'grupo'");
  const pessoa = usuario?.responsavel?.id ?? null;
  const ids = [];
  for (const c of todos) {
    if (estaEncerrado(c, hoje) !== arquivados) continue;
    if (pessoa && (await ehMembro(banco, c.id, pessoa, usuario.id))) ids.push(c.id);
  }
  return ids;
}

// --------------------------------------------------------------- gravacao

/**
 * Cria um grupo. `dados` = { nome, equipes: [ids], pessoas: [ids de pessoa], encerra_em }.
 * Quem cria entra como membro. Os integrantes atuais das equipes escolhidas recebem
 * convites individuais; mudancas posteriores das equipes nao mudam os convites.
 * Grupo entre equipes so por quem esta numa delas (quem administra pode sempre).
 * Devolve { id } ou { erro }.
 */
export async function criarGrupo(banco, usuario, dados) {
  const nome = String(dados.nome ?? "").trim();
  if (!nome) return { erro: "Dê um nome ao grupo." };
  if ([...nome].length > NOME_MAXIMO) return { erro: `O nome pode ter no máximo ${NOME_MAXIMO} caracteres.` };
  const equipes = [...new Set((dados.equipes ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const pessoas = [...new Set((dados.pessoas ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const encerra = String(dados.encerra_em ?? "").trim() || null;
  if (encerra && !dataValida(encerra)) return { erro: "Informe uma data válida para encerrar." };
  if (encerra && dados.hoje && encerra < dados.hoje) return { erro: "A data de encerrar já passou." };

  const minhaPessoa = usuario?.responsavel?.id ?? null;
  if (!minhaPessoa || !(await banco.um("SELECT id FROM core_responsavel WHERE id = ? AND usuario_id = ? AND ativo = 1", [minhaPessoa, usuario.id]))) return { erro: "Complete seu perfil antes de criar um grupo." };
  if (equipes.length) {
    const existentes = (await banco.consultar(`SELECT id FROM core_equipe WHERE id IN (${equipes.map(() => "?").join(",")})`, equipes)).map((e) => e.id);
    if (existentes.length !== equipes.length) return { erro: "Alguma dessas equipes não existe." };
    if (!podeAdministrar(usuario)) {
      const minhas = minhaPessoa ? (await banco.consultar("SELECT equipe_id FROM core_equipemembro WHERE pessoa_id = ?", [minhaPessoa])).map((l) => l.equipe_id) : [];
      if (!equipes.some((id) => minhas.includes(id))) return { erro: "Grupo entre equipes só por quem está numa delas." };
    }
  }
  if (pessoas.length) {
    const ativas = (await banco.consultar(`SELECT r.id FROM core_responsavel r JOIN auth_user u ON u.id = r.usuario_id WHERE r.ativo = 1 AND u.is_active = 1 AND r.id IN (${pessoas.map(() => "?").join(",")})`, pessoas)).map((p) => p.id);
    if (ativas.length !== pessoas.length) return { erro: "Alguma dessas pessoas não existe, está inativa ou não tem uma conta ativa." };
  }
  if (!equipes.length && !pessoas.length && !minhaPessoa) return { erro: "Escolha ao menos uma equipe ou uma pessoa." };

  const agora = agoraParaBanco();
  const id = await banco.transacao(async (tx) => {
    const conversaId = await tx.inserir("core_conversa", {
      tipo: "grupo", nome, equipe_id: null, atualizado_em: agora, criado_por_id: usuario.id, criada_em: agora, encerrada_em: null, encerra_em: encerra,
    });
    for (const equipeId of equipes) await tx.inserir("core_conversaequipe", { conversa_id: conversaId, equipe_id: equipeId }, { retorno: null });
    const entram = new Set(pessoas);
    if (equipes.length) {
      const atuais = await tx.consultar(`SELECT DISTINCT m.pessoa_id FROM core_equipemembro m JOIN core_responsavel r ON r.id = m.pessoa_id JOIN auth_user u ON u.id = r.usuario_id WHERE m.equipe_id IN (${equipes.map(() => "?").join(",")}) AND r.ativo = 1 AND u.is_active = 1`, equipes);
      for (const membro of atuais) entram.add(membro.pessoa_id);
    }
    if (minhaPessoa) entram.add(minhaPessoa);
    for (const pessoaId of entram) {
      const pessoa = await tx.um("SELECT r.usuario_id FROM core_responsavel r JOIN auth_user u ON u.id = r.usuario_id WHERE r.id = ? AND r.ativo = 1 AND u.is_active = 1", [pessoaId]);
      if (pessoa) await tx.inserir("core_conversapessoa", { conversa_id: conversaId, pessoa_id: pessoaId, usuario_id: pessoa.usuario_id, entrou_em: agora, saiu_em: null }, { retorno: null });
    }
    return conversaId;
  });
  return { id };
}

/** Poe pessoas no grupo (quem tinha saido volta). Devolve quantas entraram. */
export async function adicionarPessoas(banco, conversaId, pessoaIds) {
  const agora = agoraParaBanco();
  let n = 0;
  for (const pessoaId of [...new Set(pessoaIds.map(Number).filter((x) => Number.isInteger(x) && x > 0))]) {
    const pessoa = await banco.um("SELECT r.id, r.usuario_id FROM core_responsavel r JOIN auth_user u ON u.id = r.usuario_id WHERE r.id = ? AND r.ativo = 1 AND u.is_active = 1", [pessoaId]);
    if (!pessoa) continue;
    const linhas = await banco.consultar("SELECT id, saiu_em, usuario_id FROM core_conversapessoa WHERE conversa_id = ? AND pessoa_id = ?", [conversaId, pessoaId]);
    if (linhas.length && linhas.every((linha) => !linha.saiu_em && linha.usuario_id === pessoa.usuario_id)) continue;
    if (linhas.length) await banco.executar("UPDATE core_conversapessoa SET saiu_em = NULL, entrou_em = ?, usuario_id = ? WHERE conversa_id = ? AND pessoa_id = ?", [agora, pessoa.usuario_id, conversaId, pessoaId]);
    else await banco.inserir("core_conversapessoa", { conversa_id: conversaId, pessoa_id: pessoaId, usuario_id: pessoa.usuario_id, entrou_em: agora, saiu_em: null }, { retorno: null });
    n++;
  }
  return n;
}

/** Tira a pessoa do grupo (vale tambem para quem esta la pela equipe). */
export async function removerPessoa(banco, conversaId, pessoaId) {
  const agora = agoraParaBanco();
  const linha = await banco.um("SELECT id FROM core_conversapessoa WHERE conversa_id = ? AND pessoa_id = ?", [conversaId, pessoaId]);
  if (linha) await banco.executar("UPDATE core_conversapessoa SET saiu_em = ? WHERE conversa_id = ? AND pessoa_id = ?", [agora, conversaId, pessoaId]);
  else await banco.inserir("core_conversapessoa", { conversa_id: conversaId, pessoa_id: pessoaId, entrou_em: agora, saiu_em: agora }, { retorno: null });
}

export async function renomear(banco, conversaId, nome) {
  const limpo = String(nome ?? "").trim();
  if (!limpo || [...limpo].length > NOME_MAXIMO) return false;
  await banco.executar("UPDATE core_conversa SET nome = ?, atualizado_em = ? WHERE id = ? AND tipo = 'grupo'", [limpo, agoraParaBanco(), conversaId]);
  return true;
}

export async function encerrar(banco, conversaId) {
  await banco.executar("UPDATE core_conversa SET encerrada_em = ? WHERE id = ? AND tipo = 'grupo' AND encerrada_em IS NULL", [agoraParaBanco(), conversaId]);
}

/** O grupo com as equipes e a contagem de membros (para o topo e a lista). */
export async function detalheDoGrupo(banco, conversaId, hoje) {
  const c = await banco.um("SELECT * FROM core_conversa WHERE id = ? AND tipo = 'grupo'", [conversaId]);
  if (!c) return null;
  const membros = await membrosDoGrupo(banco, conversaId);
  return { ...c, equipes: await equipesDoGrupo(banco, conversaId), membros, encerrado: estaEncerrado(c, hoje) };
}
