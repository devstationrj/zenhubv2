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
