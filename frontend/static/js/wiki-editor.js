import {renderWikiMarkdown} from "./wiki-markdown.js";
for(const root of document.querySelectorAll("[data-wiki-editor]")){
 const input=root.querySelector("textarea"),preview=root.querySelector("[data-wiki-preview]"),toggle=root.querySelector("[data-wiki-toggle]"),toolbar=root.querySelector("[data-wiki-toolbar]");
 let start=0,end=0;const remember=()=>{start=input.selectionStart;end=input.selectionEnd;};
 for(const event of ["select","keyup","click","input","blur"])input.addEventListener(event,remember);
 const commands={h1:["# ","","Título"],h2:["## ","","Subtítulo"],h3:["### ","","Seção"],bold:["**","**","texto"],italic:["*","*","texto"],strike:["~~","~~","texto"],ul:["- ","","Item"],ol:["1. ","","Item"],check:["- [ ] ","","Tarefa"],link:["[","](https://exemplo.com)","texto do link"],quote:["> ","","Citação"],code:["\x60","\x60","código"],block:["\x60\x60\x60\n","\n\x60\x60\x60","código"],table:["","","| Coluna 1 | Coluna 2 |\n| --- | --- |\n| Valor | Valor |"],hr:["","","---"]};
 const blocks=new Set(["h1","h2","h3","ul","ol","check","quote","block","table","hr"]);
 const render=()=>{preview.innerHTML=renderWikiMarkdown(input.value);};
 toolbar.addEventListener("click",e=>{
  const button=e.target.closest("[data-wiki-format]");if(!button)return;
  const key=button.dataset.wikiFormat,cmd=commands[key];if(!cmd)return;
  const [before,after,fallback]=cmd,selected=input.value.slice(start,end)||fallback;
  const lead=blocks.has(key)&&start>0&&input.value[start-1]!=="\n"?"\n":"",tail=blocks.has(key)&&input.value[end]!=="\n"?"\n":"",inserted=lead+before+selected+after+tail;
  if(input.value.length-(end-start)+inserted.length>input.maxLength)return;
  const at=start+lead.length+before.length;input.setRangeText(inserted,start,end,"end");input.focus();input.setSelectionRange(at,at+selected.length);remember();if(!preview.hidden)render();
 });
 toggle.addEventListener("click",()=>{preview.hidden=!preview.hidden;toggle.setAttribute("aria-expanded",String(!preview.hidden));if(!preview.hidden)render();});
 input.addEventListener("input",()=>{if(!preview.hidden)render();});
}

for(const root of document.querySelectorAll("[data-wiki-modelos]")){
 const form=root.closest("form"),select=root.querySelector("[data-wiki-modelo]"),input=form?.querySelector("[data-wiki-editor] textarea");
 root.querySelector("[data-wiki-aplicar]")?.addEventListener("click",()=>{
  const modelo=[...root.querySelectorAll("[data-wiki-modelo-texto]")].find(el=>el.dataset.wikiModeloTexto===select.value);
  if(!modelo||!input)return;
  if(input.value.trim()&&!window.confirm("Substituir o conteúdo atual pelo modelo escolhido?"))return;
  input.value=modelo.value;input.dispatchEvent(new Event("input",{bubbles:true}));input.focus();
 });
}
