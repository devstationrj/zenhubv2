// Migracoes: mudancas no esquema, numeradas, aplicadas uma vez cada.
//
// O que ja foi aplicado fica na tabela `migracoes_node`. Rodar de novo e
// seguro — so o que falta e feito. Mexeu em coluna? Acrescente uma migracao
// nova no fim da lista; nunca edite uma que ja foi aplicada em algum lugar.

import { agoraParaBanco } from "../dominio/tempo.js";
import {
  ddlAgendaCompartilhada, ddlAnexos, ddlAnexosDaAgenda, ddlBase, ddlBiografiaDaEquipe, ddlCapasDeProjeto, ddlEquipes,
  ddlFotoDaEquipe, ddlPedidosDeAcesso, ddlQuadros,
} from "./esquema.js";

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
  {
    id: "0002_anexos",
    descricao: "Varias imagens por demanda; a arte que ja existia vira o primeiro anexo (e continua de capa).",
    async aplicar(tx) {
      await tx.executarDdl(ddlAnexos(tx.dialeto));
      await tx.executar(
        `INSERT INTO core_anexo (demanda_id, arquivo, nome, criado_em, usuario_id)
         SELECT id, imagem, 'arte', atualizado_em, NULL FROM core_demanda WHERE imagem <> ''`,
      );
    },
  },
  {
    id: "0003_imagens_da_agenda",
    descricao: "Imagens no item da agenda, com capa no cartão — como na demanda.",
    async aplicar(tx) {
      await tx.executarDdl(ddlAnexosDaAgenda(tx.dialeto));
    },
  },
  {
    id: "0004_sem_21live_e_novelinhas",
    descricao: "A 21 Live e as novelinhas saíram da central: a tabela das novelinhas some, e o canal delas sai de onde estava.",
    async aplicar(tx) {
      const fora = ["21live", "novelinhas"];
      await tx.executar("DELETE FROM core_metrica WHERE canal IN (?, ?)", fora);
      await tx.executar("UPDATE core_demanda SET canal = '' WHERE canal IN (?, ?)", fora);
      await tx.executar("UPDATE core_itemagenda SET canal = '' WHERE canal IN (?, ?)", fora);
      await tx.executar("UPDATE core_influenciador SET rede = '' WHERE rede IN (?, ?)", fora);
      await tx.executar("UPDATE core_perfildiretor SET rede = '' WHERE rede IN (?, ?)", fora);
      await tx.executarDdl(["DROP TABLE IF EXISTS core_novelinha"]);
    },
  },
  {
    id: "0005_foto_e_lider_da_equipe",
    descricao: "A pessoa da equipe ganha foto, e uma delas pode ser marcada como líder (aparece no topo da tela Equipe).",
    async aplicar(tx) {
      await tx.executarDdl(ddlFotoDaEquipe(tx.dialeto));
    },
  },
  {
    id: "0006_biografia_da_equipe",
    descricao: "A pessoa da equipe ganha uma biografia curta, mostrada no cartão dela.",
    async aplicar(tx) {
      await tx.executarDdl(ddlBiografiaDaEquipe(tx.dialeto));
    },
  },
  {
    id: "0007_quadros_pessoais",
    descricao:
      "As Demandas recomeçam do zero como quadros pessoais (listas, cartões de demanda e de anotação, " +
      "compartilháveis). O quadro antigo do time, o histórico e as imagens das demandas saem. " +
      "Os arquivos antigos ficam em media/demandas/ e podem ser apagados à mão.",
    async aplicar(tx) {
      await tx.executarDdl(ddlQuadros(tx.dialeto));
    },
  },
  {
    id: "0008_pedidos_de_acesso",
    descricao: "Quem não tem conta pede acesso pelo e-mail na tela de entrar; quem administra aceita ou recusa na Administração.",
    async aplicar(tx) {
      await tx.executarDdl(ddlPedidosDeAcesso(tx.dialeto));
    },
  },
  {
    id: "0009_equipes_e_configuracao",
    descricao: "Equipes (setores com líder e membros, uma pessoa em várias) e a configuração do painel (abas em desenvolvimento).",
    async aplicar(tx) {
      await tx.executarDdl(ddlEquipes(tx.dialeto));
    },
  },
  {
    id: "0010_capas_de_projeto",
    descricao: "O cartão do projeto ganha capa, cor, borda e fonte do título; o arquivo ganha capa.",
    async aplicar(tx) {
      await tx.executarDdl(ddlCapasDeProjeto(tx.dialeto));
    },
  },
  {
    id: "0011_agenda_compartilhada",
    descricao: "O item da agenda diz quem o vê: todo mundo, só uma equipe ou só quem criou.",
    async aplicar(tx) {
      await tx.executarDdl(ddlAgendaCompartilhada(tx.dialeto));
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
