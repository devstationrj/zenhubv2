/* Local UI filters only: never fetch additional records or change authorization. */
(function(root){
 "use strict";
 const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").trim();
 function matches(row,{query="",kind="",scope=""}={}){
  const terms=norm(query).split(/\s+/).filter(Boolean),name=norm(row.name);
  return (!kind||row.kind===kind)&&(!scope||row.scope===scope)&&terms.every(t=>name.includes(t));
 }
 
function wireKebabs(doc){
 const root=doc.documentElement;
 if(!root||root.dataset.meetKebabsBound)return;
 root.dataset.meetKebabsBound="1";
 const selector="details[data-meet-kebab],details.meet-person-options,details.meet-more-menu";
 // Keep a single open row menu, reset the destructive disclosure on close.
 doc.addEventListener("toggle",e=>{
  const menu=e.target;if(!menu?.matches?.("details[data-meet-kebab]"))return;
  if(menu.open){for(const other of doc.querySelectorAll("details[data-meet-kebab][open]"))if(other!==menu)other.open=false;}
  else{const confirm=menu.querySelector(".meet-agenda-cancel");if(confirm)confirm.open=false;}
 },true);
 doc.addEventListener("click",e=>{
  const target=e.target;if(!target?.closest)return;
  for(const menu of doc.querySelectorAll(selector))if(menu.open&&!menu.contains(target)&&!target.closest("dialog[open]"))menu.open=false;
 });
 doc.addEventListener("keydown",e=>{
  if(e.key!=="Escape"||e.defaultPrevented)return;
  if(e.target?.closest?.("dialog[open]"))return;
  const menu=e.target?.closest?.(selector)||doc.querySelector("details[data-meet-kebab][open]");if(!menu?.open)return;
  menu.open=false;menu.querySelector("summary")?.focus();e.preventDefault();e.stopPropagation();
 },true);
}

 function init(doc){wireKebabs(doc);
  for(const area of doc.querySelectorAll("[data-meet-filter-root]")){
   const controls=area.querySelector("[data-meet-filter-controls]"),query=area.querySelector("[data-meet-filter-query]"),kind=area.querySelector("[data-meet-filter-kind]"),scope=area.querySelector("[data-meet-filter-scope]"),count=area.querySelector("[data-meet-filter-count]"),empty=area.querySelector("[data-meet-filter-empty]"),rows=[...area.querySelectorAll("[data-meet-filter-row]")],groups=[...area.querySelectorAll("[data-meet-filter-group]")];
   if(!controls||!query||!count||!empty)continue;
   function refresh(){
    const opts={query:query.value,kind:kind?.value||"",scope:scope?.value||""},active=!!(norm(opts.query)||opts.kind||opts.scope);
    let n=0;
    for(const row of rows){const show=matches(row.dataset,opts);row.hidden=!show;if(show)n++;}
    for(const group of groups)group.hidden=active&&!group.querySelector("[data-meet-filter-row]:not([hidden])");
    count.textContent=n+" de "+rows.length+" resultados";empty.hidden=!active||n>0;
   }
   query.addEventListener("input",refresh);kind?.addEventListener("change",refresh);scope?.addEventListener("change",refresh);
   for(const b of area.querySelectorAll("[data-meet-filter-reset]"))b.addEventListener("click",()=>{query.value="";if(kind)kind.value="";if(scope)scope.value="";refresh();query.focus();});
   controls.hidden=rows.length===0;refresh();
  }
  for(const form of doc.querySelectorAll("form[data-meet-confirm]"))form.addEventListener("submit",e=>{if(!root.confirm(form.dataset.meetConfirm))e.preventDefault();});
 }
 root.ZenMeetManagement=Object.freeze({matches,wireKebabs});
 if(root.document)init(root.document);
})(window);
