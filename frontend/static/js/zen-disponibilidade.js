(() => {
  const form=document.querySelector('[data-meet-invite-form]');if(!form)return;
  const button=form.querySelector('[data-zen-availability-check]'),status=form.querySelector('[data-zen-availability-status]'),list=form.querySelector('[data-zen-availability-people]'),options=form.querySelector('[data-zen-availability-options]');
  if(!button||!status||!list||!options)return;
  const date=form.elements.inicio,duration=form.elements.duracao;
  let sequence=0,busy=false;
  const ids=()=>[...form.querySelectorAll('input[name="convidados"]:checked')].map(x=>x.value);
  const key=()=>JSON.stringify([date.value,duration.value,form.elements.limite?.value||'6',ids().sort()]);
  function reset(){sequence++;busy=false;button.disabled=false;list.replaceChildren();options.replaceChildren();status.textContent='Horário ou convidados alterados. Consulte novamente.';}
  form.addEventListener('change',e=>{if(e.target===date||e.target===duration||e.target.matches('[name="convidados"],[name="limite"],[data-meet-all],[data-meet-sector]'))reset();});
  form.querySelector('[data-meet-clear]')?.addEventListener('click',reset);
  function label(id){const p=[...form.querySelectorAll('input[name="convidados"]')].find(x=>x.value===String(id));return p?p.closest('label').textContent.trim():'Você (organizador)';}
  async function consultar(){
    if(!date.value||date.disabled){status.textContent='Selecione data e hora do agendamento.';return null;}
    const token=++sequence,k=key(),body=new URLSearchParams();
    body.set('_csrf',form.elements._csrf.value);body.set('inicio',date.value);body.set('duracao',duration.value);if(form.elements.limite)body.set('limite',form.elements.limite.value);
    if(form.elements.conversa)body.set('conversa',form.elements.conversa.value);
    for(const id of ids())body.append('convidados',id);
    button.disabled=true;status.textContent='Consultando reuniões registradas…';list.replaceChildren();options.replaceChildren();
    try{
      const r=await fetch('/chat/reunioes/disponibilidade/',{method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':form.elements._csrf.value,'X-Requested-With':'fetch'},body});
      const data=await r.json();if(!r.ok)throw Error(data.erro||'Não foi possível consultar.');
      if(token!==sequence||k!==key())return null;
      const ocupados=data.pessoas.filter(p=>p.ocupado);
      busy=ocupados.length>0;
      status.textContent=ocupados.length?ocupados.length+' de '+data.pessoas.length+' pessoa(s) com outra reunião no horário.':data.pessoas.length+' pessoa(s) sem conflito de reunião registrado.';
      for(const p of data.pessoas){
        const li=document.createElement('li'),name=document.createElement('span'),state=document.createElement('b');
        name.textContent=label(p.id);state.textContent=p.ocupado?'Conflito':'Sem conflito registrado';state.className=p.ocupado?'zen-busy':'zen-free';li.append(name,state);list.append(li);
      }
      if(data.alternativas.length){
        const heading=document.createElement('p');heading.textContent='Outros horários sem conflito registrado:';options.append(heading);
        for(const value of data.alternativas){const b=document.createElement('button');b.type='button';b.className='btn tiny';b.textContent=value.slice(8,10)+'/'+value.slice(5,7)+' · '+value.slice(11,16);b.addEventListener('click',()=>{date.value=value;reset();consultar();});options.append(b);}
      }
      return {busy};
    }catch(e){if(token===sequence)status.textContent=e.message||'Consulta indisponível.';return null;}
    finally{if(token===sequence)button.disabled=false;}
  }
  button.addEventListener('click',consultar);
  let liberado=false;
  form.addEventListener('submit',async e=>{
    if(e.defaultPrevented||liberado||e.submitter?.value!=='agendar')return;
    e.preventDefault();const submitter=e.submitter,original=key();
    const result=await consultar();
    if(key()!==original)return;
    if(!result){status.textContent+=' O agendamento não foi enviado; tente consultar novamente.';return;}
    if(result.busy&&!window.confirm('Há conflitos com outras reuniões. Deseja agendar mesmo assim?'))return;
    liberado=true;try{form.requestSubmit(submitter);}finally{liberado=false;}
  });
})();
