// Os enderecos do painel, num lugar so.
//
// Os templates nunca escrevem um endereco a mao: pedem pelo nome, com
// url("editar_demanda", 12). Se um endereco mudar, muda aqui e a tela inteira
// acompanha — e o servidor registra as rotas a partir da mesma tabela, entao
// nao ha como o link apontar para uma rota que nao existe.

export const ROTAS = {
  visao_geral: "/",

  agenda: "/agenda/",
  criar_item_agenda: "/agenda/nova/",
  editar_item_agenda: "/agenda/:pk/editar/",
  excluir_item_agenda: "/agenda/:pk/excluir/",
  item_agenda_detalhe: "/agenda/:pk/",
  mover_item_agenda: "/agenda/:pk/mover/",
  anexar_imagens_agenda: "/agenda/:pk/imagens/",
  capa_imagem_agenda: "/agenda/:pk/imagens/:anexo/capa/",
  excluir_imagem_agenda: "/agenda/:pk/imagens/:anexo/excluir/",

  demandas: "/demandas/",
  criar_demanda: "/demandas/nova/",
  demanda_detalhe: "/demandas/:pk/",
  editar_demanda: "/demandas/:pk/editar/",
  excluir_demanda: "/demandas/:pk/excluir/",
  mover_demanda: "/demandas/:pk/mover/",
  comentar_demanda: "/demandas/:pk/comentar/",
  anexar_imagens: "/demandas/:pk/imagens/",
  capa_imagem: "/demandas/:pk/imagens/:anexo/capa/",
  excluir_imagem: "/demandas/:pk/imagens/:anexo/excluir/",

  // Tres rotas servem os sete cadastros simples. :tipo e a chave de cadastros.js.
  criar_cadastro: "/cadastro/:tipo/novo/",
  editar_cadastro: "/cadastro/:tipo/:pk/editar/",
  excluir_cadastro: "/cadastro/:tipo/:pk/excluir/",

  projetos: "/projetos/",
  canais: "/canais/",
  metricas: "/metricas/",
  influenciadores: "/influenciadores/",
  perfis: "/perfis/",
  equipe: "/equipe/",
  conexoes: "/conexoes/",

  administracao: "/administracao/",
  criar_pessoa: "/administracao/nova/",
  editar_pessoa: "/administracao/:pk/editar/",
  trocar_senha: "/administracao/:pk/senha/",
  alternar_acesso: "/administracao/:pk/acesso/",

  entrar: "/contas/entrar/",
  sair: "/contas/sair/",
  senha_propria: "/contas/senha/",
  usuario_proprio: "/contas/usuario/",

  // Tempo real. O canal de eventos avisa que algo mudou; a tela entao pede de
  // novo a propria pagina com ?parcial=<bloco> e troca so aquele pedaco. Nao ha
  // rota de "pedaco" por tela: o pedaco sempre reflete os filtros da URL.
  eventos: "/eventos/",
  atualizar_canais: "/canais/atualizar/",

  midia: "/media/",
  estaticos: "/static/",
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
