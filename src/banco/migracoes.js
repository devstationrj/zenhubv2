// Migracoes: mudancas no esquema, numeradas, aplicadas uma vez cada.
//
// O que ja foi aplicado fica na tabela `migracoes_node`. Rodar de novo e
// seguro — so o que falta e feito. Mexeu em coluna? Acrescente uma migracao
// nova no fim da lista; nunca edite uma que ja foi aplicada em algum lugar.

import { agoraParaBanco } from "../dominio/tempo.js";
import { ddlBase } from "./esquema.js";

// Os tres niveis de acesso. Sao dados do sistema, nao cadastro do dia a dia:
// nascem com o banco, nunca a mao.
export const GRUPOS = ["Administracao", "Marketing", "Diretoria"];

async function garantirGrupos(banco) {
  for (const nome of GRUPOS) {
    const existe = await banco.um("SELECT id FROM auth_group WHERE name = ?", [nome]);
    if (!existe) await banco.inserir("auth_group", { name: nome });
  }
}

export const MIGRACOES = [
  {
    id: "0001_base",
    descricao: "Tabelas do painel, contas, sessoes e os grupos de acesso.",
    async aplicar(tx) {
      await tx.executarDdl(ddlBase(tx.dialeto));
      await garantirGrupos(tx);
    },
  },
];

/** Aplica o que falta. Devolve os ids que rodaram agora. */
export async function migrar(banco) {
  const dataHora = banco.dialeto === "sqlite" ? "datetime" : "TIMESTAMP";
  await banco.executarDdl([
    `CREATE TABLE IF NOT EXISTS migracoes_node (
       id varchar(100) PRIMARY KEY,
       aplicada_em ${dataHora} NOT NULL)`,
  ]);

  const feitas = new Set((await banco.consultar("SELECT id FROM migracoes_node")).map((l) => l.id));
  const agora = [];
  for (const migracao of MIGRACOES) {
    if (feitas.has(migracao.id)) continue;
    await banco.transacao(async (tx) => {
      await migracao.aplicar(tx);
      await tx.executar("INSERT INTO migracoes_node (id, aplicada_em) VALUES (?, ?)", [
        migracao.id,
        agoraParaBanco(),
      ]);
    });
    agora.push(migracao.id);
  }
  return agora;
}
