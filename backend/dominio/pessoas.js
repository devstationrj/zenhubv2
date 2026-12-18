// Pessoa da equipe e conta de acesso: as duas nascem e mudam juntas.
//
// Ate aqui, por um colega no painel dava tres passos em dois lugares: criar o
// usuario, por no grupo e criar a pessoa na Equipe. Aqui e uma transacao so — se
// qualquer parte falhar, nenhuma vale.

import * as contas from "./contas.js";
import * as repositorio from "./repositorio.js";
import { setorValido,nomeSetor } from "./corporativo.js";
import { aplicarRegraDoSetor, superusuariaPeloSetor, SETOR_SUPERUSUARIO } from "./superusuario-setor.js";

// Onde uma pessoa da equipe e apontada (para unificar duas pessoas numa so).
// So estas tabelas: o nome entra no SQL, entao nunca vem de fora.
const ONDE_A_PESSOA_APARECE = [
  ["core_itemagenda", "responsavel_id", "itens da agenda"],
  ["core_projeto", "responsavel_id", "projetos"],
  ["core_trabalho", "responsavel_id", "trabalhos da esteira"],
  ["core_equipe", "lider_id", "equipes lideradas"],
  ["core_equipemembro", "pessoa_id", "equipes de que faz parte"],
];

// Onde uma CONTA (auth_user) aparece pelo painel afora (para passar tudo de uma conta a
// outra). A quarta coluna e a chave que nao pode repetir por conta (quadro, conversa,
// mensagem): a linha repetida da conta que sai e removida antes. Uma lista de colunas
// quando a chave e composta; lista vazia quando cada conta so pode ter UMA linha (a da
// conta que recebe fica).
//
// Toda coluna que aponta para auth_user precisa estar aqui, em ESTANTES_DA_CONTA, em
// O_QUE_NAO_PASSA_DE_CONTA ou em TRATADAS_A_PARTE: a que fica de fora e apagada (ON DELETE
// CASCADE) ou perde o autor (SET NULL) quando a conta de origem sai, sem aviso. O teste
// de transferir-conta confere esta cobertura contra o esquema a cada migracao.
const ONDE_A_CONTA_APARECE = [
  ["core_quadro", "dono_id", "quadros", null],
  ["core_quadromembro", "usuario_id", "quadros compartilhados", "quadro_id"],
  ["core_listamembro", "usuario_id", "listas compartilhadas", "lista_id"],
  ["core_quadroordem", "usuario_id", "ordem dos quadros", "quadro_id"],
  ["core_cartao", "criado_por_id", "cartões criados", null],
  ["core_cartao", "responsavel_id", "demandas sob responsabilidade", null],
  ["core_cartaocomentario", "usuario_id", "comentários de demandas", null],
  ["core_cartaoatividade", "usuario_id", "atividades de demandas", null],
  ["core_importacaotrello", "usuario_id", "importações do Trello", "origem_id"],
  ["core_previatrello", "usuario_id", "prévias do Trello", null],
  ["core_usosecao", "usuario_id", "uso das áreas", "secao"],
  ["core_anexocartao", "usuario_id", "imagens de cartão", null],
  ["core_anexoagenda", "usuario_id", "imagens da agenda", null],
  ["core_trabalho", "criado_por_id", "trabalhos criados", null],
  ["core_aviso", "criado_por_id", "avisos do mural", null],
  ["core_conversa", "criado_por_id", "grupos criados", null],
  ["core_conversapessoa", "usuario_id", "participações de grupos", "conversa_id"],
  ["core_conversamembro", "usuario_id", "conversas", "conversa_id"],
  ["core_mensagem", "usuario_id", "mensagens", null],
  ["core_reacao", "usuario_id", "reações", ["mensagem_id", "emoji"]],
  ["core_notificacao", "usuario_id", "notificações", null],
  // Agenda.
  ["core_agendagrupo", "dono_id", "grupos da agenda", null],
  ["core_agendagrupomembro", "usuario_id", "participações em grupos da agenda", "grupo_id"],
  ["core_agendacolaborador", "usuario_id", "itens da agenda em que colabora", "item_id"],
  ["core_agenda_confirmacao", "usuario_id", "confirmações na agenda", "item_id"],
  ["core_agenda_lembrete", "usuario_id", "lembretes da agenda já enviados", ["origem", "inicio"]],
  ["core_agenda_preferencia", "usuario_id", "preferência de lembrete da agenda", []],
  // Reunioes.
  ["core_meet_agenda", "host_id", "reuniões agendadas", null],
  ["core_meet_convite", "usuario_id", "convites de reunião", "reuniao_id"],
  ["core_meet_confirmacao", "usuario_id", "confirmações de reunião", "reuniao_id"],
  ["core_meet_deck_acesso", "usuario_id", "apresentações compartilhadas com a conta", "item_id"],
  ["core_meet_quadro_acesso", "usuario_id", "quadros de reunião compartilhados com a conta", "item_id"],
  ["core_meet_original_acesso", "usuario_id", "documentos compartilhados com a conta", "item_id"],
  // Chamados.
  ["core_ti_acesso", "usuario_id", "filas de chamados", "setor"],
  ["core_ti_chamado", "solicitante_id", "chamados abertos", null],
  ["core_ti_chamado", "responsavel_id", "chamados sob responsabilidade", null],
  ["core_ti_evento", "autor_id", "registros em chamados", null],
  ["core_ti_escalonamento", "usuario_id", "escalonamentos de chamados", ["chamado_id", "etapa", "marco"]],
  // Demandas entre setores e automacoes.
  ["core_corp_perfil", "usuario_id", "perfil corporativo (setor e papel)", []],
  ["core_corp_demanda", "autor_id", "demandas entre setores abertas", null],
  ["core_corp_demanda", "responsavel_id", "demandas entre setores sob responsabilidade", null],
  ["core_corp_evento", "autor_id", "registros em demandas entre setores", null],
  ["core_corp_aprovacao", "decisor_id", "aprovações decididas", null],
  ["core_corp_aprovacao", "origem_decisor_id", "aprovações decididas na origem", null],
  ["core_corp_aviso", "usuario_id", "avisos de demandas entre setores", ["evento_id", "motivo"]],
  ["core_corp_lembrete", "usuario_id", "lembretes de demandas entre setores", ["demanda_id", "prazo", "etapa"]],
  ["core_automacao_regra", "criado_por", "regras de automação criadas", null],
  ["core_automacao_regra", "arquivado_por", "regras de automação arquivadas", null],
  ["core_automacao_simulacao", "ator_id", "simulações de automação", null],
  ["core_automacao_recorrencia", "autor_id", "recorrências criadas", null],
  ["core_automacao_recorrencia", "responsavel_id", "recorrências sob responsabilidade", null],
  ["core_automacao_recorrencia", "pausado_por", "recorrências pausadas", null],
  // Conhecimento (WikiZen) e organograma.
  ["core_wiki_editor", "usuario_id", "permissões de edição da WikiZen", "setor"],
  ["core_wiki_editor", "concedido_por", "permissões da WikiZen concedidas", null],
  ["core_wiki_revisao", "autor_id", "revisões da WikiZen", null],
  ["core_wiki_revisao", "decisor_id", "revisões da WikiZen decididas", null],
  ["core_wiki_aviso", "usuario_id", "avisos de revisão da WikiZen", ["revisao_id", "evento"]],
  ["core_wiki_aviso_leitura", "usuario_id", "avisos de leitura da WikiZen", ["artigo_id", "versao"]],
  ["core_zen_conhecimento", "criado_por", "artigos criados", null],
  ["core_zen_conhecimento_versao", "autor_id", "versões de artigos", null],
  ["core_zen_conhecimento_leitura", "usuario_id", "leituras de artigos", ["artigo_id", "versao"]],
  ["core_zen_conhecimento_rascunho", "usuario_id", "rascunho de artigo", []],
  ["core_zen_aviso_leitura", "usuario_id", "leituras de comunicados", ["aviso_id", "revisao"]],
  ["core_org_editor", "usuario_id", "permissão de editar o organograma", []],
  ["core_org_editor", "concedido_por", "permissões do organograma concedidas", null],
  // O que e so da conta.
  ["core_chat_setor", "usuario_id", "conversas com setores", "setor"],
  ["core_onboarding_pessoal", "usuario_id", "etapas das boas-vindas", "etapa"],
  ["core_notificacao_preferencia", "usuario_id", "preferências de notificação", []],
  ["core_perfil_aniversario", "usuario_id", "aniversário do perfil", []],
  ["core_insights_tv", "usuario_id", "painel de TV", []],
];

