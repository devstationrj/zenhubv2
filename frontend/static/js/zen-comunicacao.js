/* Comunicação: filtros e inspeção somente do conteúdo já autorizado no DOM. */
(() => {
  const chat=document.querySelector('[data-chat]');
  if(chat){
    const lista=chat.querySelector('.chat-lista-vivo'),msgs=chat.querySelector('[data-chat-mensagens]');
    let filtro='all',modo='files';
    const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    function aplicar(){
      const area=lista?.querySelector('[data-chat-conversas]');
      if(!area)return;
      const rows=[...area.querySelectorAll(':scope > .chat-secao [data-conversa-item]')];
      const buscar=Boolean(lista.querySelector('[data-chat-busca]')?.value.trim());
      const ids=new Set();
      for(const row of rows){
        const match=buscar||filtro==='all'||filtro==='unread'&&Number(row.dataset.novas)>0||filtro==='pinned'&&row.dataset.zenPinned==='1'||filtro==='direct'&&row.dataset.zenKind==='direta'||filtro==='groups'&&row.dataset.zenKind!=='direta';
        row.classList.toggle('zen-chat-filter-hidden',!match);
        if(match)ids.add(row.dataset.conversaItem);
      }
      for(const section of area.querySelectorAll(':scope > .chat-secao'))section.classList.toggle('zen-chat-filter-hidden',!buscar&&filtro!=='all'&&!section.querySelector('[data-conversa-item]:not(.zen-chat-filter-hidden)'));
      for(const btn of lista.querySelectorAll('[data-zen-chat-filter]'))btn.setAttribute('aria-pressed',String(btn.dataset.zenChatFilter===filtro));
      const status=lista.querySelector('[data-zen-chat-count]');
      if(status)status.textContent=buscar?'Pesquisando no diretório':ids.size+' conversa(s) nesta lista';
      const vazio=lista.querySelector('[data-zen-chat-empty]');if(vazio)vazio.hidden=buscar||filtro==='all'||ids.size>0;
    }
    lista?.addEventListener('vivo:depois',aplicar);
    lista?.addEventListener('input',e=>{if(e.target.matches('[data-chat-busca]'))aplicar();});
    lista?.addEventListener('keydown',e=>{if(e.key==='Escape'&&e.target.matches('[data-chat-busca]'))queueMicrotask(aplicar);});
    lista?.addEventListener('click',e=>{
      const b=e.target.closest('[data-zen-chat-filter]');if(!b)return;
      filtro=b.dataset.zenChatFilter;aplicar();
    });
    aplicar();
    const dialog=chat.querySelector('[data-zen-chat-inspect]');
    if(dialog&&msgs&&typeof dialog.showModal==='function'){
      const query=dialog.querySelector('[data-zen-chat-query]'),results=dialog.querySelector('[data-zen-chat-results]'),status=dialog.querySelector('[data-zen-chat-status]');
      function render(){
        const term=normalize(query.value.trim());results.replaceChildren();let total=0;
        for(const m of [...msgs.querySelectorAll('[data-mensagem]')].reverse()){
          const kind=m.dataset.zenMsgType;
          const file=['imagem','video','arquivo'].includes(kind),link=['cartao','trabalho','quadro','lista'].includes(kind);
          if(modo==='files'&&!file||modo==='shared'&&!link)continue;
          const author=m.dataset.zenMsgAuthor||'',title=m.dataset.zenMsgName||m.querySelector('.msg-texto,.msg-cartao,.msg-figurinha')?.textContent?.trim()||'Anexo';
          if(term&&!normalize(author+' '+title).includes(term))continue;
          total++;
          const row=document.createElement('li'),name=document.createElement('b'),detail=document.createElement('small'),go=document.createElement('button');
          name.textContent=title.slice(0,180);detail.textContent=author+' · '+(m.querySelector('time')?.textContent||'');go.type='button';go.className='btn tiny';go.textContent='Ir à mensagem';
          go.addEventListener('click',()=>{dialog.close();const current=[...msgs.querySelectorAll('[data-mensagem]')].find(x=>x.dataset.mensagem===m.dataset.mensagem);if(current){current.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});current.classList.add('zen-message-target');current.tabIndex=-1;current.focus({preventScroll:true});setTimeout(()=>current.classList.remove('zen-message-target'),1800);}});
          row.append(name,detail,go);results.append(row);
        }
        status.textContent=total?total+' resultado(s) nas mensagens carregadas':'Nenhum resultado nas mensagens carregadas.';
        for(const b of dialog.querySelectorAll('[data-zen-inspect-mode]'))b.setAttribute('aria-pressed',String(b.dataset.zenInspectMode===modo));
      }
      chat.addEventListener('click',e=>{
        const b=e.target.closest('[data-zen-inspect-open]');if(b){modo=b.dataset.zenInspectOpen;query.value='';render();if(!dialog.open)dialog.showModal();query.focus();}
      });
      dialog.addEventListener('click',e=>{const b=e.target.closest('[data-zen-inspect-mode]');if(b){modo=b.dataset.zenInspectMode;render();}if(e.target.closest('[data-zen-inspect-close]'))dialog.close();});
      query.addEventListener('input',render);
      msgs.addEventListener('vivo:depois',()=>{if(dialog.open)render();});
    }
  }
  const hub=document.querySelector('[data-zen-meet-hub]');
  if(hub){
    const tabs=[...hub.querySelectorAll('[data-zen-meet-tab]')];
    const panels=[...hub.querySelectorAll('[data-zen-meet-panel]')];
    const select=id=>{
      for(const b of tabs){const on=b.dataset.zenMeetTab===id;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;}
      for(const p of panels)p.hidden=p.dataset.zenMeetPanel!==id;
    };
    for(const b of tabs){b.addEventListener('click',()=>select(b.dataset.zenMeetTab));b.addEventListener('keydown',e=>{const i=tabs.indexOf(b);const n=e.key==='ArrowRight'?(i+1)%tabs.length:e.key==='ArrowLeft'?(i+tabs.length-1)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:-1;if(n>=0){e.preventDefault();select(tabs[n].dataset.zenMeetTab);tabs[n].focus();}});}
    select(hub.dataset.initialTab||'rooms');
    const form=hub.querySelector('[data-meet-invite-form]');
    if(form){
      const date=form.querySelector('[name="inicio"]'),duration=form.querySelector('[name="duracao"]');
      const immediate=form.querySelector('[name="modo"][value="agora"]'),scheduled=form.querySelector('[name="modo"][value="agendar"]');
      const selectMode=mode=>{
        const now=mode==='now';
        for(const b of form.querySelectorAll('[data-zen-meet-mode]'))b.setAttribute('aria-pressed',String(b.dataset.zenMeetMode===mode));
        form.querySelector('[data-zen-schedule-fields]').hidden=now;
        date.required=!now;date.disabled=now;duration.disabled=now;
        immediate.hidden=!now;scheduled.hidden=now;
      };
      for(const b of form.querySelectorAll('[data-zen-meet-mode]'))b.addEventListener('click',()=>selectMode(b.dataset.zenMeetMode));
      selectMode(hub.dataset.schedule==='1'?'schedule':'now');
    }
  }
})();
