// O log operacional identifica a conta pela chave do servidor, sem conteúdo pessoal.
export function registrarAuditoria(registrar, categoria, evento, usuarioId = null, alvoId = null) {
  const id = (valor) => Number.isSafeInteger(valor) && valor > 0 ? valor : null;
  registrar.log(`[${categoria}] ${JSON.stringify({ evento, usuario_id: id(usuarioId), alvo_id: id(alvoId) })}`);
}

// Mensagens, stacks e URLs podem conter SQL, textos privados, buscas ou tokens.
export function registrarErroWeb(registrar, req) {
  registrar.error(`[erro] ${JSON.stringify({
    evento: "falha_requisicao",
    usuario_id: Number.isSafeInteger(req.usuario?.id) ? req.usuario.id : null,
    metodo: req.method,
    rota: typeof req.route?.path === "string" ? req.route.path : null,
  })}`);
}

const categorias=new Set(["acesso","administracao","chamados","auditoria"]);
const identificador=v=>Number.isSafeInteger(Number(v))&&Number(v)>0?Number(v):null;
// Persiste metadados mínimos; falhas de armazenamento são sinalizadas no log,
// sem expor detalhes de banco nem transformar uma ação já efetivada em erro HTTP.
export async function registrarAuditoriaPersistente(banco,registrar,categoria,evento,usuarioId=null,alvoId=null){
  if(!categorias.has(categoria)||typeof evento!=="string"||!/^[a-z_]{1,80}$/.test(evento))return;
  const usuario=identificador(usuarioId),alvo=identificador(alvoId);
  registrarAuditoria(registrar,categoria,evento,usuario,alvo);
  // Tentativas anônimas permanecem no log operacional, evitando gravação ilimitada por robôs.
  if(usuario===null)return;
  try{
    await banco.inserir("core_auditoria",{categoria,evento,usuario_id:usuario,alvo_id:alvo,criado_em:new Date().toISOString()});
  }catch{
    registrar.error("[auditoria] falha_persistencia");
  }
}
export async function consultarAuditoria(banco,categoria,antes){
  if(categoria&&!categorias.has(categoria))return null;
  if(antes!==undefined&&(!/^\d{1,10}$/.test(antes)||Number(antes)<=0))return null;
  const filtros=[],args=[];
  if(categoria){filtros.push("categoria = ?");args.push(categoria);}
  if(antes!==undefined){filtros.push("id < ?");args.push(Number(antes));}
  const rows=await banco.consultar("SELECT id,categoria,evento,usuario_id,alvo_id,criado_em FROM core_auditoria"+(filtros.length?" WHERE "+filtros.join(" AND "):"")+" ORDER BY id DESC LIMIT 51",args);
  return {registros:rows.slice(0,50),proximo:rows.length>50?rows[49].id:null};
}