// Materiais de reuniao que a conta salvou: cada conta tem lugares numerados, com teto (o
// CHECK(slot BETWEEN 1 AND n) da tabela). O que vem da origem ocupa os lugares livres da
// conta que recebe; se nao couber, a transferencia nem comeca.
const ESTANTES_DA_CONTA = [
  ["core_meet_deck_salvo", "core_meet_deck_acesso", 5, "apresentações salvas"],
  ["core_meet_quadro_salvo", "core_meet_quadro_acesso", 20, "quadros de reunião salvos"],
  ["core_meet_original_salvo", "core_meet_original_acesso", 3, "documentos salvos"],
];

// O que NAO passa: e do login e dos aparelhos da conta que sai (segundo fator, aparelhos
// confiaveis, notificacoes no celular) ou e um vinculo externo que a propria pessoa
// autorizou (Google Agenda, calendario assinado). Sai junto com a conta; com rotulo, o
// relato avisa que precisa ser refeito na conta que recebe.
const O_QUE_NAO_PASSA_DE_CONTA = [
  ["core_mfa_pending", "usuario_id", null],
  ["core_mfa_recovery", "usuario_id", "código(s) de recuperação da verificação em duas etapas"],
  ["core_dispositivo_confiavel", "usuario_id", "aparelho(s) confiável(is)"],
  ["core_pushinscricao", "usuario_id", "aparelho(s) com notificação ativada"],
  ["core_google_agenda_oauth", "usuario_id", null],
  ["core_google_agenda", "usuario_id", "vínculo com o Google Agenda"],
  ["core_apple_agenda", "usuario_id", "assinatura do calendário"],
];

