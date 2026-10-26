// O push "ativo" do processo (integracoes/push.js), para o dominio avisar o celular
// sem cada gravacao precisar carregar o objeto: iniciar.js o define uma vez; o
// sino (notificacoes.js) e o chat (chat.js) chamam enviarPush. Sem push definido
// (ou sem chaves VAPID), nao faz nada — e nunca atrasa nem derruba uma gravacao.

let atual = null;

export function definirPush(push) {
  atual = push ?? null;
}

/** Fire-and-forget: a gravacao nao espera a entrega nem ve a falha dela. */
export function enviarPush(contas, dados) {
  if (!atual?.ativo) return;
  atual.enviar(contas, dados).catch(() => { /* ja registrado dentro */ });
}
