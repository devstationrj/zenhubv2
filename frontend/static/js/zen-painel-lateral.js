/* Painel de trabalho: usa rotas existentes, não cria uma nova autorização. */
(() => {
  const panel=document.querySelector('[data-zen-drawer]');
  if(!panel||typeof panel.showModal!=='function')return;
  const body=panel.querySelector('[data-zen-drawer-body]'),status=panel.querySelector('[data-zen-drawer-status]'),title=panel.querySelector('[data-zen-drawer-title]'),kind=panel.querySelector('[data-zen-drawer-kind]'),full=panel.querySelector('[data-zen-drawer-full]');
  const tipos={chamado:'Chamado',demanda:'Demanda interna',agenda:'Compromisso'};
  let origin=null,current=null,editing=false,dirty=false,saving=false,changed=false,sequence=0,controller=null;
  const local=x=>{try{const u=new URL(x,location.href);return u.origin===location.origin?u:null;}catch{return null;}};
  const routeType=u=>/^\/chamados\/\d+\/$/.test(u?.pathname)?'chamado':/^\/trabalho\/\d+\/$/.test(u?.pathname)?'demanda':/^\/agenda\/\d+\/$/.test(u?.pathname)?'agenda':null;
  const statusText=(t,error=false)=>{status.textContent=t;status.classList.toggle('zen-drawer-error',error);};
  const confirmDirty=()=>!dirty||window.confirm('Descartar as alterações não enviadas deste painel?');
  function setBusy(v){saving=v;panel.setAttribute('aria-busy',String(v));for(const b of body.querySelectorAll('button[type=submit]'))b.disabled=v;}
  function parse(html,expected){
    const d=new DOMParser().parseFromString(html,'text/html');
    const fragment=d.querySelector('[data-zen-drawer-content="'+expected+'"]');
    if(!fragment)return null;
    fragment.querySelectorAll('script,iframe,object,embed,[data-vivo],.form-excluir,[data-react-acao]').forEach(el=>{if(el.matches('[data-vivo]')){el.removeAttribute('data-vivo');el.removeAttribute('data-vivo-url');el.removeAttribute('data-vivo-assunto');}else el.remove();});
    return fragment;
  }
  function mount(fragment,expected){
    body.replaceChildren(document.importNode(fragment,true));editing=expected==='agenda-edit';dirty=false;
    if(editing){
      const f=body.querySelector('form.form-pagina');
      if(f){
        const action=new URL(current.pathname+'editar/',location.origin);
        action.searchParams.set('next',current.pathname);
        f.action=action.href;
        if(f.elements.next)f.elements.next.value=current.pathname;
        const visibilidade=f.querySelector('select[name="visibilidade"]');
        const atualizar=()=>{for(const campo of f.querySelectorAll('[data-agenda-campo]'))campo.hidden=campo.dataset.agendaCampo!==visibilidade?.value;};
        visibilidade?.addEventListener('change',atualizar);atualizar();
        for(const a of f.querySelectorAll('a'))if(a.textContent.trim()==='Cancelar')a.dataset.zenDrawerBack='1';
      }
    }
    body.scrollTop=0;
  }
  async function load(u,expected){
    controller?.abort();controller=new AbortController();const request=++sequence;
    const target=new URL(u.href);
    if(expected==='agenda')target.searchParams.set('painel','1');
    statusText('Carregando registro…');body.replaceChildren();body.setAttribute('aria-busy','true');
    const skeleton=document.createElement('div');skeleton.className='zen-drawer-skeleton';skeleton.setAttribute('aria-hidden','true');
    for(let i=0;i<6;i++)skeleton.append(document.createElement('span'));
    body.append(skeleton);
    try{
      const response=await fetch(target,{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      const html=await response.text();if(request!==sequence||!panel.open)return;
      const fragment=response.ok?parse(html,expected):null;
      if(!fragment){statusText(response.status===404?'Registro indisponível ou sem acesso.':'Não foi possível abrir o painel. Use a página completa.',true);return;}
      mount(fragment,expected);statusText('');return true;
    }catch(e){if(e.name!=='AbortError'&&request===sequence)statusText('Falha de conexão. Abra a página completa ou tente novamente.',true);return false;}
    finally{if(request===sequence){skeleton.remove();body.removeAttribute('aria-busy');}}
  }
  async function refreshList(){
    const regions=[...document.querySelectorAll('[data-zen-drawer-refresh]')];
    if(!regions.length)return;
    try{
      const r=await fetch(location.href,{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;
      const d=new DOMParser().parseFromString(await r.text(),'text/html');
      for(const region of regions){
        const match=d.querySelector('[data-zen-drawer-refresh="'+region.dataset.zenDrawerRefresh+'"]');if(!match)continue;
        const term=region.querySelector('[data-zen-filter]')?.value;
        region.replaceChildren(...[...match.childNodes].map(n=>document.importNode(n,true)));
        const input=region.querySelector('[data-zen-filter]');if(input&&term!==undefined){input.value=term;input.dispatchEvent(new Event('input',{bubbles:true}));}
        region.dispatchEvent(new CustomEvent('vivo:depois'));
      }
    }catch{/* A página completa continua disponível. */}
  }
  function close(){if(saving||!confirmDirty())return;panel.close();}
  window.addEventListener('beforeunload',e=>{if(panel.open&&(dirty||saving)){e.preventDefault();e.returnValue='';}});
  panel.addEventListener('cancel',e=>{e.preventDefault();close();});
  panel.addEventListener('close',()=>{controller?.abort();sequence++;body.replaceChildren();body.removeAttribute('aria-busy');dirty=false;if(origin?.isConnected)origin.focus();if(changed)refreshList();changed=false;});
  panel.querySelector('[data-zen-drawer-close]').addEventListener('click',close);
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[data-zen-drawer-open]');
    if(!a||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    const u=local(a.href),type=routeType(u);
    if(!type||panel.open)return;
    e.preventDefault();origin=a;current=u;kind.textContent=tipos[type];title.textContent=a.textContent.trim().slice(0,120)||tipos[type];full.href=u.href;dirty=false;changed=false;editing=false;panel.showModal();load(u,type);
  });
  full.addEventListener('click',e=>{if(saving||!confirmDirty())e.preventDefault();});
  body.addEventListener('input',()=>{dirty=true;});
  body.addEventListener('change',()=>{dirty=true;});
  body.addEventListener('click',e=>{
    const a=e.target.closest('a');if(!a)return;
    if(a.hasAttribute('data-zen-drawer-edit')||a.hasAttribute('data-zen-drawer-back')){
      e.preventDefault();if(saving||!confirmDirty())return;
      if(a.hasAttribute('data-zen-drawer-back'))load(current,'agenda');
      else{const u=local(a.href);if(u?.pathname!==current.pathname+'editar/')return;u.searchParams.set('next',current.pathname);load(u,'agenda-edit');}
    }else if(!a.target||a.target==='_self'){if(saving||!confirmDirty())e.preventDefault();}
  });
  body.addEventListener('submit',async e=>{
    const f=e.target;if(!(f instanceof HTMLFormElement))return;
    e.preventDefault();if(saving)return;
    const type=routeType(current),action=local(f.action);
    const allowed=type==='chamado'&&[current.pathname+'atualizar/',current.pathname+'mensagem/'].includes(action?.pathname)||type==='demanda'&&action?.pathname===current.pathname+'atualizar/'||type==='agenda'&&editing&&action?.pathname===current.pathname+'editar/';
    if(!allowed||f.method.toLowerCase()!=='post'){statusText('Esta operação deve ser feita na página completa.',true);return;}
    const data=new FormData(f);if(e.submitter?.name)data.append(e.submitter.name,e.submitter.value);
    if(editing)data.set('next',current.pathname);
    const csrf=String(data.get('_csrf')||'');
    const payload=f.enctype==='multipart/form-data'?data:new URLSearchParams(data);
    setBusy(true);statusText('Salvando…');
    try{
      const r=await fetch(action,{method:'POST',credentials:'same-origin',body:payload,headers:{'X-CSRF-Token':csrf}});
      const html=await r.text();
      const dest=local(r.url);
      if(!r.ok){const message=r.headers.get('content-type')?.includes('text/plain')?html.trim().slice(0,240):'Não foi possível salvar. Confira as permissões ou os dados.';statusText(message,true);return;}
      if(r.redirected&&dest?.pathname===current.pathname){
        changed=true;dirty=false;if(await load(current,type))statusText('Alterações salvas.');
      }else if(editing&&dest?.pathname===action.pathname){
        const fragment=parse(html,'agenda-edit');if(fragment){mount(fragment,'agenda-edit');dirty=true;statusText('Confira as validações do formulário antes de salvar.',true);}else statusText('Resposta inesperada. Abra a página completa.',true);
      }else{statusText('Não foi possível confirmar o salvamento. Confira o registro na página completa.',true);}
    }catch{statusText('Falha de conexão. Confira o registro antes de reenviar.',true);}
    finally{setBusy(false);}
  });
})();