// Tratadas em passos proprios de transferirConta (nivel, pessoa, preferencia e sessoes).
const TRATADAS_A_PARTE = [
  ["auth_user_groups", "user_id"], ["core_responsavel", "usuario_id"],
  ["core_preferenciavisao", "usuario_id"], ["sessoes", "usuario_id"],
  ["core_superusuario_setor", "usuario_id"],
];

/** Toda coluna de conta de que transferirConta cuida ("tabela.coluna"), para o teste de cobertura. */
export function colunasDeContaNaTransferencia() {
  return [
    ...ONDE_A_CONTA_APARECE, ...O_QUE_NAO_PASSA_DE_CONTA, ...TRATADAS_A_PARTE,
    ...ESTANTES_DA_CONTA.map(([salvo]) => [salvo, "owner_id"]),
  ].map(([tabela, coluna]) => `${tabela}.${coluna}`);
}

/**
 * Remove da conta que sai as linhas que a conta que recebe ja tem com a mesma chave
 * (senao o UPDATE seguinte esbarra na chave unica). Em duas etapas, comparando aqui: o
 * pg-mem nao resolve subconsulta correlacionada, e a chave pode ter varias colunas.
 */
async function tirarRepetidas(tx, tabela, coluna, chave, origemId, destinoId) {
  const chaves = [].concat(chave);
  const colunas = chaves.length ? chaves.join(", ") : coluna;
  const dela = await tx.consultar(`SELECT ${colunas} FROM ${tabela} WHERE ${coluna} = ?`, [destinoId]);
  if (!dela.length) return 0;
  if (!chaves.length) return (await tx.executar(`DELETE FROM ${tabela} WHERE ${coluna} = ?`, [origemId])).alterados;
  const assinatura = (linha) => JSON.stringify(chaves.map((c) => linha[c]));
  const tem = new Set(dela.map(assinatura));
  const minhas = await tx.consultar(`SELECT ${colunas} FROM ${tabela} WHERE ${coluna} = ?`, [origemId]);
  let apagadas = 0;
  for (const linha of minhas) {
    if (!tem.has(assinatura(linha))) continue;
    apagadas += (await tx.executar(
      `DELETE FROM ${tabela} WHERE ${coluna} = ? AND ${chaves.map((c) => `${c} = ?`).join(" AND ")}`,
      [origemId, ...chaves.map((c) => linha[c])],
    )).alterados;
  }
  return apagadas;
}

/**
 * Passa TUDO de uma conta para outra e apaga a primeira: o nivel (superusuario e
 * grupos), a pessoa da equipe, quadros, conversas, mensagens, trabalhos, avisos,
 * notificacoes, agenda, reunioes, chamados, demandas entre setores e conhecimento. Numa
 * transacao. A conta que recebe nunca perde o que ja tinha; onde as duas apareciam juntas
 * (o mesmo quadro, a mesma conversa), fica a linha dela. So nao passa o que e do login e
 * dos aparelhos da conta que sai (ver O_QUE_NAO_PASSA_DE_CONTA). Serve para trocar a conta
 * de administracao sem perder o historico.
 *   node backend/cli.js transferir-conta <de> <para>
 */
