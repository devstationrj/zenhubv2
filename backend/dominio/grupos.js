// Os grupos do chat (22/10/2026): a comunicacao da empresa inteira, nao so do Marketing.
//
// Um grupo (core_conversa.tipo = "grupo") tem nome, quem criou, quando nasceu e, se
// for temporario, a data em que encerra sozinho (encerra_em). Os MEMBROS sao pessoas
// da equipe (core_responsavel), em core_conversapessoa (entrou_em / saiu_em). Um grupo
// "entre equipes" liga equipes inteiras (core_conversaequipe): quem esta numa dessas
// equipes e membro sem precisar de linha propria — entra e sai do grupo junto com a
// equipe. Membros avulsos continuam podendo ser adicionados; quem sai (ou e tirado)
// ganha uma linha com saiu_em, que vale mesmo para quem esta la pela equipe.
//
// Regras (padrao; quem administra ajusta depois):
//   - qualquer conta logada conversa, inclusive quem so le o resto do painel;
//   - qualquer um cria grupo; quem criou e quem administra gerenciam membros,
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

/** Quem criou e quem administra gerenciam o grupo. */
export function podeGerir(usuario, conversa) {
  if (!usuario || !conversa || conversa.tipo !== "grupo") return false;
  return podeAdministrar(usuario) || conversa.criado_por_id === usuario.id;
}

/** As equipes ligadas ao grupo. */
export async function equipesDoGrupo(banco, conversaId) {
  return banco.consultar(
    "SELECT e.id, e.nome, e.cor FROM core_conversaequipe ce JOIN core_equipe e ON e.id = ce.equipe_id WHERE ce.conversa_id = ? ORDER BY e.nome",
    [conversaId],
  );
}

/**
 * Os membros de agora: quem esta nas equipes do grupo (e nao saiu por conta propria)
 * mais os avulsos que entraram e nao sairam. Cada um com as equipes de que faz parte.
 */
export async function membrosDoGrupo(banco, conversaId) {
  const pelasEquipes = await banco.consultar(
    `SELECT DISTINCT r.id FROM core_conversaequipe ce
       JOIN core_equipemembro m ON m.equipe_id = ce.equipe_id
       JOIN core_responsavel r ON r.id = m.pessoa_id
      WHERE ce.conversa_id = ? AND r.ativo = 1`,
    [conversaId],
  );
  const proprias = await banco.consultar("SELECT pessoa_id, saiu_em FROM core_conversapessoa WHERE conversa_id = ?", [conversaId]);
  const sairam = new Set(proprias.filter((p) => p.saiu_em).map((p) => p.pessoa_id));
  const avulsos = proprias.filter((p) => !p.saiu_em).map((p) => p.pessoa_id);
  const ids = [...new Set([...pelasEquipes.map((p) => p.id).filter((id) => !sairam.has(id)), ...avulsos])];
  if (!ids.length) return [];
  const marcas = ids.map(() => "?").join(",");
  const pessoas = await banco.consultar(
    `SELECT r.id, r.nome, r.foto, r.ativo, r.usuario_id FROM core_responsavel r WHERE r.id IN (${marcas}) ORDER BY r.nome`,
    ids,
  );
  const equipes = await banco.consultar(
    `SELECT m.pessoa_id, e.nome, e.cor FROM core_equipemembro m JOIN core_equipe e ON e.id = m.equipe_id WHERE m.pessoa_id IN (${marcas}) ORDER BY e.nome`,
    ids,
  );
  const avulso = new Set(avulsos);
  return pessoas.map((p) => ({
    ...p,
    ativo: Boolean(p.ativo),
    equipes: equipes.filter((e) => e.pessoa_id === p.id).map((e) => ({ nome: e.nome, cor: e.cor })),
    via: avulso.has(p.id) ? "avulso" : "equipe",
  }));
}

/** Esta pessoa e membro do grupo agora? */
export async function ehMembro(banco, conversaId, pessoaId) {
  if (!pessoaId) return false;
  return (await membrosDoGrupo(banco, conversaId)).some((m) => m.id === pessoaId);
}

/** As contas (ativas) dos membros do grupo. */
export async function contasDoGrupo(banco, conversaId) {
  return (await membrosDoGrupo(banco, conversaId)).filter((m) => m.usuario_id && m.ativo).map((m) => m.usuario_id);
}

/**
 * Os ids dos grupos desta conta: os de que a pessoa dela e membro (quem administra ve
 * todos). `arquivados` = so os encerrados; senao, so os ativos.
 */
