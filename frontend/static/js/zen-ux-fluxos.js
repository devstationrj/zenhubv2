/* Filtros locais: somente registros já autorizados e renderizados pelo servidor. */
(() => {
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const terms=value=>normalize(value).trim().split(/\s+/).filter(Boolean);
  function filter(root){
    const input=root.querySelector('[data-zen-filter]');
    if(!input)return;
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
    if(status)status.textContent=q.length?shown+' de '+rows.length+' resultados':rows.length+' registros disponíveis';
    const empty=root.querySelector('[data-zen-filter-empty]');
    if(empty)empty.hidden=!q.length||shown!==0;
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
  document.addEventListener('vivo:depois',setup,true);
  const forms=[...document.querySelectorAll('form[data-zen-dirty]')];
  const snapshot=form=>JSON.stringify([...new FormData(form)].filter(([key])=>key!=='_csrf'));
  const initial=new Map(forms.map(form=>[form,snapshot(form)]));
  for(const form of forms){
    form.addEventListener('submit',()=>{initial.set(form,snapshot(form));});
    form.addEventListener('input',()=>{
      const status=form.querySelector('[data-zen-dirty-status]');
      if(status)status.textContent=snapshot(form)!==initial.get(form)?'Alterações não enviadas':'';
    });
  }
  window.addEventListener('beforeunload',event=>{
    if(forms.some(form=>snapshot(form)!==initial.get(form))){event.preventDefault();event.returnValue='';}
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
