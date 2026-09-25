// Pessoa da equipe e conta de acesso: as duas nascem e mudam juntas.
//
// Ate aqui, por um colega no painel dava tres passos em dois lugares: criar o
// usuario, por no grupo e criar a pessoa na Equipe. Aqui e uma transacao so — se
// qualquer parte falhar, nenhuma vale.

import * as contas from "./contas.js";
import * as repositorio from "./repositorio.js";

/**
 * Grava a pessoa e, se ela entra no painel, a conta e o nivel.
 *
 * @param {object} banco
 * @param {object} valores  { nome, area, ativo, usuario, email, senha?, nivel }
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
          username: valores.usuario, email: valores.email ?? "", senha: valores.senha,
        });
      }
      await contas.definirGrupo(tx, contaId, valores.nivel || null);
    } else if (contaId) {
      // Tirou o usuario do formulario: a pessoa fica, o acesso sai.
      await contas.definirAtivo(tx, contaId, false);
      contaDesligada = contaId;
      contaId = null;
    }

    const dados = { nome: valores.nome, area: valores.area, ativo: valores.ativo, usuario: contaId };
    let pessoaId = pessoa?.id;
    if (pessoa) await repositorio.atualizar(tx, "responsavel", pessoa.id, dados);
    else pessoaId = await repositorio.inserir(tx, "responsavel", dados);

    return { pessoaId, contaId, contaDesligada };
  });
}
