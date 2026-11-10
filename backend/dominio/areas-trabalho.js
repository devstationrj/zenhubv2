import { alcanceDaEquipe, filtroDeEquipe } from "./alcance-equipe.js";
import { agoraParaBanco } from "./tempo.js";

export async function equipesDasAreas(banco, usuario) {
  const f = filtroDeEquipe(await alcanceDaEquipe(banco, usuario), "id");
  return banco.consultar(`SELECT id, nome FROM core_equipe WHERE ${f.sql} ORDER BY nome`, f.parametros);
}

export async function listarAreas(banco, usuario) {
  const f = filtroDeEquipe(await alcanceDaEquipe(banco, usuario), "a.equipe_id");
  return banco.consultar(`SELECT a.*, e.nome AS equipe_nome, COALESCE(b.bases, 0) AS bases
    FROM core_areatrabalho a LEFT JOIN core_equipe e ON e.id = a.equipe_id
    LEFT JOIN (SELECT area_id, COUNT(*) AS bases FROM core_basearea GROUP BY area_id) b ON b.area_id = a.id
    WHERE ${f.sql} ORDER BY a.nome, a.id`, f.parametros);
}

export async function areaPorId(banco, usuario, id) {
  const f = filtroDeEquipe(await alcanceDaEquipe(banco, usuario), "a.equipe_id");
  return banco.um(`SELECT a.*, e.nome AS equipe_nome FROM core_areatrabalho a
    LEFT JOIN core_equipe e ON e.id = a.equipe_id WHERE a.id = ?${f.sql === "1=1" ? "" : ` AND ${f.sql}`}`, [id, ...f.parametros]);
}

/** Uma importação repetida é reconhecida pelo conteúdo, independentemente do nome do arquivo. */
export async function importarBase(banco, usuario, areaId, nome, planilha) {
  return banco.transacao(async (tx) => {
    // Serializa confirmações e exclusões da mesma área nos dois bancos.
    await tx.executar("UPDATE core_areatrabalho SET atualizado_em = atualizado_em WHERE id = ?", [areaId]);
    if (!(await areaPorId(tx, usuario, areaId))) return { inexistente: true };
    const anterior = await tx.um("SELECT id FROM core_basearea WHERE area_id = ? AND hash = ?", [areaId, planilha.hash]);
    if (anterior) return { repetida: anterior.id };
    const id = await tx.inserir("core_basearea", {
      area_id: areaId, nome, colunas: JSON.stringify(planilha.colunas), linhas: JSON.stringify(planilha.linhas),
      quantidade: planilha.linhas.length, hash: planilha.hash, criado_em: agoraParaBanco(),
    });
    return { id };
  });
}
