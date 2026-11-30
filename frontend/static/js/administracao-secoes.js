// Compatibilidade com favoritos e links antigos que apontam para âncoras.
(function(){
 const url=new URL(location.href);if(url.searchParams.has("secao"))return;
 const secoes={"#equipes":"equipes","#acessos-equipes":"permissoes","#paleta":"configuracoes","#pesquisa":"configuracoes"};
 const secao=secoes[url.hash];if(secao){url.searchParams.set("secao",secao);location.replace(url.href);}
})();