export async function transferirConta(banco, { de, para }) {
  const origem = await contas.buscarPorUsername(banco, de);
  if (!origem) throw new Error(`Não existe conta chamada "${de}".`);
  const destino = await contas.buscarPorUsername(banco, para);
  if (!destino) throw new Error(`Não existe conta chamada "${para}". Crie-a primeiro (na Administração, ou com criar-superusuario).`);
  if (origem.id === destino.id) throw new Error("As duas contas são a mesma.");

  return banco.transacao(async (tx) => {
    const relato = [];
    // 0. Antes de mexer em qualquer coisa: os materiais salvos da origem cabem na conta
    // que recebe? Se nao couberem, para aqui (apagar a conta levaria o que sobrou).
    const mudancas = [];
    for (const [salvo, , lugares, rotulo] of ESTANTES_DA_CONTA) {
      const itens = await tx.consultar(`SELECT id FROM ${salvo} WHERE owner_id = ? ORDER BY slot`, [origem.id]);
      if (!itens.length) continue;
      const ocupados = new Set((await tx.consultar(`SELECT slot FROM ${salvo} WHERE owner_id = ?`, [destino.id])).map((l) => Number(l.slot)));
      const livres = Array.from({ length: lugares }, (_, i) => i + 1).filter((n) => !ocupados.has(n));
      if (livres.length < itens.length) {
        throw new Error(
          `"${destino.username}" só tem lugar para ${livres.length} de ${itens.length} ${rotulo} de "${origem.username}" (o limite é ${lugares} por conta). `
          + "Exclua o que não precisa em uma das duas contas e rode de novo. Nada foi alterado.",
        );
      }
      mudancas.push({ salvo, rotulo, itens: itens.map((item, i) => ({ id: item.id, slot: livres[i] })) });
    }

    // 1. O nivel: superusuario e grupos (a uniao dos dois).
    if (origem.is_superuser && !destino.is_superuser) {
      await tx.executar("UPDATE auth_user SET is_superuser = 1, is_staff = 1 WHERE id = ?", [destino.id]);
      // Superusuaria so por estar em T.I.: o registro vai junto, e a regra do setor decide no passo 3.
      if (await superusuariaPeloSetor(tx, origem.id)) {
        await tx.executar("INSERT INTO core_superusuario_setor(usuario_id) VALUES (?) ON CONFLICT(usuario_id) DO NOTHING", [destino.id]);
      }
      relato.push(`"${destino.username}" virou superusuário`);
    }
    const grupos = await tx.consultar(
      "SELECT group_id FROM auth_user_groups WHERE user_id = ? AND group_id NOT IN (SELECT group_id FROM auth_user_groups WHERE user_id = ?)",
      [origem.id, destino.id],
    );
    for (const g of grupos) await tx.inserir("auth_user_groups", { user_id: destino.id, group_id: g.group_id }, { retorno: null });
    if (grupos.length) relato.push(`${grupos.length} nível(is) de acesso copiado(s)`);
    if (!destino.is_active) {
      await tx.executar("UPDATE auth_user SET is_active = 1 WHERE id = ?", [destino.id]);
      relato.push(`"${destino.username}" estava bloqueada e foi liberada`);
    }

    // 2. A pessoa da equipe: a de destino fica; a de origem passa o que tem para ela e sai.
    const pessoaDe = await tx.um("SELECT * FROM core_responsavel WHERE usuario_id = ?", [origem.id]);
    const pessoaPara = await tx.um("SELECT * FROM core_responsavel WHERE usuario_id = ?", [destino.id]);
    if (pessoaDe && !pessoaPara) {
      await tx.executar("UPDATE core_responsavel SET usuario_id = NULL WHERE id = ?", [pessoaDe.id]);
      await tx.executar("UPDATE core_responsavel SET usuario_id = ? WHERE id = ?", [destino.id, pessoaDe.id]);
      relato.push(`pessoa "${pessoaDe.nome}" passou a ser de "${destino.username}"`);
    } else if (pessoaDe && pessoaPara) {
      await tx.executar("DELETE FROM core_conversapessoa WHERE pessoa_id = ? AND conversa_id IN (SELECT conversa_id FROM core_conversapessoa WHERE pessoa_id = ?)", [pessoaDe.id, pessoaPara.id]);
      await tx.executar("UPDATE core_conversapessoa SET pessoa_id = ? WHERE pessoa_id = ?", [pessoaPara.id, pessoaDe.id]);
      for (const [tabela, coluna, rotulo] of ONDE_A_PESSOA_APARECE) {
        if (tabela === "core_equipemembro") {
          await tx.executar(
            "DELETE FROM core_equipemembro WHERE pessoa_id = ? AND equipe_id IN (SELECT equipe_id FROM core_equipemembro WHERE pessoa_id = ?)",
            [pessoaDe.id, pessoaPara.id],
          );
        }
        const r = await tx.executar(`UPDATE ${tabela} SET ${coluna} = ? WHERE ${coluna} = ?`, [pessoaPara.id, pessoaDe.id]);
        if (r.alterados) relato.push(`${r.alterados} ${rotulo}: de "${pessoaDe.nome}" para "${pessoaPara.nome}"`);
      }
      await tx.executar("UPDATE core_responsavel SET usuario_id = NULL WHERE id = ?", [pessoaDe.id]);
      await tx.executar("DELETE FROM core_responsavel WHERE id = ?", [pessoaDe.id]);
      relato.push(`pessoa "${pessoaDe.nome}" (id ${pessoaDe.id}) apagada; fica "${pessoaPara.nome}"`);
    }

    // A preferencia existente da conta que fica prevalece.
    if (await tx.um("SELECT usuario_id FROM core_preferenciavisao WHERE usuario_id = ?", [destino.id])) {
      await tx.executar("DELETE FROM core_preferenciavisao WHERE usuario_id = ?", [origem.id]);
    } else {
      await tx.executar("UPDATE core_preferenciavisao SET usuario_id = ? WHERE usuario_id = ?", [destino.id, origem.id]);
    }
    // 3. Tudo o que e da conta.
    for (const [tabela, coluna, rotulo, chave] of ONDE_A_CONTA_APARECE) {
      if (chave) {
        const repetidas = await tirarRepetidas(tx, tabela, coluna, chave, origem.id, destino.id);
        if (repetidas) relato.push(`${repetidas} ${rotulo} em comum: ficou a linha de "${destino.username}"`);
      }
      const r = await tx.executar(`UPDATE ${tabela} SET ${coluna} = ? WHERE ${coluna} = ?`, [destino.id, origem.id]);
      if (r.alterados) relato.push(`${r.alterados} ${rotulo}: de "${origem.username}" para "${destino.username}"`);
    }

    // O perfil setorial ja esta na conta que fica: a regra de T.I. confere o nivel dela.
    await tx.executar("DELETE FROM core_superusuario_setor WHERE usuario_id = ?", [origem.id]);
    const regraDoSetor = await aplicarRegraDoSetor(tx, destino.id);
    if (regraDoSetor === "promovida") relato.push(`"${destino.username}" virou superusuário por estar no setor de T.I.`);
    if (regraDoSetor === "rebaixada") relato.push(`"${destino.username}" deixou de ser superusuário: não está no setor de T.I.`);

    // Dona do quadro nao e "membro" dele: a linha que sobrou de uma ter compartilhado com a outra sai.
    const donaEMembro = await tx.executar(
      "DELETE FROM core_quadromembro WHERE usuario_id = ? AND quadro_id IN (SELECT id FROM core_quadro WHERE dono_id = ?)",
      [destino.id, destino.id],
    );
    if (donaEMembro.alterados) relato.push(`${donaEMembro.alterados} quadro(s) que uma compartilhava com a outra: agora são só de "${destino.username}"`);

    // Os materiais salvos nas reunioes vao para os lugares livres reservados no passo 0.
    for (const { salvo, rotulo, itens } of mudancas) {
      for (const item of itens) await tx.executar(`UPDATE ${salvo} SET owner_id = ?, slot = ? WHERE id = ?`, [destino.id, item.slot, item.id]);
      relato.push(`${itens.length} ${rotulo}: de "${origem.username}" para "${destino.username}"`);
    }
    // Dona do material nao precisa de "acesso" a ele (uma tinha compartilhado com a outra).
    for (const [salvo, acesso] of ESTANTES_DA_CONTA) {
      await tx.executar(`DELETE FROM ${acesso} WHERE usuario_id = ? AND item_id IN (SELECT id FROM ${salvo} WHERE owner_id = ?)`, [destino.id, destino.id]);
    }

    // 4. O que e do login e dos aparelhos da conta que sai nao passa: sai com ela.
    for (const [tabela, coluna, rotulo] of O_QUE_NAO_PASSA_DE_CONTA) {
      const r = await tx.executar(`DELETE FROM ${tabela} WHERE ${coluna} = ?`, [origem.id]);
      if (r.alterados && rotulo) relato.push(`${rotulo} de "${origem.username}": não passa de conta; refaça em "${destino.username}" se precisar`);
    }

    // 5. A conta de origem sai (as sessoes dela caem junto).
    await tx.executar("DELETE FROM sessoes WHERE usuario_id = ?", [origem.id]);
    await tx.executar("DELETE FROM auth_user_groups WHERE user_id = ?", [origem.id]);
    await tx.executar("DELETE FROM auth_user WHERE id = ?", [origem.id]);
    relato.push(`conta "${origem.username}" (id ${origem.id}) apagada`);
    return { relato, deId: origem.id, paraId: destino.id };
  });
}

