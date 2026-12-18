// Os enderecos do painel, num lugar so.
//
// Os templates nunca escrevem um endereco a mao: pedem pelo nome, com
// url("editar_cartao", 12). Se um endereco mudar, muda aqui e a tela inteira
// acompanha — e o servidor registra as rotas a partir da mesma tabela, entao
// nao ha como o link apontar para uma rota que nao existe.

export const ROTAS = {
  zen_meu_dia: "/meu-dia/",
  onboarding: "/primeiros-passos/",
  zen_busca: "/busca/", 
  visao_geral: "/",
  preferencia_visao: "/visao/preferencia/",
  ordem_inicio: "/inicio/ordem/",


  agenda: "/agenda/",
  criar_item_agenda: "/agenda/nova/",
  editar_item_agenda: "/agenda/:pk/editar/",
  excluir_item_agenda: "/agenda/:pk/excluir/",
  item_agenda_detalhe: "/agenda/:pk/",
  mover_item_agenda: "/agenda/:pk/mover/",
  // Do botao direito da agenda (static/js/menu-agenda.js): duplicar e trocar o tipo.
  duplicar_item_agenda: "/agenda/:pk/duplicar/",
  tipo_item_agenda: "/agenda/:pk/tipo/",
  anexar_imagens_agenda: "/agenda/:pk/imagens/",
  capa_imagem_agenda: "/agenda/:pk/imagens/:anexo/capa/",
  excluir_imagem_agenda: "/agenda/:pk/imagens/:anexo/excluir/",

  // Demandas: os quadros de cada conta (dominio/quadros.js). As rotas fixas
  // ("novo", "listas", "cartoes") vem antes de "/demandas/:pk/" no app — senao
  // "novo" seria lido como o numero de um quadro.
  demandas: "/demandas/",
  ordenar_quadros: "/demandas/ordenar/",
  enviar_quadro_chat: "/demandas/:pk/enviar-chat/",
  lista_detalhe: "/demandas/listas/:pk/",
  enviar_lista_chat: "/demandas/listas/:pk/enviar-chat/",
  remover_membro_lista: "/demandas/listas/:pk/compartilhar/:conta/remover/",
  sair_da_lista: "/demandas/listas/:pk/sair/",
  importar_trello: "/demandas/importar/trello/",
  exportar_trello_original: "/demandas/:pk/trello-original/",
  midias_trello: "/demandas/:pk/trello-midias/",
  baixar_midia_trello: "/demandas/:pk/trello-midias/:anexo/",
  excluir_midia_trello: "/demandas/cartoes/:pk/arquivos-trello/:anexo/excluir/",
  criar_quadro: "/demandas/novo/",
  quadro: "/demandas/:pk/",
  editar_quadro: "/demandas/:pk/editar/",
  excluir_quadro: "/demandas/:pk/excluir/",
  // Do botao direito na lista de quadros (static/js/menu-quadro.js): trocar a cor.
  cor_quadro: "/demandas/:pk/cor/",
  compartilhar_quadro: "/demandas/:pk/compartilhar/",
  remover_membro: "/demandas/:pk/compartilhar/:conta/remover/",
  sair_do_quadro: "/demandas/:pk/sair/",
  criar_lista: "/demandas/:pk/listas/nova/",
  editar_lista: "/demandas/listas/:pk/editar/",
  excluir_lista: "/demandas/listas/:pk/excluir/",
  mover_lista: "/demandas/listas/:pk/mover/",
  arquivar_lista: "/demandas/listas/:pk/arquivar/",
  criar_cartao: "/demandas/cartoes/novo/",
  cartao_detalhe: "/demandas/cartoes/:pk/",
  editar_cartao: "/demandas/cartoes/:pk/editar/",
  excluir_cartao: "/demandas/cartoes/:pk/excluir/",
  mover_cartao: "/demandas/cartoes/:pk/mover/",
  concluir_cartao: "/demandas/cartoes/:pk/concluir/",
  comentar_cartao: "/demandas/cartoes/:pk/comentarios/",
  excluir_comentario_cartao: "/demandas/cartoes/:pk/comentarios/:item/excluir/",
  dependencia_cartao: "/demandas/cartoes/:pk/dependencias/",
  checklist_cartao: "/demandas/cartoes/:pk/checklist/",
  item_checklist_cartao: "/demandas/cartoes/:pk/checklist/:item/",
  excluir_item_cartao: "/demandas/cartoes/:pk/checklist/:item/excluir/",
  arquivar_cartao: "/demandas/cartoes/:pk/arquivar/",
  // Do botao direito do quadro (static/js/menu-quadro.js): trocar a cor e duplicar.
  cor_cartao: "/demandas/cartoes/:pk/cor/",
  duplicar_cartao: "/demandas/cartoes/:pk/duplicar/",
  enviar_cartao_chat: "/demandas/cartoes/:pk/enviar-chat/",
  atribuir_cartao: "/demandas/cartoes/:pk/responsavel/",
  anexar_imagens_cartao: "/demandas/cartoes/:pk/imagens/",
  capa_imagem_cartao: "/demandas/cartoes/:pk/imagens/:anexo/capa/",
  excluir_imagem_cartao: "/demandas/cartoes/:pk/imagens/:anexo/excluir/",

  // Tres rotas servem os cinco cadastros simples. :tipo e a chave de cadastros.js.
  criar_cadastro: "/cadastro/:tipo/novo/",
  editar_cadastro: "/cadastro/:tipo/:pk/editar/",
  excluir_cadastro: "/cadastro/:tipo/:pk/excluir/",

  projetos: "/projetos/",
  projeto: "/projetos/:pk/",
  projeto_pauta: "/projetos/:pk/pauta/",
  projeto_fluxo: "/projetos/:pk/fluxo/",
  arquivos: "/arquivos/",
  baixar_arquivo: "/arquivos/:pk/baixar/",
  // A esteira funciona dentro de Projetos (visoes/esteira.js): kanban, pauta e
  // etapas. As tres listas antigas redirecionam para Projetos; links de
  // trabalhos e acoes continuam validos. "novo" vem antes de "/esteira/:pk/".
  esteira: "/esteira/",
  pauta: "/pauta/",
  fluxo: "/fluxo/",
  criar_trabalho: "/esteira/novo/",
  trabalho_detalhe: "/esteira/:pk/",
  editar_trabalho: "/esteira/:pk/editar/",
  excluir_trabalho: "/esteira/:pk/excluir/",
  mover_trabalho: "/esteira/:pk/mover/",
  aprovar_trabalho: "/esteira/:pk/aprovacao/",
  criar_etapa: "/fluxo/etapas/nova/",
  editar_etapa: "/fluxo/etapas/:pk/editar/",
  excluir_etapa: "/fluxo/etapas/:pk/excluir/",
  mover_etapa: "/fluxo/etapas/:pk/mover/",
  // O Mural (visoes/mural.js): avisos para toda a empresa ou para uma equipe.
  mural: "/mural/",
  criar_aviso: "/mural/novo/",
  ver_aviso: "/mural/:pk/",
  editar_aviso: "/mural/:pk/editar/",
  excluir_aviso: "/mural/:pk/excluir/",
  fixar_aviso: "/mural/:pk/fixar/",
  // O Chat (visoes/chat.js). "com" vem antes de "/chat/:pk/".
  chat: "/chat/",
  conversar_com: "/chat/com/:conta/",
  compartilhaveis: "/chat/compartilhaveis/",
  contatos_do_chat: "/chat/contatos/",
  reagir_mensagem: "/chat/mensagens/:pk/reagir/",
  apagar_mensagem: "/chat/mensagens/:pk/apagar/",
  // Grupos (dominio/grupos.js): as rotas fixas vem antes de "/chat/:pk/".
  criar_grupo: "/chat/grupos/novo/",
  arquivados: "/chat/arquivados/",
  perfil_no_chat: "/chat/pessoas/:conta/",
  fixar_conversa: "/chat/:pk/fixar/",
  arquivar_conversa: "/chat/:pk/arquivar/",
  conversa: "/chat/:pk/",
  membros_do_grupo: "/chat/:pk/membros/",
  adicionar_membros_do_grupo: "/chat/:pk/membros/adicionar/",
  remover_membro_do_grupo: "/chat/:pk/membros/:pessoa/remover/",
  renomear_grupo: "/chat/:pk/renomear/",
  encerrar_grupo: "/chat/:pk/encerrar/",
  sair_do_grupo: "/chat/:pk/sair/",
  enviar_mensagem: "/chat/:pk/enviar/",
  digitando_no_chat: "/chat/:pk/digitando/",
  apagar_conversa: "/chat/:pk/apagar/",
  anexar_no_chat: "/chat/:pk/anexar/",
  compartilhar_no_chat: "/chat/:pk/compartilhar/",
  // O sino (visoes/notificacoes.js): a pagina, o bloco do topo e os atalhos.
  notificacoes: "/notificacoes/",
  preferencias_notificacoes: "/notificacoes/preferencias/",
  adiar_notificacao: "/notificacoes/:pk/adiar/",
  ler_notificacoes: "/notificacoes/ler-todas/",
  // Avisos no celular (visoes/push.js): a chave publica, inscrever/soltar este aparelho.
  push_chave: "/push/chave/",
  push_inscrever: "/push/inscrever/",
  push_sair: "/push/sair/",
  // O service worker precisa morar na raiz para valer para o site inteiro.
  service_worker: "/sw.js",
  manifesto: "/manifest.webmanifest",
  abrir_notificacao: "/notificacoes/:pk/abrir/",
  balao_do_chat: "/chat/balao/",
  canais: "/canais/",
  marketing: "/marketing/",
  metricas: "/metricas/",
  influenciadores: "/influenciadores/",
  perfis: "/perfis/",
  equipe: "/equipe/",
  mover_pessoa_equipe: "/equipe/mover/",
  mover_equipe: "/equipe/mover-equipe/",
  org_nova: "/equipe/estrutura/nova/",
  org_editar: "/equipe/estrutura/:pk/editar/",
  org_mover_equipe: "/equipe/estrutura/:pk/mover/",
  org_mover_pessoa: "/equipe/estrutura/pessoas/:pk/mover/",
  org_excluir: "/equipe/estrutura/:pk/excluir/",
  org_identidade: "/equipe/estrutura/identidade/",
  org_permissoes: "/equipe/estrutura/permissoes/",
  conexoes: "/conexoes/",

  corporativo: "/trabalho/",
  corp_nova: "/trabalho/nova/",
  corp_detalhe: "/trabalho/:pk/",
  corp_atualizar: "/trabalho/:pk/atualizar/",
  corp_insights: "/insights/",
  chamados: "/chamados/",
  chamados_fila: "/chamados/fila/",
  chamado_fila_detalhe: "/chamados/fila/:pk/",
  criar_chamado: "/chamados/novo/",
  chamado_detalhe: "/chamados/:pk/",
  chamado_atualizar: "/chamados/:pk/atualizar/",
  chamado_mensagem: "/chamados/:pk/mensagem/",
  chamado_conhecimento: "/chamados/:pk/conhecimento/",
  chamados_permissoes: "/chamados/permissoes/",
  administracao: "/administracao/",
  acesso_efetivo: "/administracao/acesso-efetivo/",
  auditoria_corporativa: "/administracao/auditoria/",
  retencao_dados: "/administracao/retencao/",
  automacoes: "/administracao/automacoes/",
  automacoes_auditoria: "/administracao/automacoes/auditoria/",
  automacao_criar: "/administracao/automacoes/criar/",
  recorrencia_criar: "/administracao/automacoes/recorrencias/criar/",
  recorrencia_pausar: "/administracao/automacoes/recorrencias/:pk/pausar/",
  automacao_simular: "/administracao/automacoes/:pk/simular/",
  automacao_arquivar: "/administracao/automacoes/:pk/arquivar/",
  criar_pessoa: "/administracao/nova/",
  editar_pessoa: "/administracao/:pk/editar/",
  foto_pessoa: "/administracao/:pk/foto/",
  trocar_senha: "/administracao/:pk/senha/",
  alternar_acesso: "/administracao/:pk/acesso/",
  revogar_acessos: "/administracao/:pk/revogar-acessos/",
  excluir_pessoa: "/administracao/:pk/excluir/",
  // Pedidos de acesso (quem pediu pela tela de entrar): aceitar vira pessoa + conta.
  aceitar_pedido: "/administracao/pedidos/:pk/aceitar/",
  recusar_pedido: "/administracao/pedidos/:pk/recusar/",
  // Equipes (setores com lider e membros) e as abas em desenvolvimento.
  criar_equipe: "/administracao/equipes/nova/",
  editar_equipe: "/administracao/equipes/:pk/editar/",
  abas_equipe: "/administracao/equipes/:pk/abas/",
  excluir_equipe: "/administracao/equipes/:pk/excluir/",
  liberar_aba: "/administracao/abas/:aba/",

  entrar: "/contas/entrar/",
  // Quem ja entrou neste navegador: a foto na tela de entrar e o "esquecer".
  foto_lembrada: "/contas/entrar/foto/:pk/",
  esquecer_conta: "/contas/entrar/esquecer/",
  // Entrar sem senha, com o passe de 24 horas de quem ja digitou a senha neste navegador.
  entrar_direto: "/contas/entrar/direto/",
  pedir_acesso: "/contas/pedir-acesso/",
  // Pesquisa anônima: a página é pública (sem login); o painel é só de quem administra.
  pesquisa: "/pesquisa/",
  pesquisa_resultados: "/pesquisa/resultados/",
  pesquisa_csv: "/pesquisa/resultados/dados.csv",
  pesquisa_visibilidade: "/administracao/pesquisa/",
  sair: "/contas/sair/",
  senha_propria: "/contas/senha/",
  usuario_proprio: "/contas/usuario/",
  perfil_proprio: "/contas/perfil/",
  privacidade_propria: "/contas/privacidade/",

  // Tempo real. O canal de eventos avisa que algo mudou; a tela entao pede de
  // novo a propria pagina com ?parcial=<bloco> e troca so aquele pedaco. Nao ha
  // rota de "pedaco" por tela: o pedaco sempre reflete os filtros da URL.
  eventos: "/eventos/",
  atualizar_canais: "/canais/atualizar/",

  midia: "/media/",
  // Ajustar o enquadramento de uma imagem personalizada (visoes/ajuste-imagem.js).
  ajustar_imagem: "/imagens/ajustar/",
  estaticos: "/static/",
  // Para a hospedagem saber que o painel esta de pe (responde antes de qualquer checagem).
  saude: "/saude/",
};

/** Monta o endereco de uma rota: url("editar_cadastro", "projeto", 3) -> /cadastro/projeto/3/editar/ */
export function url(nome, ...argumentos) {
  const modelo = ROTAS[nome];
  if (modelo === undefined) throw new Error(`rota desconhecida: ${nome}`);
  let i = 0;
  return modelo.replace(/:[a-z]+/g, () => {
    if (i >= argumentos.length) throw new Error(`faltou argumento para a rota ${nome}`);
    return encodeURIComponent(String(argumentos[i++]));
  });
}

/** So caminhos deste mesmo site: "/x", nunca "//outro.com", "http://..." ou "javascript:". */
export function caminhoSeguro(alvo, padrao = "/") {
  if (typeof alvo !== "string" || alvo.length > 2000) return padrao;
  if (!alvo.startsWith("/") || alvo.startsWith("//") || alvo.includes("\\")) return padrao;
  if (/[\u0000-\u001f\u007f]/.test(alvo)) return padrao;
  return alvo;
}
