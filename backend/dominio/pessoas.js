// Pessoa da equipe e conta de acesso: as duas nascem e mudam juntas.
//
// Ate aqui, por um colega no painel dava tres passos em dois lugares: criar o
// usuario, por no grupo e criar a pessoa na Equipe. Aqui e uma transacao so — se
// qualquer parte falhar, nenhuma vale.

import * as contas from "./contas.js";
import * as repositorio from "./repositorio.js";
import { setorValido,nomeSetor } from "./corporativo.js";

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
// mensagem): a linha repetida da conta que sai e removida antes.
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
  ["core_reacao", "usuario_id", "reações", "mensagem_id"],
  ["core_notificacao", "usuario_id", "notificações", null],
];

/**
 * Passa TUDO de uma conta para outra e apaga a primeira: o nivel (superusuario e
 * grupos), a pessoa da equipe, quadros, conversas, mensagens, trabalhos, avisos e
 * notificacoes. Numa transacao. A conta que recebe nunca perde o que ja tinha; onde as
 * duas apareciam juntas (o mesmo quadro, a mesma conversa), fica a linha dela. Serve
 * para trocar a conta de administracao sem perder o historico.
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
    // 1. O nivel: superusuario e grupos (a uniao dos dois).
    if (origem.is_superuser && !destino.is_superuser) {
      await tx.executar("UPDATE auth_user SET is_superuser = 1, is_staff = 1 WHERE id = ?", [destino.id]);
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
        let repetidas;
        if (tabela === "core_reacao") {
          // Em duas etapas (o pg-mem nao resolve subconsulta correlacionada): acha as
          // reacoes da origem que a destino ja tem (mesma mensagem, mesmo emoji) e apaga.
          const minhas = await tx.consultar("SELECT id, mensagem_id, emoji FROM core_reacao WHERE usuario_id = ?", [origem.id]);
          const dela = await tx.consultar("SELECT mensagem_id, emoji FROM core_reacao WHERE usuario_id = ?", [destino.id]);
          const chaves = new Set(dela.map((r) => `${r.mensagem_id}:${r.emoji}`));
          const ids = minhas.filter((r) => chaves.has(`${r.mensagem_id}:${r.emoji}`)).map((r) => r.id);
          repetidas = { alterados: 0 };
          for (const id of ids) repetidas.alterados += (await tx.executar("DELETE FROM core_reacao WHERE id = ?", [id])).alterados;
        } else {
          repetidas = await tx.executar(
            `DELETE FROM ${tabela} WHERE ${coluna} = ? AND ${chave} IN (SELECT ${chave} FROM ${tabela} WHERE ${coluna} = ?)`,
            [origem.id, destino.id],
          );
        }
        if (repetidas.alterados) relato.push(`${repetidas.alterados} ${rotulo} em comum: ficou a linha de "${destino.username}"`);
      }
      const r = await tx.executar(`UPDATE ${tabela} SET ${coluna} = ? WHERE ${coluna} = ?`, [destino.id, origem.id]);
      if (r.alterados) relato.push(`${r.alterados} ${rotulo}: de "${origem.username}" para "${destino.username}"`);
    }

    // Dona do quadro nao e "membro" dele: a linha que sobrou de uma ter compartilhado com a outra sai.
    const donaEMembro = await tx.executar(
      "DELETE FROM core_quadromembro WHERE usuario_id = ? AND quadro_id IN (SELECT id FROM core_quadro WHERE dono_id = ?)",
      [destino.id, destino.id],
    );
    if (donaEMembro.alterados) relato.push(`${donaEMembro.alterados} quadro(s) que uma compartilhava com a outra: agora são só de "${destino.username}"`);

    // 4. A conta de origem sai (as sessoes dela caem junto).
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
export async function salvarPessoaComConta(banco, valores, pessoa = null) {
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
      // A criação é atômica; nunca atribui acesso corporativo pleno por escolha de setor.
      await tx.executar("INSERT INTO core_corp_perfil(usuario_id,setor,papel) VALUES (?,?,'colaborador')",[contaId,setor]);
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