/**
 * O que apagar uma CONTA leva junto (05/11/2026): as linhas que exigem a conta
 * (NOT NULL) saem; as que so apontam para ela (NULL) ficam sem autor. Apagado na mao,
 * em vez de confiar no ON DELETE do banco (o pg-mem dos testes nem sempre o cumpre).
 */
const O_QUE_SAI_COM_A_CONTA = [
  ["core_reacao", "usuario_id"], ["core_conversamembro", "usuario_id"], ["core_notificacao", "usuario_id"],
  ["core_conversapessoa", "usuario_id"],
  ["core_pushinscricao", "usuario_id"], ["core_usosecao", "usuario_id"], ["core_preferenciavisao", "usuario_id"],
  ["core_quadromembro", "usuario_id"], ["core_listamembro", "usuario_id"], ["core_quadroordem", "usuario_id"],
  ["core_previatrello", "usuario_id"], ["core_importacaotrello", "usuario_id"], ["sessoes", "usuario_id"], ["auth_user_groups", "user_id"],
  ["core_superusuario_setor", "usuario_id"],
];
const O_QUE_FICA_SEM_A_CONTA = [
  ["core_cartao", "criado_por_id"], ["core_cartao", "responsavel_id"], ["core_cartaocomentario", "usuario_id"],
  ["core_cartaoatividade", "usuario_id"], ["core_anexocartao", "usuario_id"], ["core_anexoagenda", "usuario_id"],
  ["core_trabalho", "criado_por_id"], ["core_aviso", "criado_por_id"], ["core_conversa", "criado_por_id"],
];

