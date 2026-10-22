// Cada projeto tem etapas independentes. As etapas sem projeto sao apenas o
// modelo legado; nunca sao exibidas como uma esteira de trabalho separada.
import { agoraParaBanco } from "./tempo.js";

const INICIAIS = [
  ["Pedido", "azul", false], ["Roteiro", "roxo", false], ["Produção", "laranja", false],
  ["Revisão", "ciano", false], ["Aprovação", "rosa", false], ["Publicado", "verde", true],
];

export async function iniciarEsteiraDoProjeto(banco, projetoId) {
  for (const [posicao, [nome, cor, entregue]] of INICIAIS.entries()) {
    await banco.inserir("core_etapa", { projeto_id: projetoId, nome, cor, entregue: Number(entregue), descricao: "", posicao, equipe_id: null, atualizado_em: agoraParaBanco() });
  }
}

/** Migra os trabalhos antigos, mantendo seus ids, textos, equipes e aprovacoes. */
export async function separarEsteirasExistentes(tx) {
  const modelos = await tx.consultar("SELECT * FROM core_etapa WHERE projeto_id IS NULL ORDER BY posicao, id");
  const semProjeto = Number((await tx.um("SELECT COUNT(*) AS n FROM core_trabalho WHERE projeto_id IS NULL")).n);
  if (semProjeto) {
    const agora = agoraParaBanco();
    const id = await tx.inserir("core_projeto", { nome: "Operação geral", descricao: "Trabalhos que estavam na esteira antes da organização por projeto.", status: "andamento", responsavel_id: null, prazo: null, progresso: 0, pasta: "", capa: "", cor: "azul", borda: "fina", fonte: "padrao", criado_em: agora, atualizado_em: agora });
    await tx.executar("UPDATE core_trabalho SET projeto_id = ? WHERE projeto_id IS NULL", [id]);
  }
  for (const projeto of await tx.consultar("SELECT id FROM core_projeto ORDER BY id")) {
    for (const e of modelos) {
      const id = await tx.inserir("core_etapa", { projeto_id: projeto.id, nome: e.nome, descricao: e.descricao, cor: e.cor, posicao: e.posicao, entregue: e.entregue, equipe_id: e.equipe_id, atualizado_em: e.atualizado_em });
      await tx.executar("UPDATE core_trabalho SET etapa_id = ? WHERE projeto_id = ? AND etapa_id = ?", [id, projeto.id, e.id]);
    }
  }
}
