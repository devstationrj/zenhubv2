/* Zen UX: atalhos locais e consulta explícita de registros autorizados, sem persistência dos resultados. */
(() => {
  const dialog=document.querySelector('[data-zen-command]');
  const trigger=document.querySelector('[data-zen-command-open]');
  if(!dialog||!trigger||typeof dialog.showModal!=='function')return;
  const account=document.querySelector('meta[name="usuario-id"]')?.content;
  if(!account)return;
  const key='zen-ux-v2:'+account;
  let prefs={favorites:[],density:'comfortable'};
  try{const stored=JSON.parse(localStorage.getItem(key)||'null');if(stored&&Array.isArray(stored.favorites))prefs={favorites:stored.favorites.filter(x=>typeof x==='string'),density:stored.density==='compact'?'compact':'comfortable'};}catch{/* armazenamento indisponível */}
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(prefs));}catch{/* preferência apenas na sessão */}};
  const input=dialog.querySelector('[data-zen-query]'),list=dialog.querySelector('[data-zen-results]'),empty=dialog.querySelector('[data-zen-empty]'),density=dialog.querySelector('[data-zen-density]');
  const favorites=document.querySelector('[data-zen-favorites]'),favList=favorites?.querySelector('[data-zen-favorite-items]');
  const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const entries=new Map();
  for(const a of document.querySelectorAll('.navtopo-abas .aba[href], .zen-conta-menu a.aba[href], [data-zen-action][href], [data-abrir-chamado][href]')){
    const url=new URL(a.href,location.href);if(url.origin!==location.origin)continue;
    const href=url.pathname+url.search;
    const label=a.dataset.zenLabel||a.querySelector('span')?.textContent?.trim()||a.getAttribute('aria-label')||a.title||a.textContent.trim();
    if(!label||entries.has(href))continue;
    entries.set(href,{href,label,group:a.closest('[data-shell-group]')?.dataset.shellGroup||a.closest('[aria-label].aba-grupo')?.getAttribute('aria-label')||'Ações',source:a});
  }
  function syncFavorites(){
    if(!favorites||!favList)return;
    favList.replaceChildren();
    for(const href of prefs.favorites){
      const item=entries.get(href);if(!item)continue;
      const a=document.createElement('a');a.className='aba';a.href=href;a.title=item.label;
      const icon=item.source.querySelector('svg')?.cloneNode(true);if(icon)a.append(icon);
      const span=document.createElement('span');span.textContent=item.label;a.append(span);
      if(item.source.getAttribute('aria-current')==='page')a.setAttribute('aria-current','page');
      favList.append(a);
    }
    favorites.hidden=!favList.children.length;
  }
  const recordButton=dialog.querySelector('[data-zen-record-search]'),recordStatus=dialog.querySelector('[data-zen-record-status]'),recordResults=dialog.querySelector('[data-zen-record-results]');
  let recordRequest=null;
  function clearRecords(){
    recordRequest?.abort();recordRequest=null;
    recordResults.replaceChildren();recordResults.hidden=true;recordStatus.hidden=true;recordStatus.textContent='';
    recordButton.disabled=input.value.trim().length<2;
  }
  async function searchRecords(){
    const term=input.value.trim().slice(0,100);if(term.length<2)return;
    clearRecords();const controller=new AbortController();recordRequest=controller;
    recordButton.disabled=true;recordStatus.hidden=false;recordStatus.textContent='Consultando registros…';
    try{
      const link=dialog.querySelector('[data-zen-search-link]'),u=new URL(link.href,location.href);
      u.searchParams.set('q',term);u.searchParams.set('formato','json');
      const r=await fetch(u,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json','X-Requested-With':'fetch'},signal:controller.signal});
      if(!r.ok)throw Error('Busca indisponível');
      const data=await r.json();if(recordRequest!==controller||!dialog.open)return;
      let count=0;
      for(const g of data.grupos||[])for(const row of g.itens||[]){
        if(count>=15)break;
        const li=document.createElement('li'),label=document.createElement(row.href?'a':'span'),name=document.createElement('span'),detail=document.createElement('small');
        if(row.href){const dest=new URL(row.href,location.href);if(dest.origin!==location.origin)continue;label.href=dest.pathname+dest.search;}
        name.textContent=row.titulo;detail.textContent=g.nome+' · '+row.detalhe;label.append(name,detail);li.append(label);recordResults.append(li);count++;
      }
      recordResults.hidden=count===0;recordStatus.textContent=count?count+' resultado(s) na consulta rápida. Veja a busca completa para filtrar.':'Nenhum registro autorizado encontrado.';
    }catch{if(recordRequest===controller){recordStatus.textContent='Não foi possível consultar. Tente a busca completa.';}}
    finally{if(recordRequest===controller){recordRequest=null;recordButton.disabled=input.value.trim().length<2;}}
  }
  recordButton.addEventListener('click',searchRecords);
  function render(){
    const q=normalize(input.value.trim());
    const link=dialog.querySelector("[data-zen-search-link]");
    if(link){const destino=new URL(link.href,location.href);destino.searchParams.set("q",input.value.trim());link.href=destino.pathname+destino.search;}
    list.replaceChildren();
    const rows=[...entries.values()].filter(x=>normalize(x.label+' '+x.group).includes(q)).sort((a,b)=>Number(prefs.favorites.includes(b.href))-Number(prefs.favorites.includes(a.href)));
    for(const item of rows){
      const li=document.createElement('li'),a=document.createElement('a'),name=document.createElement('span'),group=document.createElement('small'),star=document.createElement('button');
      a.href=item.href;name.textContent=item.label;group.textContent=item.group;a.append(name,group);
      star.type='button';star.className='zen-favorite';const active=prefs.favorites.includes(item.href);star.textContent=active?'★':'☆';star.setAttribute('aria-pressed',String(active));star.setAttribute('aria-label',(active?'Remover favorito: ':'Favoritar: ')+item.label);
      star.addEventListener('click',()=>{prefs.favorites=active?prefs.favorites.filter(x=>x!==item.href):[...prefs.favorites,item.href];save();syncFavorites();render();const replacement=[...list.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')?.endsWith(': '+item.label));replacement?.focus();});
      li.append(a,star);list.append(li);
    }
    empty.hidden=rows.length!==0;
  }
  function applyDensity(){document.documentElement.dataset.zenDensity=prefs.density;if(density)density.value=prefs.density;}
  function open(){if(dialog.open)return;document.querySelector('[data-conta-topo]')?.removeAttribute('open');input.value='';clearRecords();render();dialog.showModal();input.focus();}
  trigger.addEventListener('click',open);
  dialog.querySelector('[data-zen-command-close]').addEventListener('click',()=>dialog.close());
  input.addEventListener('input',()=>{clearRecords();render();});
  input.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();list.querySelector('a')?.focus();}if(e.key==='Enter'){const first=list.querySelector('a');if(first){e.preventDefault();first.click();}else if(input.value.trim().length>=2){e.preventDefault();dialog.querySelector('[data-zen-search-link]')?.click();}}});
  list.addEventListener('keydown',e=>{
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key)||!e.target.matches('a'))return;
    const links=[...list.querySelectorAll('a')],i=links.indexOf(e.target);
    if(i<0)return;
    e.preventDefault();
    if(e.key==='ArrowUp'&&i===0){input.focus();return;}
    const next=e.key==='Home'?0:e.key==='End'?links.length-1:Math.max(0,Math.min(links.length-1,i+(e.key==='ArrowDown'?1:-1)));
    links[next]?.focus();
  });
  document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]:not([data-zen-command])')){e.preventDefault();open();}});
  density?.addEventListener('change',()=>{prefs.density=density.value==='compact'?'compact':'comfortable';save();applyDensity();});
  dialog.addEventListener('close',()=>{clearRecords();trigger.focus();});
  applyDensity();syncFavorites();
})();
