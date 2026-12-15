// Equipes: setores e grupos de trabalho, com lider e membros (22/10/2026).
//
// A equipe e a unidade de tudo o que vem depois (compartilhar agenda, chat, quadros
// por equipe): uma pessoa pode estar em varias, cada equipe tem um lider, e o
// organograma da Administracao desenha isso. Membro e PESSOA (core_responsavel),
// nao conta: quem nao entra no painel tambem faz parte de um setor.
//
// Quem e superusuario aparece na raiz do organograma (administracao e desenvolvimento)
// e, desde 22/10/2026, TAMBEM pode estar numa equipe: a conta de quem administra e a
// mesma pessoa que trabalha no Marketing (antes ficava de fora de toda equipe).

import * as repositorio from "./repositorio.js";
import {protegerEquipeOficial} from "./governanca.js";
import { coresPersonalizadas, rotuloDaCor } from "./paleta.js";

/** "Matheus Passos" -> "MP". */
export function iniciaisDe(nome) {
  const partes = String(nome ?? "").trim().split(/\s+/).filter((p) => /^\p{L}/u.test(p));
  if (!partes.length) return "";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

const decorarPessoa = (p) => ({
  id: p.id, nome: p.nome, area: p.area, foto: p.foto, ativo: Boolean(p.ativo), iniciais: iniciaisDe(p.nome),
  usuario_id: p.usuario_id ?? null,
});

/**
 * Quem pode estar numa equipe: as pessoas ativas (inclusive a do superusuario).
 * `incluir` = ids que entram mesmo inativos (quem ja esta na equipe em edicao).
 */
export async function pessoasElegiveis(banco, { incluir = [] } = {}) {
  const linhas = await banco.consultar(
    "SELECT r.id, r.nome, r.area, r.foto, r.ativo, r.usuario_id FROM core_responsavel r ORDER BY r.nome",
  );
  const fixas = new Set(incluir);
  return linhas.filter((p) => p.ativo || fixas.has(p.id)).map(decorarPessoa);
}

/** A raiz do organograma: as pessoas cuja conta e superusuario (administracao e desenvolvimento). */
export async function raizDoOrganograma(banco) {
  const linhas = await banco.consultar(
    `SELECT r.id, r.nome, r.area, r.foto, r.ativo, r.usuario_id, u.username
       FROM auth_user u LEFT JOIN core_responsavel r ON r.usuario_id = u.id
      WHERE u.is_superuser = 1 AND u.is_active = 1 ORDER BY u.id`,
  );
  return linhas.map((l) => (l.id
    ? decorarPessoa(l)
    : { id: null, nome: l.username, area: "", foto: "", ativo: true, iniciais: iniciaisDe(l.username), usuario_id: l.usuario_id }));
}

/** Todas as equipes, cada uma com o lider e os membros (o lider conta como membro). */
export async function listarEquipes(banco) {
  const equipes = await banco.consultar("SELECT * FROM core_equipe ORDER BY posicao, nome");
  if (!equipes.length) return [];
  const criadas = await coresPersonalizadas(banco);
  const membros = await banco.consultar(
    `SELECT m.equipe_id, r.id, r.nome, r.area, r.foto, r.ativo, r.usuario_id
       FROM core_equipemembro m JOIN core_responsavel r ON r.id = m.pessoa_id
      ORDER BY r.nome`,
  );
  const porEquipe = new Map();
  for (const m of membros) {
    if (!porEquipe.has(m.equipe_id)) porEquipe.set(m.equipe_id, []);
    porEquipe.get(m.equipe_id).push(decorarPessoa(m));
  }
  return equipes.map((e) => {
    const todos = porEquipe.get(e.id) ?? [];
    const lider = todos.find((p) => p.id === e.lider_id) ?? null;
    return {
      ...e,
      cor_rotulo: rotuloDaCor(e.cor, criadas),
      pai_id: e.pai_id ?? null,
      sem_lider: Boolean(e.sem_lider),
      edita_mural: Boolean(e.edita_mural),
      lider,
      membros: todos.filter((p) => p.id !== e.lider_id),
      total: todos.length,
    };
  });
}

/**
 * A hierarquia do organograma (04/11/2026): as equipes de cima (sem pai_id, ou cujo
 * pai sumiu) com as filhas dentro de `filhas`, na ordem de `posicao`. Um ciclo (A
 * abaixo de B abaixo de A) nao se forma pela gravacao; se aparecer no banco, as duas
 * sobem para a raiz, para nenhuma equipe sumir da tela.
 */
export function arvoreDeEquipes(lista) {
  const porId = new Map(lista.map((e) => [e.id, { ...e, filhas: [] }]));
  const raiz = [];
  for (const e of porId.values()) {
    const pai = e.pai_id ? porId.get(e.pai_id) : null;
    if (pai && !ehDescendente(porId, pai.id, e.id)) pai.filhas.push(e);
    else raiz.push(e);
  }
  const ordenar = (lista) => { lista.sort((a, b) => a.posicao - b.posicao || a.nome.localeCompare(b.nome, "pt-BR")); lista.forEach((e) => ordenar(e.filhas)); return lista; };
  return ordenar(raiz);
}

/**
 * A arvore em niveis, para o desenho (04/11/2026): cada nivel e uma fileira, na ordem em que
 * as equipes aparecem na arvore (as filhas de uma mesma equipe ficam juntas e em ordem), e
 * cada equipe leva `pai_nome`. As ligacoes sao desenhadas na tela (organograma.js).
 */
export function niveisDaArvore(arvore) {
  const niveis = [];
  const descer = (lista, nivel, pai) => {
    for (const e of lista) {
      (niveis[nivel] ??= []).push({ ...e, pai_id: pai?.id ?? null, pai_nome: pai?.nome ?? null });
      descer(e.filhas, nivel + 1, e);
    }
  };
  descer(arvore, 0, null);
  return niveis;
}

/** `candidato` esta abaixo de `equipeId` (ou e ela)? Para nao deixar uma equipe entrar em si mesma. */
function ehDescendente(porId, candidato, equipeId) {
  let atual = porId.get(candidato);
  for (let i = 0; atual && i < porId.size; i++) {
    if (atual.id === equipeId) return true;
    atual = atual.pai_id ? porId.get(atual.pai_id) : null;
  }
  return false;
}

/**
 * Arrastar uma equipe no organograma: `modo` = dentro (vira filha de `alvo`, por
 * ultimo), antes ou depois (fica irma de `alvo`, naquela posicao). `alvo` nulo com
 * modo dentro = sobe para a raiz. Recusa (409) por a equipe em si mesma ou numa
 * descendente; 404 se alguma das duas nao existe.
 */
export async function moverEquipe(banco, { equipe, alvo = null, modo = "dentro" }) {
  const falha = (status, mensagem) => Object.assign(new Error(mensagem), { status });
  return banco.transacao(async (tx) => {
    const todas = await tx.consultar("SELECT id, nome, pai_id, posicao FROM core_equipe ORDER BY posicao, nome");
    const porId = new Map(todas.map((e) => [e.id, e]));
    const quem = porId.get(equipe);
    if (!quem) throw falha(404, "Esta equipe não existe mais.");
    const destino = alvo ? porId.get(alvo) : null;
    if (alvo && !destino) throw falha(404, "A equipe de destino não existe mais.");
    if (destino && ehDescendente(porId, destino.id, quem.id)) throw falha(409, `${quem.nome} não pode ficar abaixo de si mesma.`);
    const paiNovo = modo === "dentro" ? (destino?.id ?? null) : (destino?.pai_id ?? null);
    // As irmas no destino, na ordem atual, sem a equipe que se move; ela entra no lugar pedido.
    const irmas = todas.filter((e) => (e.pai_id ?? null) === paiNovo && e.id !== quem.id);
    let entrada = irmas.length;
    if (modo !== "dentro" && destino) {
      const i = irmas.findIndex((e) => e.id === destino.id);
      entrada = modo === "antes" ? i : i + 1;
    }
    irmas.splice(entrada, 0, quem);
    for (const [posicao, e] of irmas.entries()) {
      await tx.executar("UPDATE core_equipe SET posicao = ?, pai_id = ? WHERE id = ?", [posicao, e.id === quem.id ? paiNovo : (e.pai_id ?? null), e.id]);
    }
    return { equipe: quem.nome, pai: paiNovo ? porId.get(paiNovo).nome : null, modo };
  });
}

/** Uma equipe pelo id, com lider e membros, ou null. */
export async function equipePorId(banco, id) {
  return (await listarEquipes(banco)).find((e) => e.id === id) ?? null;
}

/** As equipes de uma pessoa (para o cartao dela e, depois, para compartilhar). */
export async function equipesDaPessoa(banco, pessoaId) {
  return banco.consultar(
    `SELECT e.id, e.nome, e.cor, (e.lider_id = m.pessoa_id) AS lidera
       FROM core_equipemembro m JOIN core_equipe e ON e.id = m.equipe_id
      WHERE m.pessoa_id = ? ORDER BY e.nome`,
    [pessoaId],
  );
}

/**
 * Grava a equipe e os membros numa transacao so. `valores` = { nome, cor, descricao,
 * lider, sem_lider, membros: [ids] }. O lider entra nos membros sozinho; quem esta inativo e de
 * fora nao entra. Com `sem_lider`, a equipe fica sem lider de proposito (o organograma
 * nem mostra a vaga).
 */
export async function salvarEquipe(banco, valores, equipe = null, {autorizarOficial=false}={}) {
  // Quem ja esta na equipe continua elegivel mesmo inativo (nao some ao editar);
  // quem esta inativo e de fora, nao entra.
  const jaNaEquipe = equipe ? [equipe.lider?.id, ...(equipe.membros ?? []).map((m) => m.id)].filter(Boolean) : [];
  const elegiveis = new Set((await pessoasElegiveis(banco, { incluir: jaNaEquipe })).map((p) => p.id));
  const membros = new Set((valores.membros ?? []).filter((id) => elegiveis.has(id)));
  const semLider = Boolean(valores.sem_lider);
  const lider = !semLider && valores.lider && elegiveis.has(valores.lider) ? valores.lider : null;
  if (lider) membros.add(lider);

  return banco.transacao(async (tx) => {
    if(equipe)await protegerEquipeOficial(tx,equipe.id,autorizarOficial);
    const todos=await tx.consultar("SELECT id,pai_id FROM core_equipe");
    const mapa=new Map(todos.map(e=>[Number(e.id),e]));
    const pai=valores.pai==null?null:Number(valores.pai);
    if(pai!==null&&(!mapa.has(pai)||equipe&&ehDescendente(mapa,pai,Number(equipe.id))))throw Object.assign(new Error("A equipe superior é inválida ou cria um ciclo."),{status:409});
    const dados = { nome: valores.nome, cor: valores.cor, descricao: valores.descricao ?? "", lider, sem_lider: semLider, edita_mural: Boolean(valores.edita_mural), pai };
    let id = equipe?.id;
    if (equipe) await repositorio.atualizar(tx, "equipe", equipe.id, dados);
    else id = await repositorio.inserir(tx, "equipe", dados);

    const atuais = new Set((await tx.consultar("SELECT pessoa_id FROM core_equipemembro WHERE equipe_id = ?", [id])).map((m) => m.pessoa_id));
    for (const pessoaId of atuais) {
      if (!membros.has(pessoaId)) await tx.executar("DELETE FROM core_equipemembro WHERE equipe_id = ? AND pessoa_id = ?", [id, pessoaId]);
    }
    for (const pessoaId of membros) {
      if (!atuais.has(pessoaId)) await tx.inserir("core_equipemembro", { equipe_id: id, pessoa_id: pessoaId });
    }
    return { id, membros: [...membros], lider };
  });
}

export async function excluirEquipe(banco, id, {preservarVinculos=false,autorizarOficial=false}={}) {
  return banco.transacao(async (tx) => {
    await protegerEquipeOficial(tx,id,autorizarOficial);
    if(preservarVinculos){
      for(const tabela of ["core_projeto","core_arquivo","core_agendaequipe"]){
        if(await tx.um("SELECT equipe_id FROM "+tabela+" WHERE equipe_id=? LIMIT 1",[id]))throw Object.assign(new Error("Equipe possui registros vinculados. Transfira os registros antes de excluir."),{status:409});
      }
    }
    // As filhas sobem um nivel; o que era da equipe (projetos, arquivos) volta para a empresa inteira.
    const e = await tx.um("SELECT pai_id FROM core_equipe WHERE id = ?", [id]);
    await tx.executar("UPDATE core_equipe SET pai_id = ? WHERE pai_id = ?", [e?.pai_id ?? null, id]);
    await tx.executar("UPDATE core_projeto SET equipe_id = NULL WHERE equipe_id = ?", [id]);
    await tx.executar("UPDATE core_arquivo SET equipe_id = NULL WHERE equipe_id = ?", [id]);
    await tx.executar("DELETE FROM core_equipefonte WHERE equipe_id = ?", [id]);
    await tx.executar("DELETE FROM core_equipeaba WHERE equipe_id = ?", [id]);
    await tx.executar("DELETE FROM core_agendaequipe WHERE equipe_id = ?", [id]);
    await tx.executar("DELETE FROM core_equipemembro WHERE equipe_id = ?", [id]);
    const r = await tx.executar("DELETE FROM core_equipe WHERE id = ?", [id]);
    return r.alterados > 0;
  });
}

/** Organograma da própria equipe; não aceita IDs de equipes às quais a conta não pertence. */
export async function organogramaDaConta(banco, usuarioId, selecionada = null) {
  const minhas = await banco.consultar(`SELECT e.id, e.nome, e.cor FROM core_equipe e JOIN core_equipemembro m ON m.equipe_id = e.id
    JOIN core_responsavel r ON r.id = m.pessoa_id WHERE r.usuario_id = ? ORDER BY e.nome`, [usuarioId]);
  const id = selecionada ?? minhas[0]?.id;
  if (selecionada !== null && !minhas.some((e) => e.id === selecionada)) return null;
  if (!id) return { minhas, equipe: null };
  const equipe = await banco.um("SELECT * FROM core_equipe WHERE id = ?", [id]);
  const pessoas = (await banco.consultar(`SELECT r.id, r.nome, r.area, r.bio, r.foto, r.ativo, r.usuario_id, u.is_active AS conta_ativa
    FROM core_equipemembro m JOIN core_responsavel r ON r.id = m.pessoa_id LEFT JOIN auth_user u ON u.id = r.usuario_id
    WHERE m.equipe_id = ? ORDER BY r.nome`, [id])).map((p) => ({ ...p, ativo: Boolean(p.ativo), iniciais: iniciaisDe(p.nome) }));
  const pai = equipe.pai_id ? await banco.um("SELECT id,nome FROM core_equipe WHERE id=?", [equipe.pai_id]) : null;
  const filhas = await banco.consultar("SELECT id,nome FROM core_equipe WHERE pai_id=? ORDER BY posicao,nome", [id]);
  return { minhas, equipe: { ...equipe, pai, filhas, sem_lider: Boolean(equipe.sem_lider), lider: pessoas.find((p) => p.id === equipe.lider_id) ?? null, membros: pessoas.filter((p) => p.id !== equipe.lider_id), total: pessoas.length } };
}

/**
 * Arrastar uma pessoa no organograma (04/11/2026): tira de uma equipe (`de`), poe em
 * outra (`para`), ou as duas coisas. `clonar` = mantem na de origem (a pessoa fica nas
 * duas). `de` e `para` sao ids de equipe ou null ("sem equipe"). Quem lidera a equipe
 * de origem e sai dela deixa de lidera-la. Erros levam `status`: 404 (nao existe) e
 * 409 (a tela estava desatualizada: a pessoa ja nao esta na equipe de origem).
 */
export async function moverPessoa(banco, { pessoa, de = null, para = null, clonar = false, autorizarOficial=false }) {
  const falha = (status, mensagem) => Object.assign(new Error(mensagem), { status });
  if (!de && !para) throw falha(400, "Diga de onde a pessoa sai ou para onde vai.");
  const quem = await banco.um("SELECT id, nome, ativo FROM core_responsavel WHERE id = ?", [pessoa]);
  if (!quem) throw falha(404, "Esta pessoa não existe.");
  const origem = de ? await banco.um("SELECT id, nome, lider_id FROM core_equipe WHERE id = ?", [de]) : null;
  if (de && !origem) throw falha(404, "A equipe de origem não existe mais.");
  const destino = para ? await banco.um("SELECT id, nome FROM core_equipe WHERE id = ?", [para]) : null;
  if (para && !destino) throw falha(404, "A equipe de destino não existe mais.");
  if (!quem.ativo && destino) throw falha(409, "Pessoa inativa não entra em equipe.");

  return banco.transacao(async (tx) => {
    for(const id of [...new Set([de,para].filter(Boolean))].sort((a,b)=>a-b))await protegerEquipeOficial(tx,id,autorizarOficial);
    const estaNa = async (equipeId) => Boolean(await tx.um("SELECT 1 AS um FROM core_equipemembro WHERE equipe_id = ? AND pessoa_id = ?", [equipeId, pessoa]));
    if (origem && !(await estaNa(origem.id))) throw falha(409, `${quem.nome} já não está em ${origem.nome}. Recarregue a tela.`);
    if (destino && !(await estaNa(destino.id))) await tx.inserir("core_equipemembro", { equipe_id: destino.id, pessoa_id: pessoa });
    const saiu = Boolean(origem && !clonar && origem.id !== destino?.id);
    if (saiu) {
      await tx.executar("DELETE FROM core_equipemembro WHERE equipe_id = ? AND pessoa_id = ?", [origem.id, pessoa]);
      if (origem.lider_id === pessoa) await tx.executar("UPDATE core_equipe SET lider_id = NULL WHERE id = ?", [origem.id]);
    }
    return { pessoa: quem.nome, de: origem?.nome ?? null, para: destino?.nome ?? null, saiu, clonou: Boolean(destino && origem && !saiu) };
  });
}