/** O que uma exclusao vai levar, para a tela de confirmacao: { quadros, mensagens, equipes }. */
export async function oQueSaiComAPessoa(banco, pessoa) {
  const n = async (sql, p) => Number((await banco.um(sql, p))?.n ?? 0);
  const contaId = pessoa.usuario_id ?? null;
  return {
    quadros: contaId ? await n("SELECT COUNT(*) AS n FROM core_quadro WHERE dono_id = ?", [contaId]) : 0,
    mensagens: contaId ? await n("SELECT COUNT(*) AS n FROM core_mensagem WHERE usuario_id = ?", [contaId]) : 0,
    equipes: await n("SELECT COUNT(*) AS n FROM core_equipemembro WHERE pessoa_id = ?", [pessoa.id]),
  };
}

/**
 * Apaga uma pessoa da equipe e a conta dela, de vez (05/11/2026). E o oposto de
 * "bloquear": some o login, os quadros de que a conta era dona (com os cartoes e as
 * imagens), as mensagens que mandou no chat (com os anexos), as reacoes, as notificacoes,
 * os vinculos de equipe, a lideranca e a foto. O que ela criou para os outros — cartoes
 * em quadros alheios, trabalhos, avisos, grupos, comentarios — fica, sem autor; o que
 * era dela na agenda e nos projetos fica sem responsavel. Quem so saiu da empresa deve
 * ser BLOQUEADO, nao apagado.
 *
 * `excluirQuadro(id)` e o da gravacao dos quadros (dominio/quadros.js), que avisa quem
 * acompanhava e devolve as imagens. Devolve { arquivos } para a rota apagar do disco.
 */
export async function excluirPessoaEConta(banco, pessoaId, { excluirQuadro }) {
  const pessoa = await banco.um("SELECT * FROM core_responsavel WHERE id = ?", [pessoaId]);
  if (!pessoa) return null;
  const contaId = pessoa.usuario_id ?? null;
  const arquivos = pessoa.foto ? [pessoa.foto] : [];
  if (contaId) {
    const quadros = await banco.consultar("SELECT id FROM core_quadro WHERE dono_id = ?", [contaId]);
    for (const q of quadros) arquivos.push(...(await excluirQuadro(q.id)));
    const anexos = await banco.consultar("SELECT arquivo FROM core_mensagem WHERE usuario_id = ? AND arquivo <> ''", [contaId]);
    arquivos.push(...anexos.map((a) => a.arquivo));
  }
  await banco.transacao(async (tx) => {
    if (contaId) {
      await tx.executar("DELETE FROM core_reacao WHERE mensagem_id IN (SELECT id FROM core_mensagem WHERE usuario_id = ?)", [contaId]);
      await tx.executar("DELETE FROM core_mensagem WHERE usuario_id = ?", [contaId]);
      for (const [tabela, coluna] of O_QUE_SAI_COM_A_CONTA) await tx.executar(`DELETE FROM ${tabela} WHERE ${coluna} = ?`, [contaId]);
      for (const [tabela, coluna] of O_QUE_FICA_SEM_A_CONTA) await tx.executar(`UPDATE ${tabela} SET ${coluna} = NULL WHERE ${coluna} = ?`, [contaId]);
      await tx.executar("UPDATE core_responsavel SET usuario_id = NULL WHERE id = ?", [pessoa.id]);
      await tx.executar("DELETE FROM auth_user WHERE id = ?", [contaId]);
    }
    for (const [tabela, coluna] of ONDE_A_PESSOA_APARECE) {
      if (tabela === "core_equipemembro") await tx.executar("DELETE FROM core_equipemembro WHERE pessoa_id = ?", [pessoa.id]);
      else await tx.executar(`UPDATE ${tabela} SET ${coluna} = NULL WHERE ${coluna} = ?`, [pessoa.id]);
    }
    await tx.executar("DELETE FROM core_conversapessoa WHERE pessoa_id = ?", [pessoa.id]);
    await tx.executar("DELETE FROM core_responsavel WHERE id = ?", [pessoa.id]);
  });
  return { arquivos: [...new Set(arquivos.filter(Boolean))], contaId, nome: pessoa.nome };
}

/**
 * Liga uma conta a uma pessoa da equipe que ja existe (22/10/2026). Se a conta estava
 * ligada a OUTRA pessoa (a duplicata que `pessoaDoUsuario` cria sozinha, "Nome (login)"),
 * tudo o que apontava para a duplicata passa para a pessoa de verdade e a duplicata e
 * apagada — numa transacao so, e sem nunca desligar a conta. O que e da CONTA
 * (mensagens, conversas, quadros e cartoes, avisos) nao muda, porque a conta e a mesma.
 *
 * Devolve um relato, uma linha por coisa que mudou, para o terminal.
 */
