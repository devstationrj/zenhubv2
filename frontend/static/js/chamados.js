// Os atalhos da visão geral selecionam o tipo sem adicionar scripts inline.
const tipo=document.querySelector('form .ti-escolha input[name="tipo"]');
if(tipo){
  const valor=location.hash==="#incidente"?"incidente":"solicitacao";
  const selecionado=document.querySelector('input[name="tipo"][value="'+valor+'"]');
  if(selecionado)selecionado.checked=true;
}
