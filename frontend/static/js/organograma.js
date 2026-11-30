// Arraste direto: embaixo subordina, nas laterais reordena, na raiz desvincula.
(function(){
  "use strict";
  var p=null, ocupado=false, indicador=null, legenda=null, aviso=null, quadro=0, suprimirClique=false, pan=null;
  var zoom=1, instantaneo=null, animando=0;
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
    s.ghost.style.transform="translate("+(s.x-s.dx)+"px,"+(s.y-s.dy)+"px) scale("+s.escala+")";
    pintar(s,alvo(s,s.x,s.y));
  }
  function iniciar(s){
    s.ativo=true;window.getSelection()?.removeAllRanges();
    var f=s.el.cloneNode(true);
    f.classList.add("org-fantasma");f.style.removeProperty("left");f.style.removeProperty("top");f.style.removeProperty("transform");f.removeAttribute("data-org-equipe");f.removeAttribute("data-org-pessoa");
    f.querySelectorAll("a,button").forEach(el=>el.removeAttribute("href"));
    if(s.equipe)f.querySelectorAll(".org-lider,.org-membros,.org-acoes,.org-descricao,.org-editar-discreto,.org-pai-de").forEach(el=>el.remove());
    s.escala=s.el.getBoundingClientRect().width/s.el.offsetWidth||1;
    f.style.width=s.el.offsetWidth+"px";f.style.transformOrigin="top left";f.setAttribute("aria-hidden","true");
    document.body.appendChild(f);s.ghost=f;
    s.el.classList.add("org-pegando");s.area.classList.add("org-arrastando");
    s.bloco=s.area.closest("[data-vivo]");if(s.bloco)s.bloco.setAttribute("data-segurar","");
    atualizar(s);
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
  function liberar(s){if(s?.bloco){s.bloco.removeAttribute("data-segurar");document.dispatchEvent(new CustomEvent("vivo:liberar"));}}
  function limpar(manter=false){
    if(!p)return;
    var s=p;p=null;cancelAnimationFrame(quadro);limparMarca(s);
    s.ghost?.remove();s.el.classList.remove("org-pegando");s.area.classList.remove("org-arrastando");
    try{s.el.releasePointerCapture(s.pointerId);}catch(_){}
    if(!manter)liberar(s);
  }
  async function gravar(s,a){
    if(ocupado)return;ocupado=true;s.area.classList.add("org-gravando");
    var de=s.de==="0"?"":s.de,para=a.id==="0"?"":a.id;
    var dados=s.equipe?{equipe:s.equipe,alvo:a.id,modo:a.modo}:{pessoa:s.pessoa,de:de,para:para,modo:s.alt&&de&&para?"clonar":"mover"};
    var url=s.area.getAttribute(s.equipe?"data-org-arrastar-equipe":"data-org-arrastar");
    try{
      var r=await fetch(url,{method:"POST",credentials:"same-origin",body:new URLSearchParams(dados),headers:{"X-Requested-With":"fetch","X-CSRF-Token":csrf(),"Content-Type":"application/x-www-form-urlencoded"}});
      if(r.status===204){
        if(s.bloco){
          if(document.activeElement?.closest("[data-vivo]")===s.bloco)document.activeElement.blur();
          liberar(s);
          s.bloco.dispatchEvent(new CustomEvent("vivo:conferir",{bubbles:true}));
          avisar("Organograma atualizado.");
        }else location.reload();
        return;
      }
      var j=await r.json().catch(()=>({}));avisar(j.erro||"Não foi possível mover. Recarregue a página.");
    }catch(_){avisar("Sem conexão. Tente novamente.");}
    finally{liberar(s);ocupado=false;s.area.classList.remove("org-gravando");}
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
    limpar(Boolean(a&&s.ativo));
    if(s.ativo){suprimirClique=true;setTimeout(()=>{suprimirClique=false;},250);if(a)gravar(s,a);}
  });
  document.addEventListener("click",function(e){if(suprimirClique&&e.detail!==0){suprimirClique=false;e.preventDefault();e.stopImmediatePropagation();}},true);
  document.addEventListener("pointercancel",e=>{if(p?.pointerId===e.pointerId)limpar();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape")limpar();});
  // Os eventos do bloco vivo não borbulham; ouvir na fase de captura.
  document.addEventListener("vivo:antes",function(e){if(e.target.querySelector?.(".organograma")){guardarPosicoes(e.target);limpar();fimPan();}},true);
  window.addEventListener("blur",()=>limpar());
  // Cada ramo reserva a largura de toda a sua descendência, inclusive níveis vazios.
  // Isso mantém a posição dos pais centrada sobre seus filhos, sem cruzar outros ramos.
  function planejarRamos(nos,gap,vertical=44,topo=0){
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
    function colocar(n,x,y){
      if(posicoes.has(n.id))return;
      var w=medir(n),filhos=porPai.get(n.id)||[];
      posicoes.set(n.id,{x:x+(w-n.w)/2,w:n.w,ramo:w,inicio:x,y:y});
      var total=filhos.reduce((s,f)=>s+medir(f),0)+Math.max(0,filhos.length-1)*gap;
      var fx=x+(w-total)/2;
      filhos.forEach(function(f){colocar(f,fx,y+(n.h||0)+vertical);fx+=medir(f)+gap;});
    }
    var roots=porPai.get("raiz")||[];
    var total=roots.reduce((s,n)=>s+medir(n),0)+Math.max(0,roots.length-1)*gap;
    var x=0;
    roots.forEach(function(n){colocar(n,x,topo);x+=medir(n)+gap;});
    return {largura:total,posicoes:posicoes};
  }
  function areaArvore(area){return area?.querySelector(".org-arvore");}
  function capturar(area){
    var m=new Map();area.querySelectorAll(".org-equipe[data-org-pai]").forEach(el=>m.set(id(el),el.getBoundingClientRect()));
    return {cards:m,scroll:area.scrollLeft,zoom:zoom};
  }
  function guardarPosicoes(bloco){
    var area=bloco.querySelector(".organograma");
    if(area)instantaneo=capturar(area);
  }
  function desenharConexoes(arvore){
    var svg=arvore.querySelector("[data-org-fios]"),raizNo=arvore.querySelector("[data-org-raiz] .org-no");
    if(!svg||!raizNo)return;
    var caixa=arvore.getBoundingClientRect(),escala=caixa.width/arvore.offsetWidth||1;
    var cards=Array.from(arvore.querySelectorAll(".org-equipe[data-org-pai]"));
    var nos=new Map(cards.map(el=>[id(el),el])),grupos=new Map();
    cards.forEach(function(f){
      var pai=f.dataset.orgPai,el=pai==="raiz"?raizNo:nos.get(pai);
      if(!el)return;
      if(!grupos.has(el))grupos.set(el,[]);
      grupos.get(el).push(f);
    });
    var largura=arvore.offsetWidth,altura=arvore.offsetHeight;
    svg.setAttribute("width",largura);svg.setAttribute("height",altura);svg.setAttribute("viewBox","0 0 "+largura+" "+altura);
    var caminho=[],fmt=n=>n.toFixed(1);
    function ponto(r,topo){return {x:(r.left+r.width/2-caixa.left)/escala,y:((topo?r.top:r.bottom)-caixa.top)/escala};}
    grupos.forEach(function(filhos,pai){
      var a=ponto(pai.getBoundingClientRect(),false);
      var bs=filhos.map(f=>ponto(f.getBoundingClientRect(),true));
      // Linhas curvas discretas, cada ramo acompanha a altura real do seu pai.
      bs.forEach(function(b){
        var meio=a.y+(b.y-a.y)*.5;
        caminho.push("M"+fmt(a.x)+" "+fmt(a.y)+" C"+fmt(a.x)+" "+fmt(meio)+" "+fmt(b.x)+" "+fmt(meio)+" "+fmt(b.x)+" "+fmt(b.y));
      });
    });
    svg.innerHTML=caminho.length?'<path d="'+caminho.join(" ")+'"/>':"";
  }
  function desenharFios(){
    document.querySelectorAll(".org-arvore").forEach(function(arvore){
      var area=arvore.closest(".organograma"),raiz=arvore.querySelector("[data-org-raiz]"),raizNo=raiz?.querySelector(".org-no");
      var cards=Array.from(arvore.querySelectorAll(".org-equipe[data-org-pai]"));
      if(!area||!area.clientWidth||!raizNo||!cards.length)return;
      var gap=parseFloat(getComputedStyle(area).getPropertyValue("--org-gap"))||24,padding=20,vertical=48;
      var dados=cards.map(el=>({id:id(el),pai:el.dataset.orgPai,w:el.offsetWidth,h:el.offsetHeight}));
      if(dados.some(n=>!n.w||!n.h))return;
      var plano=planejarRamos(dados,gap,vertical,raizNo.offsetHeight+vertical+padding);
      if(plano.posicoes.size!==cards.length)return;
      var natural=Math.max(raizNo.offsetWidth+padding*2,Math.ceil(plano.largura)+padding*2);
      arvore.dataset.orgNatural=String(natural);
      var largura=Math.max(area.clientWidth/zoom,natural);
      var deslocamento=(largura-plano.largura)/2;
      var primeira=!arvore.classList.contains("org-layout-fluido");
      arvore.classList.remove("org-layout-ramos");arvore.classList.add("org-layout-fluido");
      arvore.style.width=largura+"px";arvore.style.zoom=zoom;
      raiz.style.left=(largura-raizNo.offsetWidth)/2+"px";raiz.style.top=padding+"px";
      var altura=raizNo.offsetHeight+padding*2;
      cards.forEach(function(el){
        var pos=plano.posicoes.get(id(el));
        el.style.left=(pos.x+deslocamento)+"px";el.style.top=pos.y+"px";
        altura=Math.max(altura,pos.y+el.offsetHeight+padding);
      });
      arvore.style.height=Math.ceil(altura)+"px";
      if(primeira&&!instantaneo&&!p)area.scrollLeft=Math.max(0,(largura*zoom-area.clientWidth)/2);
      desenharConexoes(arvore);
      var label=area.querySelector("[data-org-zoom-label]");if(label)label.textContent=Math.round(zoom*100)+"%";
    });
  }
  function animar(bloco){
    var anterior=instantaneo;instantaneo=null;
    var area=bloco.querySelector(".organograma"),arvore=areaArvore(area);
    if(!area||!arvore||!anterior)return;
    area.scrollLeft=anterior.scroll;
    if(matchMedia("(prefers-reduced-motion: reduce)").matches||anterior.zoom!==zoom){desenharConexoes(arvore);return;}
    var mudou=false;
    area.querySelectorAll(".org-equipe[data-org-pai]").forEach(function(el){
      var a=anterior.cards.get(id(el));if(!a)return;
      var b=el.getBoundingClientRect(),dx=(a.left-b.left)/zoom,dy=(a.top-b.top)/zoom;
      if(Math.abs(dx)+Math.abs(dy)<2)return;
      mudou=true;
      el.animate([{transform:"translate("+dx+"px,"+dy+"px)"},{transform:"translate(0,0)"}],{duration:240,easing:"cubic-bezier(.2,.7,.2,1)"});
    });
    if(mudou){
      cancelAnimationFrame(animando);var inicio=performance.now();
      function tick(){if(!arvore.isConnected)return;desenharConexoes(arvore);if(performance.now()-inicio<270)animando=requestAnimationFrame(tick);}
      animando=requestAnimationFrame(tick);
    }else desenharConexoes(arvore);
  }
  function mudarZoom(area,novo){
    var arvore=areaArvore(area);if(!arvore)return;
    var centro=(area.scrollLeft+area.clientWidth/2)/Math.max(1,arvore.offsetWidth*zoom);
    zoom=Math.max(.2,Math.min(1.25,novo));
    desenharFios();
    area.scrollLeft=Math.max(0,centro*arvore.offsetWidth*zoom-area.clientWidth/2);
  }
  document.addEventListener("click",function(e){
    var b=e.target.closest("[data-org-zoom]");if(!b)return;
    var area=b.closest(".organograma"),arvore=areaArvore(area);if(!arvore)return;
    var modo=b.dataset.orgZoom;
    mudarZoom(area,modo==="fit"?Math.min(1,area.clientWidth/(Number(arvore.dataset.orgNatural)||arvore.offsetWidth)):modo==="mais"?zoom+.1:zoom-.1);
    b.blur();
  });
  // Navegação por arraste do fundo, inclusive para usuários somente leitura.
  document.addEventListener("pointerdown",function(e){
    if(p||ocupado||pan||e.button!==0||!e.isPrimary)return;
    var area=e.target.closest(".organograma"),arvore=areaArvore(area);
    if(!arvore||!arvore.contains(e.target)||e.target.closest(".org-equipe,.org-raiz,a,button"))return;
    var sc=area.parentElement;
    while(sc&&sc!==document.body&&!(sc.scrollHeight>sc.clientHeight+2&&/auto|scroll/.test(getComputedStyle(sc).overflowY)))sc=sc.parentElement;
    sc=sc&&sc!==document.body?sc:document.scrollingElement;
    pan={area,sc,id:e.pointerId,x:e.clientX,y:e.clientY,left:area.scrollLeft,top:sc?.scrollTop||0,bloco:area.closest("[data-vivo]")};
    if(pan.bloco)pan.bloco.setAttribute("data-segurar","");
    area.classList.add("org-pan");try{area.setPointerCapture(e.pointerId);}catch(_){}
    e.preventDefault();
  });
  document.addEventListener("pointermove",function(e){
    if(!pan||pan.id!==e.pointerId)return;
    pan.area.scrollLeft=pan.left+pan.x-e.clientX;if(pan.sc)pan.sc.scrollTop=pan.top+pan.y-e.clientY;e.preventDefault();
  });
  function fimPan(e){if(!pan||(e&&pan.id!==e.pointerId))return;pan.area.classList.remove("org-pan");try{pan.area.releasePointerCapture(pan.id);}catch(_){}var anterior=pan;pan=null;liberar(anterior);}
  document.addEventListener("pointerup",fimPan);document.addEventListener("pointercancel",fimPan);window.addEventListener("blur",()=>fimPan());
  var agendado=0;
  function agendarLayout(){if(!agendado)agendado=requestAnimationFrame(function(){agendado=0;desenharFios();});}
  var observador=window.ResizeObserver?new ResizeObserver(agendarLayout):null;
  function observar(){
    if(observador){observador.disconnect();document.querySelectorAll(".organograma,.org-equipe[data-org-pai],.org-raiz .org-no").forEach(el=>observador.observe(el));}
    agendarLayout();
  }
  observar();
  window.addEventListener("resize",agendarLayout);
  document.addEventListener("vivo:depois",function(e){
    if(!e.target.querySelector?.(".organograma"))return;
    desenharFios();animar(e.target);observar();
  },true);
  window.addEventListener("load",agendarLayout);
  if(document.fonts)document.fonts.ready.then(agendarLayout);
})();