export async function ligarContaAPessoa(banco, { username, nomeDaPessoa }) {
  const conta = await contas.buscarPorUsername(banco, username);
  if (!conta) throw new Error(`Não existe conta chamada "${username}".`);
  const alvo = await banco.um("SELECT * FROM core_responsavel WHERE nome = ?", [nomeDaPessoa]);
  if (!alvo) throw new Error(`Não existe pessoa da equipe chamada "${nomeDaPessoa}".`);
  if (alvo.usuario_id && alvo.usuario_id !== conta.id) throw new Error(`A pessoa "${alvo.nome}" já está ligada a outra conta.`);
  const duplicata = await banco.um("SELECT * FROM core_responsavel WHERE usuario_id = ? AND id <> ?", [conta.id, alvo.id]);

  return banco.transacao(async (tx) => {
    const relato = [];
    if (duplicata) {
      // Convites continuam sendo da mesma conta quando sua pessoa duplicada é unificada.
      await tx.executar("DELETE FROM core_conversapessoa WHERE pessoa_id = ? AND conversa_id IN (SELECT conversa_id FROM core_conversapessoa WHERE pessoa_id = ?)", [duplicata.id, alvo.id]);
      await tx.executar("UPDATE core_conversapessoa SET pessoa_id = ? WHERE pessoa_id = ?", [alvo.id, duplicata.id]);
      for (const [tabela, coluna, rotulo] of ONDE_A_PESSOA_APARECE) {
        if (tabela === "core_equipemembro") {
          // A pessoa de verdade ja pode estar na equipe: nesse caso a linha da duplicata so sai.
          const repetidas = await tx.executar(
            "DELETE FROM core_equipemembro WHERE pessoa_id = ? AND equipe_id IN (SELECT equipe_id FROM core_equipemembro WHERE pessoa_id = ?)",
            [duplicata.id, alvo.id],
          );
          if (repetidas.alterados) relato.push(`${repetidas.alterados} vínculo(s) de equipe repetido(s) removido(s)`);
        }
        const r = await tx.executar(`UPDATE ${tabela} SET ${coluna} = ? WHERE ${coluna} = ?`, [alvo.id, duplicata.id]);
        if (r.alterados) relato.push(`${r.alterados} ${rotulo}: passaram de "${duplicata.nome}" para "${alvo.nome}"`);
      }
      // Desligar a duplicata ANTES de ligar a pessoa: usuario_id e unico.
      await tx.executar("UPDATE core_responsavel SET usuario_id = NULL WHERE id = ?", [duplicata.id]);
      await tx.executar("DELETE FROM core_responsavel WHERE id = ?", [duplicata.id]);
      relato.push(`pessoa duplicada "${duplicata.nome}" (id ${duplicata.id}) apagada`);
    }
    if (alvo.usuario_id !== conta.id) {
      await tx.executar("UPDATE core_responsavel SET usuario_id = ? WHERE id = ?", [conta.id, alvo.id]);
      relato.push(`conta "${conta.username}" ligada à pessoa "${alvo.nome}" (id ${alvo.id})`);
    } else {
      relato.push(`conta "${conta.username}" já estava ligada à pessoa "${alvo.nome}"`);
    }
    return { relato, contaId: conta.id, pessoaId: alvo.id, duplicataId: duplicata?.id ?? null };
  });
}

/**
 * Grava a pessoa e, se ela entra no painel, a conta e o nivel.
 *
 * @param {object} banco
 * @param {object} valores  { nome, area, ativo, usuario, email, senha?, senhaHash?, nivel }
 * @param {object|null} pessoa  a pessoa existente (com usuario_id), ou null para criar
 * @returns {{ pessoaId, contaId, contaDesligada }}
 */
