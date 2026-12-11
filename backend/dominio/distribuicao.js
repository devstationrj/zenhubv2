// 08.6 — distribuição assistida, somente no setor de destino.
const elegiveis=" FROM auth_user u JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE u.is_active=1 AND u.senha_provisoria=0 AND p.setor=? AND NOT EXISTS (SELECT 1 FROM core_insights_tv t WHERE t.usuario_id=u.id)";
export async function responsavelElegivel(banco,id,setor){
 return Boolean(await banco.um("SELECT u.id"+elegiveis+" AND u.id=?",[setor,id]));
}
export async function sugerirResponsaveis(banco,d,hoje){
 // Não revelar demandas de outros setores, nomes de solicitantes ou títulos.
 const membros=await banco.consultar("SELECT u.id,u.username"+elegiveis,[d.destino]);
 const cargas=await banco.consultar(
  "SELECT responsavel_id,COUNT(*) AS ativas,SUM(CASE WHEN prioridade='alta' THEN 1 ELSE 0 END) AS altas,SUM(CASE WHEN prazo IS NOT NULL AND prazo<? THEN 1 ELSE 0 END) AS vencidas,SUM(CASE prioridade WHEN 'alta' THEN 3 WHEN 'normal' THEN 2 ELSE 1 END + CASE WHEN prazo IS NOT NULL AND prazo<? THEN 1 ELSE 0 END) AS pontos FROM core_corp_demanda d WHERE destino=? AND id<>? AND responsavel_id IS NOT NULL AND estado IN ('recebida','execucao','dependencia','validacao') AND NOT EXISTS (SELECT 1 FROM core_corp_aprovacao ap WHERE ap.demanda_id=d.id AND ap.estado IN ('pendente','recusada')) GROUP BY responsavel_id",
  [hoje,hoje,d.destino,d.id]);
 const mapa=new Map(cargas.map(c=>[Number(c.responsavel_id),c]));
 return membros.map(m=>{
  const c=mapa.get(Number(m.id));
  return {...m,id:Number(m.id),ativas:Number(c?.ativas??0),altas:Number(c?.altas??0),vencidas:Number(c?.vencidas??0),pontos:Number(c?.pontos??0)};
 }).sort((a,b)=>a.pontos-b.pontos||a.ativas-b.ativas||a.id-b.id);
}
