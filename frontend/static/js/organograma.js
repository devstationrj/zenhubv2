// Arraste direto: embaixo subordina, nas laterais reordena, na raiz desvincula.
(function(){
  "use strict";
  var p=null, ocupado=false, indicador=null, legenda=null, aviso=null, quadro=0, suprimirClique=false;
  function csrf(){return document.querySelector('meta[name="csrf-token"]')?.content||"";}
  function avisar(texto){
    if(!aviso){aviso=document.createElement("div");aviso.className="org-aviso";aviso.setAttribute("role","status");document.body.appendChild(aviso);}
    aviso.textContent=texto;aviso.classList.add("visivel");clearTimeout(aviso._t);
    aviso._t=setTimeout(()=>aviso.classList.remove("visivel"),4000);
  }
  function equipe(el){return el?.closest("[data-org-equipe]");}
  function id(el){return el?.getAttribute("data-org-equipe")||"";}
  function nome(el){return el?.getAttribute("data-org-nome")||"";}
  function dentro(x,y,r){return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;}
  function visivel(el,r){return r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth;}
  function elegivel(s,el){
    if(id(el)===s.equipe||id(el)==="0")return false;
    // Não oferecer os próprios descendentes, nem na faixa inferior nem nas laterais.
    var pai=el.getAttribute("data-org-pai"),vistos=new Set();
    while(pai&&pai!=="raiz"&&!vistos.has(pai)){
      if(pai===s.equipe)return false;
      vistos.add(pai);
      var e=s.area.querySelector('[data-org-equipe="'+pai+'"]');
      pai=e?.getAttribute("data-org-pai");
    }
    return true;
  }
  function alvo(s,x,y){
    var ar=s.area.getBoundingClientRect();
    if(!dentro(x,y,ar)||x<0||x>innerWidth||y<0||y>innerHeight)return null;
    var hit=document.elementFromPoint(x,y);
    if(!hit||!s.area.contains(hit))return null;
    var root=hit.closest("[data-org-raiz]"),card=equipe(hit);
    if(!s.equipe){
      if(!card||id(card)===s.de)return null;
      return {el:card,id:id(card),modo:"pessoa",texto:id(card)==="0"?"Desvincular de "+s.deNome:(s.alt&&s.de!=="0"?"Manter também em ":"Mover para ")+nome(card)};
    }
    if(root)return {el:root,id:"",modo:"dentro",texto:"Primeiro nível · desvincular"};
    if(card&&id(card)!=="0"){
      if(!elegivel(s,card))return null;
      var r=card.getBoundingClientRect(), margem=Math.min(30,r.width*.19);
      var modo=x<r.left+margem?"antes":x>r.right-margem?"depois":"dentro";
      return {el:card,id:id(card),modo:modo,texto:modo==="antes"?"Antes de "+nome(card):modo==="depois"?"Depois de "+nome(card):"Abaixo de "+nome(card)};
    }
    // Espaço entre os cards: escolher apenas a zona vizinha ao cartão.
    // Faixa inferior cria um filho; faixas laterais inserem um irmão.
    var melhor=null,dist=Infinity;
    s.area.querySelectorAll(".org-equipe[data-org-equipe]").forEach(function(el){
      if(!elegivel(s,el))return;
      var r=el.getBoundingClientRect();if(!visivel(el,r))return;
      var modo=null,d=Infinity;
      if(y>=r.bottom&&y<=r.bottom+34&&x>=r.left&&x<=r.right){modo="dentro";d=y-r.bottom;}
      else if(y>=r.top&&y<=r.bottom&&x>=r.left-18&&x<r.left){modo="antes";d=r.left-x;}
      else if(y>=r.top&&y<=r.bottom&&x>r.right&&x<=r.right+18){modo="depois";d=x-r.right;}
      if(modo&&d<dist){dist=d;melhor={el:el,id:id(el),modo:modo,texto:modo==="dentro"?"Abaixo de "+nome(el):modo==="antes"?"Antes de "+nome(el):"Depois de "+nome(el)};}
    });
    return melhor;
  }
  function limparMarca(s){
    s.area.querySelectorAll(".org-alvo").forEach(el=>{el.classList.remove("org-alvo");el.removeAttribute("data-org-drop");});
    indicador?.remove();indicador=null;legenda?.remove();legenda=null;
  }
  function pintar(s,a){
    limparMarca(s);
    if(!a)return;
    a.el.classList.add("org-alvo");a.el.setAttribute("data-org-drop",a.modo);
    var r=a.el.getBoundingClientRect();
    if(s.equipe&&a.id){
      indicador=document.createElement("div");indicador.className="org-drop-indicador";
      var lateral=a.modo!=="dentro";
      Object.assign(indicador.style,{left:(lateral?(a.modo==="antes"?r.left-5:r.right+1):r.left)+"px",top:(lateral?r.top:r.bottom+6)+"px",width:(lateral?4:r.width)+"px",height:(lateral?r.height:4)+"px"});
      document.body.appendChild(indicador);
    }
    legenda=document.createElement("div");legenda.className="org-drop-legenda";legenda.textContent=a.texto;
    document.body.appendChild(legenda);
    var w=legenda.offsetWidth,h=legenda.offsetHeight;
    Object.assign(legenda.style,{left:Math.max(8,Math.min(innerWidth-w-8,s.x+14))+"px",top:Math.max(8,Math.min(innerHeight-h-8,s.y+18))+"px"});
  }
  function atualizar(s){
    if(!s.ativo)return;
    s.ghost.style.transform="translate("+(s.x-s.dx)+"px,"+(s.y-s.dy)+"px)";
    pintar(s,alvo(s,s.x,s.y));
  }
  function iniciar(s){
    s.ativo=true;window.getSelection()?.removeAllRanges();
    var f=s.el.cloneNode(true);
    f.classList.add("org-fantasma");f.style.removeProperty("left");f.removeAttribute("data-org-equipe");f.removeAttribute("data-org-pessoa");
    f.querySelectorAll("a,button").forEach(el=>el.removeAttribute("href"));
    if(s.equipe)f.querySelectorAll(".org-lider,.org-membros,.org-acoes,.org-descricao,.org-editar-discreto,.org-pai-de").forEach(el=>el.remove());
    f.style.width=s.el.getBoundingClientRect().width+"px";f.setAttribute("aria-hidden","true");
    document.body.appendChild(f);s.ghost=f;
    s.el.classList.add("org-pegando");s.area.classList.add("org-arrastando");atualizar(s);
    // Autoscroll contínuo para alcançar níveis distantes sem soltar o card.
    function rolar(){
      if(p!==s||!s.ativo)return;
      var r=s.area.getBoundingClientRect(),mudou=false,vel=0;
      if(s.x<Math.max(0,r.left)+32)vel=-12;
      else if(s.x>Math.min(innerWidth,r.right)-32)vel=12;
      if(vel){var antes=s.area.scrollLeft;s.area.scrollLeft+=vel;mudou=s.area.scrollLeft!==antes;}
      var dy=s.y<80?-12:s.y>innerHeight-70?12:0;
      if(dy){
        var sc=s.area.parentElement;
        while(sc&&sc!==document.body&&!(sc.scrollHeight>sc.clientHeight+2&&/auto|scroll/.test(getComputedStyle(sc).overflowY)))sc=sc.parentElement;
        var container=sc&&sc!==document.body?sc:document.scrollingElement;
        if(container){var ant=container.scrollTop;container.scrollTop+=dy;mudou=mudou||ant!==container.scrollTop;}
      }
      if(mudou)atualizar(s);
      quadro=requestAnimationFrame(rolar);
    }
    quadro=requestAnimationFrame(rolar);
  }
  function limpar(){
    if(!p)return;
    var s=p;p=null;cancelAnimationFrame(quadro);limparMarca(s);
    s.ghost?.remove();s.el.classList.remove("org-pegando");s.area.classList.remove("org-arrastando");
    try{s.el.releasePointerCapture(s.pointerId);}catch(_){}
  }
  async function gravar(s,a){
    if(ocupado)return;ocupado=true;s.area.classList.add("org-gravando");
    var de=s.de==="0"?"":s.de,para=a.id==="0"?"":a.id;
    var dados=s.equipe?{equipe:s.equipe,alvo:a.id,modo:a.modo}:{pessoa:s.pessoa,de:de,para:para,modo:s.alt&&de&&para?"clonar":"mover"};
    var url=s.area.getAttribute(s.equipe?"data-org-arrastar-equipe":"data-org-arrastar");
    try{
      var r=await fetch(url,{method:"POST",credentials:"same-origin",body:new URLSearchParams(dados),headers:{"X-Requested-With":"fetch","X-CSRF-Token":csrf(),"Content-Type":"application/x-www-form-urlencoded"}});
      if(r.status===204){location.reload();return;}
      var j=await r.json().catch(()=>({}));avisar(j.erro||"Não foi possível mover. Recarregue a página.");
    }catch(_){avisar("Sem conexão. Tente novamente.");}
    finally{ocupado=false;s.area.classList.remove("org-gravando");}
  }
  document.addEventListener("dragstart",e=>{if(e.target.closest("[data-org-arrastar]"))e.preventDefault();});
  document.addEventListener("pointerdown",function(e){
    if(p||ocupado||e.button!==0||!e.isPrimary)return;
    var area=e.target.closest("[data-org-arrastar]");if(!area)return;
    var cab=e.target.closest("[data-org-mover-equipe]"),el=cab?equipe(cab):e.target.closest("[data-org-pessoa]");
    if(!el)return;
    var controle=e.target.closest("a,button,input,select,textarea");
    if(controle&&!(controle===el&&el.matches("a.org-lider-editar[data-org-pessoa]")))return;
    var r=el.getBoundingClientRect(),origem=equipe(el);
    p={el,area,equipe:cab?id(el):null,pessoa:cab?null:el.getAttribute("data-org-pessoa"),de:cab?"0":id(origem)||"0",deNome:nome(origem),pointerId:e.pointerId,x0:e.clientX,y0:e.clientY,x:e.clientX,y:e.clientY,dx:e.clientX-r.left,dy:e.clientY-r.top,alt:e.altKey,ativo:false};
    try{el.setPointerCapture(e.pointerId);}catch(_){}
  });
  document.addEventListener("pointermove",function(e){
    if(!p||p.pointerId!==e.pointerId)return;
    p.x=e.clientX;p.y=e.clientY;p.alt=e.altKey;
    if(!p.ativo&&Math.hypot(p.x-p.x0,p.y-p.y0)>=5)iniciar(p);
    if(p.ativo){e.preventDefault();atualizar(p);}
  });
  document.addEventListener("pointerup",function(e){
    if(!p||p.pointerId!==e.pointerId)return;
    var s=p;s.alt=e.altKey;var a=s.ativo?alvo(s,e.clientX,e.clientY):null;
    limpar();
    if(s.ativo){suprimirClique=true;setTimeout(()=>{suprimirClique=false;},250);if(a)gravar(s,a);}
  });
  document.addEventListener("click",function(e){if(suprimirClique&&e.detail!==0){suprimirClique=false;e.preventDefault();e.stopImmediatePropagation();}},true);
  document.addEventListener("pointercancel",e=>{if(p?.pointerId===e.pointerId)limpar();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape")limpar();});
  document.addEventListener("vivo:antes",limpar);
  window.addEventListener("blur",limpar);
  // Cada ramo reserva a largura de toda a sua descendência, inclusive níveis vazios.
  // Isso mantém a posição dos pais centrada sobre seus filhos, sem cruzar outros ramos.
  function planejarRamos(nos,gap){
    var porPai=new Map();
    nos.forEach(function(n){
      if(!porPai.has(n.pai))porPai.set(n.pai,[]);
      porPai.get(n.pai).push(n);
    });
    var largura=new Map(),posicoes=new Map(),visitando=new Set();
    function medir(n){
      if(largura.has(n.id))return largura.get(n.id);
      if(visitando.has(n.id))return n.w;
      visitando.add(n.id);
      var filhos=porPai.get(n.id)||[];
      var total=filhos.reduce((s,f)=>s+medir(f),0)+Math.max(0,filhos.length-1)*gap;
      var w=Math.max(n.w,total);
      largura.set(n.id,w);visitando.delete(n.id);
      return w;
    }
    function colocar(n,x){
      if(posicoes.has(n.id))return;
      var w=medir(n),filhos=porPai.get(n.id)||[];
      posicoes.set(n.id,{x:x+(w-n.w)/2,w:n.w,ramo:w,inicio:x});
      var total=filhos.reduce((s,f)=>s+medir(f),0)+Math.max(0,filhos.length-1)*gap;
      var fx=x+(w-total)/2;
      filhos.forEach(function(f){colocar(f,fx);fx+=medir(f)+gap;});
    }
    var roots=porPai.get("raiz")||[];
    var total=roots.reduce((s,n)=>s+medir(n),0)+Math.max(0,roots.length-1)*gap;
    var x=0;
    roots.forEach(function(n){colocar(n,x);x+=medir(n)+gap;});
    return {largura:total,posicoes:posicoes};
  }
  function desenharFios(){
    document.querySelectorAll("[data-org-fios]").forEach(function(svg){
      var arvore=svg.closest(".org-arvore"),area=arvore?.closest(".organograma");
      if(!area||!area.clientWidth)return;
      var raizNo=arvore.querySelector("[data-org-raiz] .org-no");
      var niveis=Array.from(arvore.querySelectorAll(".org-nivel"));
      if(!raizNo||!niveis.length)return;
      var cards=niveis.flatMap(n=>Array.from(n.children).filter(e=>e.matches(".org-equipe[data-org-pai]")));
      if(!cards.length)return;
      var gap=parseFloat(getComputedStyle(area).getPropertyValue("--org-gap"))||24;
      var padding=20;
      var dados=cards.map(el=>({id:el.dataset.orgEquipe,pai:el.dataset.orgPai,w:el.offsetWidth,h:el.offsetHeight}));
      if(dados.some(n=>!n.w||!n.h))return;
      var plano=planejarRamos(dados,gap);
      if(plano.posicoes.size!==cards.length)return; // fallback natural se dados inválidos
      var largura=Math.max(area.clientWidth,raizNo.offsetWidth+padding*2,Math.ceil(plano.largura)+padding*2);
      var deslocamento=(largura-plano.largura)/2;
      var primeira=!arvore.classList.contains("org-layout-ramos");
      arvore.style.width=largura+"px";
      arvore.classList.add("org-layout-ramos");
      niveis.forEach(function(nivel){
        var filhos=Array.from(nivel.children).filter(e=>e.matches(".org-equipe[data-org-pai]"));
        var altura=0;
        filhos.forEach(function(el){
          var pos=plano.posicoes.get(el.dataset.orgEquipe);
          el.style.left=(pos.x+deslocamento)+"px";
          altura=Math.max(altura,el.offsetHeight);
        });
        nivel.style.height=altura+"px";
      });
      var caixa=arvore.getBoundingClientRect();
      svg.setAttribute("width",arvore.offsetWidth);
      svg.setAttribute("height",arvore.offsetHeight);
      svg.setAttribute("viewBox","0 0 "+arvore.offsetWidth+" "+arvore.offsetHeight);
      var nos=new Map(cards.map(el=>[el.dataset.orgEquipe,el]));
      var caminho=[],fmt=n=>n.toFixed(1);
      niveis.forEach(function(nivel){
        var grupos=new Map();
        Array.from(nivel.children).filter(e=>e.matches(".org-equipe[data-org-pai]")).forEach(function(filho){
          var pai=filho.dataset.orgPai,el=pai==="raiz"?raizNo:nos.get(pai);
          if(!el)return;
          if(!grupos.has(el))grupos.set(el,[]);
          grupos.get(el).push(filho);
        });
        var anterior=nivel.previousElementSibling;
        var topo=nivel.getBoundingClientRect().top-caixa.top;
        var base=anterior.getBoundingClientRect().bottom-caixa.top;
        var meio=(base+topo)/2;
        grupos.forEach(function(filhos,pai){
          var r=pai.getBoundingClientRect(),x=r.left+r.width/2-caixa.left,y=r.bottom-caixa.top;
          var pontos=filhos.map(function(f){
            var fr=f.getBoundingClientRect();return {x:fr.left+fr.width/2-caixa.left,y:fr.top-caixa.top};
          });
          var xs=[x].concat(pontos.map(f=>f.x)),min=Math.min(...xs),max=Math.max(...xs);
          caminho.push("M"+fmt(x)+" "+fmt(y)+"V"+fmt(meio));
          if(max-min>.1)caminho.push("M"+fmt(min)+" "+fmt(meio)+"H"+fmt(max));
          pontos.forEach(f=>caminho.push("M"+fmt(f.x)+" "+fmt(meio)+"V"+fmt(f.y)));
        });
      });
      svg.innerHTML=caminho.length?'<path d="'+caminho.join(" ")+'"/>':"";
      // Na primeira abertura centraliza a raiz; não reposiciona durante o arraste/resize.
      if(primeira&&!p&&area.scrollLeft===0)area.scrollLeft=Math.max(0,(largura-area.clientWidth)/2);
    });
  }
  var agendado=0;
  function agendarLayout(){if(!agendado)agendado=requestAnimationFrame(function(){agendado=0;desenharFios();});}
  var observador=window.ResizeObserver?new ResizeObserver(agendarLayout):null;
  function observar(){
    if(observador){
      observador.disconnect();
      document.querySelectorAll(".organograma,.org-nivel>.org-equipe,.org-raiz .org-no").forEach(el=>observador.observe(el));
    }
    agendarLayout();
  }
  observar();
  window.addEventListener("resize",agendarLayout);
  document.addEventListener("vivo:depois",observar);
  window.addEventListener("load",agendarLayout);
  if(document.fonts)document.fonts.ready.then(agendarLayout);
})();
