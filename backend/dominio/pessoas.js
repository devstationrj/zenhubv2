// Pessoa da equipe e conta de acesso: as duas nascem e mudam juntas.
//
// Ate aqui, por um colega no painel dava tres passos em dois lugares: criar o
// usuario, por no grupo e criar a pessoa na Equipe. Aqui e uma transacao so — se
// qualquer parte falhar, nenhuma vale.

import * as contas from "./contas.js";
import * as repositorio from "./repositorio.js";

// Onde uma pessoa da equipe e apontada (para unificar duas pessoas numa so).
// So estas tabelas: o nome entra no SQL, entao nunca vem de fora.
const ONDE_A_PESSOA_APARECE = [
  ["core_itemagenda", "responsavel_id", "itens da agenda"],
  ["core_projeto", "responsavel_id", "projetos"],
  ["core_trabalho", "responsavel_id", "trabalhos da esteira"],
  ["core_equipe", "lider_id", "equipes lideradas"],
  ["core_equipemembro", "pessoa_id", "equipes de que faz parte"],
];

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
    let contaId = pessoa?.usuario_id ?? null;
    let contaDesligada = null;

    if (valores.usuario) {
      if (contaId) {
        // Nunca toca em is_superuser: o que faz uma conta ser de socorro nao muda
        // por uma edicao de nome ou de nivel.
        await tx.executar("UPDATE auth_user SET username = ?, email = ? WHERE id = ?", [
          valores.usuario, valores.email ?? "", contaId,
        ]);
      } else {
        contaId = await contas.criarUsuario(tx, {
          username: valores.usuario, email: valores.email ?? "", senha: valores.senha, senhaHash: valores.senhaHash ?? null,
        });
      }
      await contas.definirGrupo(tx, contaId, valores.nivel || null);
    } else if (contaId) {
      // Tirou o usuario do formulario: a pessoa fica, o acesso sai.
      await contas.definirAtivo(tx, contaId, false);
      contaDesligada = contaId;
      contaId = null;
    }

    // `foto` fica de fora de proposito: o arquivo so vai para o disco no caminho
    // do crud (imagemPropria), e duplicar aquilo aqui seria uma segunda gravacao
    // de imagem para manter. A foto se poe no "Editar pessoa" da Equipe.
    const dados = {
      nome: valores.nome, area: valores.area, ativo: valores.ativo,
      lider: valores.lider ?? false, usuario: contaId,
    };
    let pessoaId = pessoa?.id;
    if (pessoa) await repositorio.atualizar(tx, "responsavel", pessoa.id, dados);
    else pessoaId = await repositorio.inserir(tx, "responsavel", dados);

    return { pessoaId, contaId, contaDesligada };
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