export async function idsDosGruposDaConta(banco, usuario, hoje, { arquivados = false } = {}) {
  const todos = await banco.consultar("SELECT id, encerrada_em, encerra_em FROM core_conversa WHERE tipo = 'grupo'");
  const pessoa = usuario?.responsavel?.id ?? null;
  const ids = [];
  for (const c of todos) {
    if (estaEncerrado(c, hoje) !== arquivados) continue;
    if (podeAdministrar(usuario) || (pessoa && (await ehMembro(banco, c.id, pessoa)))) ids.push(c.id);
  }
  return ids;
}

// --------------------------------------------------------------- gravacao

/**
 * Cria um grupo. `dados` = { nome, equipes: [ids], pessoas: [ids de pessoa], encerra_em }.
 * Quem cria entra como membro avulso (se nao estiver ja por uma equipe). Grupo entre
 * equipes so por quem esta numa delas (quem administra pode sempre).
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
  if (equipes.length) {
    const existentes = (await banco.consultar(`SELECT id FROM core_equipe WHERE id IN (${equipes.map(() => "?").join(",")})`, equipes)).map((e) => e.id);
    if (existentes.length !== equipes.length) return { erro: "Alguma dessas equipes não existe." };
    if (!podeAdministrar(usuario)) {
      const minhas = minhaPessoa ? (await banco.consultar("SELECT equipe_id FROM core_equipemembro WHERE pessoa_id = ?", [minhaPessoa])).map((l) => l.equipe_id) : [];
      if (!equipes.some((id) => minhas.includes(id))) return { erro: "Grupo entre equipes só por quem está numa delas." };
    }
  }
  if (pessoas.length) {
    const ativas = (await banco.consultar(`SELECT id FROM core_responsavel WHERE ativo = 1 AND id IN (${pessoas.map(() => "?").join(",")})`, pessoas)).map((p) => p.id);
    if (ativas.length !== pessoas.length) return { erro: "Alguma dessas pessoas não existe ou está inativa." };
  }
  if (!equipes.length && !pessoas.length && !minhaPessoa) return { erro: "Escolha ao menos uma equipe ou uma pessoa." };

  const agora = agoraParaBanco();
  const id = await banco.transacao(async (tx) => {
    const conversaId = await tx.inserir("core_conversa", {
      tipo: "grupo", nome, equipe_id: null, atualizado_em: agora, criado_por_id: usuario.id, criada_em: agora, encerrada_em: null, encerra_em: encerra,
    });
    for (const equipeId of equipes) await tx.inserir("core_conversaequipe", { conversa_id: conversaId, equipe_id: equipeId }, { retorno: null });
    const entram = new Set(pessoas);
    if (minhaPessoa) entram.add(minhaPessoa);
    for (const pessoaId of entram) await tx.inserir("core_conversapessoa", { conversa_id: conversaId, pessoa_id: pessoaId, entrou_em: agora, saiu_em: null }, { retorno: null });
    return conversaId;
  });
  return { id };
}

/** Poe pessoas no grupo (quem tinha saido volta). Devolve quantas entraram. */
export async function adicionarPessoas(banco, conversaId, pessoaIds) {
  const agora = agoraParaBanco();
  let n = 0;
  for (const pessoaId of [...new Set(pessoaIds.map(Number).filter((x) => Number.isInteger(x) && x > 0))]) {
    const pessoa = await banco.um("SELECT id FROM core_responsavel WHERE id = ? AND ativo = 1", [pessoaId]);
    if (!pessoa) continue;
    const linha = await banco.um("SELECT id, saiu_em FROM core_conversapessoa WHERE conversa_id = ? AND pessoa_id = ?", [conversaId, pessoaId]);
    if (linha && !linha.saiu_em) continue;
    if (linha) await banco.executar("UPDATE core_conversapessoa SET saiu_em = NULL, entrou_em = ? WHERE id = ?", [agora, linha.id]);
    else await banco.inserir("core_conversapessoa", { conversa_id: conversaId, pessoa_id: pessoaId, entrou_em: agora, saiu_em: null }, { retorno: null });
    n++;
  }
  return n;
}

/** Tira a pessoa do grupo (vale tambem para quem esta la pela equipe). */
export async function removerPessoa(banco, conversaId, pessoaId) {
  const agora = agoraParaBanco();
  const linha = await banco.um("SELECT id FROM core_conversapessoa WHERE conversa_id = ? AND pessoa_id = ?", [conversaId, pessoaId]);
  if (linha) await banco.executar("UPDATE core_conversapessoa SET saiu_em = ? WHERE id = ?", [agora, linha.id]);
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
