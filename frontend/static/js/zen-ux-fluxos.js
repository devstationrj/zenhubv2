/* Filtros locais: somente registros já autorizados e renderizados pelo servidor. */
(() => {
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const terms=value=>normalize(value).trim().split(/\s+/).filter(Boolean);
  function filter(root){
    const input=root.querySelector('[data-zen-filter]');
    if(!input)return;
    const tools=input.closest('.zen-filter-tools');
    let clear=tools?.querySelector('[data-zen-filter-clear]');
    if(tools&&!clear){
      clear=document.createElement('button');clear.type='button';clear.className='btn ghost';
      clear.dataset.zenFilterClear='1';clear.textContent='Limpar';clear.setAttribute('aria-label','Limpar busca');
      clear.hidden=true;input.after(clear);
    }
    if(clear)clear.hidden=!input.value;
    const q=terms(input.value);
    const rows=[...root.querySelectorAll('[data-zen-filter-row]')];
    let shown=0;
    for(const row of rows){
      const text=normalize(row.textContent+' '+(row.dataset.zenFilterRow||''));
      const match=q.every(t=>text.includes(t));
      row.classList.toggle('zen-filter-hidden',!match);
      if(match)shown++;
    }
    for(const group of root.querySelectorAll('[data-zen-filter-group]')){
      group.classList.toggle('zen-filter-hidden',q.length>0&&!group.querySelector('[data-zen-filter-row]:not(.zen-filter-hidden)'));
    }
    const status=root.querySelector('[data-zen-filter-count]');
    const count=q.length?shown+' de '+rows.length+' resultados':rows.length+' registros disponíveis';
    if(status&&status.textContent!==count)status.textContent=count;
    const empty=root.querySelector('[data-zen-filter-empty]');
    if(empty)empty.hidden=!q.length||shown!==0;
    const placeholder=root.querySelector('[data-zen-empty-unfiltered]');
    if(placeholder)placeholder.hidden=q.length>0;
  }
  const setup=()=>document.querySelectorAll('[data-zen-filter-root]').forEach(filter);
  document.addEventListener('input',event=>{
    const input=event.target;
    if(input.matches('[data-zen-filter]'))filter(input.closest('[data-zen-filter-root]'));
    if(input.matches('[data-zen-length]')) {
      const output=input.parentElement.querySelector('[data-zen-length-count]');
      if(output)output.textContent=input.value.length+' / '+input.maxLength+' caracteres';
    }
  });
  document.addEventListener('click',event=>{
    const clear=event.target.closest?.('[data-zen-filter-clear]');
    if(!clear)return;
    const input=clear.closest('[data-zen-filter-root]')?.querySelector('[data-zen-filter]');
    if(!input)return;
    input.value='';input.focus();input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  document.addEventListener('vivo:depois',setup,true);
  const initial=new WeakMap();
  const snapshot=form=>JSON.stringify([...new FormData(form)].filter(([key])=>key!=='_csrf').map(([k,v])=>[k,v instanceof File?[v.name,v.size,v.lastModified]:v]));
  const forms=()=>[...document.querySelectorAll('form[data-zen-dirty]')];
  const register=()=>{for(const form of forms())if(!initial.has(form))initial.set(form,snapshot(form));};
  function changed(event){
    const form=event.target.closest?.('form[data-zen-dirty]');if(!form)return;
    const status=form.querySelector('[data-zen-dirty-status]');
    if(status&&initial.has(form))status.textContent=snapshot(form)!==initial.get(form)?'Alterações não enviadas':'';
  }
  document.addEventListener('input',changed);
  document.addEventListener('change',changed);
  document.addEventListener('submit',event=>{const form=event.target;if(form.matches?.('form[data-zen-dirty]')){initial.set(form,snapshot(form));const status=form.querySelector('[data-zen-dirty-status]');if(status)status.textContent='';}});
  register();
  const observer=new MutationObserver(records=>{if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('form[data-zen-dirty]')||n.querySelector?.('form[data-zen-dirty]')))))register();});
  observer.observe(document.body,{childList:true,subtree:true});
  window.addEventListener('beforeunload',event=>{
    if(forms().some(form=>initial.has(form)&&snapshot(form)!==initial.get(form))){event.preventDefault();event.returnValue='';}
  });
  setup();
})();

/* Compartilhar somente o endereço interno; o destino mantém sua autorização. */
document.addEventListener('click',async event=>{
  const btn=event.target.closest?.('[data-zen-copy-ref]');if(!btn)return;
  const u=new URL(btn.dataset.zenCopyRef,location.origin);
  if(u.origin!==location.origin||!/^\/(?:arquivos\/\d+\/baixar|esteira\/\d+)\/$/.test(u.pathname))return;
  const original=btn.textContent;
  try{await navigator.clipboard.writeText(u.href);btn.textContent='Link copiado';setTimeout(()=>{btn.textContent=original;},1800);}
  catch{window.prompt('Copie o link interno. O destinatário precisa ter acesso ao registro.',u.href);}
});