export async function salvarPessoaComConta(banco, valores, pessoa = null, { atorSuperusuario = false } = {}) {
  return banco.transacao(async (tx) => {
    if (pessoa) {
      // O UPDATE sem mudança serializa vínculos concorrentes também no PostgreSQL.
      // O snapshot do formulário nunca pode substituir uma conta criada depois dele.
      await tx.executar("UPDATE core_responsavel SET usuario_id = usuario_id WHERE id = ?", [pessoa.id]);
      const atual = await tx.um("SELECT usuario_id FROM core_responsavel WHERE id = ?", [pessoa.id]);
      if (!atual) throw Object.assign(new Error("Esta pessoa não existe."), { status: 404 });
      if ((atual.usuario_id ?? null) !== (pessoa.usuario_id ?? null)) {
        throw Object.assign(new Error("O vínculo da conta mudou. Atualize a página antes de continuar."), { status: 409 });
      }
    }
    let contaId = pessoa?.usuario_id ?? null;
    // Desvincular e recriar uma conta na mesma pessoa herdaria a agenda pessoal.
    if (contaId && !valores.usuario) {
      throw Object.assign(new Error("Não é permitido remover o vínculo da conta. Use Bloquear para suspender o acesso."), { status: 400 });
    }

    if (valores.usuario) {
      if (contaId) {
        // Nunca toca em is_superuser: o que faz uma conta ser de socorro nao muda
        // por uma edicao de nome ou de nivel.
        await tx.executar("UPDATE auth_user SET username = ?, email = ? WHERE id = ?", [
          valores.usuario, valores.email ?? "", contaId,
        ]);
      } else {
        if (pessoa && await tx.um("SELECT id FROM core_itemagenda WHERE responsavel_id = ? AND visibilidade = 'pessoal' LIMIT 1", [pessoa.id])) {
          throw Object.assign(new Error("Este cadastro possui dados pessoais antigos. Não é permitido atribuí-los a uma nova conta."), { status: 409 });
        }
        contaId = await contas.criarUsuario(tx, {
          username: valores.usuario, email: valores.email ?? "", senha: valores.senha, senhaHash: valores.senhaHash ?? null,
          senhaProvisoria: Boolean(valores.senha && !valores.senhaHash),
        });
      }
      await contas.definirGrupo(tx, contaId, valores.nivel || null);
    }

    // A foto tem fluxo próprio no perfil e na Administração (foto-pessoa.js),
    // com validação do arquivo e limpeza do disco. Editar pessoa/acesso a conserva.
    const dados = {
      nome: valores.nome, area: valores.area, ativo: valores.ativo,
      lider: valores.lider ?? Boolean(pessoa?.lider), usuario: contaId,
    };
    let pessoaId = pessoa?.id;
    if (pessoa) await repositorio.atualizar(tx, "responsavel", pessoa.id, dados);
    else pessoaId = await repositorio.inserir(tx, "responsavel", dados);

    if(valores.setor_corporativo||valores.equipe_homologacao){
      const setor=valores.setor_corporativo,equipeId=Number(valores.equipe_homologacao);
      if(!contaId||pessoa||!setorValido(setor)||!Number.isSafeInteger(equipeId)||equipeId<=0||!await tx.um("SELECT id FROM core_equipe WHERE id=?",[equipeId]))throw Object.assign(new Error("Setor ou equipe inválidos para o novo acesso de teste."),{status:400});
      // T.I. faz da conta um superusuário: só outro superusuário cria uma conta nesse setor.
      if(setor===SETOR_SUPERUSUARIO&&!atorSuperusuario)throw Object.assign(new Error("Só um superusuário cria conta no setor de T.I."),{status:403});
      // A criação é atômica; fora de T.I., nunca atribui acesso corporativo pleno por escolha de setor.
      await tx.executar("INSERT INTO core_corp_perfil(usuario_id,setor,papel) VALUES (?,?,'colaborador')",[contaId,setor]);
      await aplicarRegraDoSetor(tx,contaId);
      await tx.executar("INSERT INTO core_equipemembro(equipe_id,pessoa_id) VALUES (?,?) ON CONFLICT(equipe_id,pessoa_id) DO NOTHING",[equipeId,pessoaId]);
      if(!valores.area)await tx.executar("UPDATE core_responsavel SET area=? WHERE id=?",[nomeSetor(setor),pessoaId]);
    }
    return { pessoaId, contaId, contaDesligada: null };
  });
}

/**
 * A pessoa da equipe de quem esta salvando — e o "responsavel" que a demanda e
 * o item da agenda ganham sozinhos, sem campo no formulario.
 *
 * Conta sem pessoa ligada (a de socorro, uma conta antiga) ganha uma agora, com
 * o nome que ja aparece para os outros. Se o nome ja for de outra pessoa da
 * equipe, entra o login junto: nunca liga a conta a alguem so pelo nome.
 */
export async function pessoaDoUsuario(banco, servicos, usuario) {
  if (usuario.responsavel?.id) return usuario.responsavel.id;
  const nomes = [usuario.nome, `${usuario.nome} (${usuario.username})`].map((n) => n.slice(0, 80));
  for (const nome of nomes) {
    const r = await servicos.criar("responsavel", { nome, area: "", ativo: true, usuario: usuario.id });
    if (r.ok) return r.id;
    // Duas gravacoes ao mesmo tempo: a outra ja criou a pessoa desta conta.
    const ja = await banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [usuario.id]);
    if (ja) return ja.id;
  }
  return null;
}

/**
 * Aceitar um pedido de acesso: a pessoa entra na equipe e ganha a conta, com o
 * e-mail como login e a senha que ela mesma escolheu (ja em hash). Se ja existe
 * na equipe alguem com o mesmo nome e sem conta, e essa pessoa que ganha a conta
 * (o administrador cadastrou antes e a pessoa pediu depois); se o nome ja e de
 * outra pessoa com conta, entra com o e-mail junto, para nao misturar as duas.
 */
export async function aceitarPedidoDeAcesso(banco, pedido, nivel) {
  const existente = await banco.um("SELECT * FROM core_responsavel WHERE nome = ?", [pedido.nome]);
  const pessoa = existente && !existente.usuario_id ? existente : null;
  const nome = existente && existente.usuario_id ? `${pedido.nome} (${pedido.email})`.slice(0, 80) : pedido.nome;
  const r = await salvarPessoaComConta(banco, {
    nome, area: pessoa?.area ?? "", ativo: true, lider: Boolean(pessoa?.lider),
    usuario: pedido.email, email: pedido.email, senhaHash: pedido.password, nivel,
  }, pessoa);
  await contas.apagarPedido(banco, pedido.id);
  return r;
}
