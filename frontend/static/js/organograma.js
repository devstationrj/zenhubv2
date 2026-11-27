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
    f.classList.add("org-fantasma");f.removeAttribute("data-org-equipe");f.removeAttribute("data-org-pessoa");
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
  // ---------------------------------------------------------------- os fios
  // As ligacoes do organograma (04/11/2026): cada nivel e uma fileira centrada, e de cada
  // equipe sai um cotovelo ate a de cima (data-org-pai; "raiz" = o bloco de quem
  // administra), desenhado num SVG por cima da arvore. Redesenha quando a tela muda de
  // tamanho e quando o tempo real troca o bloco. Vale para quem so le tambem.
  function desenharFios() {
    document.querySelectorAll("[data-org-fios]").forEach(function (svg) {
      var arvore = svg.closest(".org-arvore");
      if (!arvore) return;
      var caixa = arvore.getBoundingClientRect();
      // Medir a caixa real, não o SVG anterior: um SVG largo não deve alargar o layout.
      var largura = arvore.offsetWidth, altura = arvore.offsetHeight;
      svg.setAttribute("width", largura);
      svg.setAttribute("height", altura);
      svg.setAttribute("viewBox", "0 0 " + largura + " " + altura);
      var raizNo = arvore.querySelector("[data-org-raiz] .org-no");
      var nos = new Map();
      arvore.querySelectorAll("[data-org-pai]").forEach(function (el) {
        nos.set(el.getAttribute("data-org-equipe"),el);
      });
      var caminho = [];
      // Cada pai possui um único tronco e uma barra horizontal para todos os filhos.
      // As barras passam na faixa entre fileiras, nunca através dos cartões.
      arvore.querySelectorAll(".org-nivel").forEach(function (nivel) {
        var grupos = new Map();
        Array.from(nivel.children).filter(function (e) {return e.hasAttribute("data-org-pai");}).forEach(function (filho) {
          var pai = filho.getAttribute("data-org-pai");
          var alvo = pai === "raiz" ? raizNo : nos.get(pai);
          if (!alvo) return;
          if (!grupos.has(alvo)) grupos.set(alvo,[]);
          grupos.get(alvo).push(filho);
        });
        if (!grupos.size) return;
        var topo = nivel.getBoundingClientRect().top - caixa.top;
        var anterior = nivel.previousElementSibling;
        var base = anterior ? anterior.getBoundingClientRect().bottom - caixa.top : topo - 38;
        var entradas = Array.from(grupos.entries()).sort(function (a,b) {
          return a[0].getBoundingClientRect().left - b[0].getBoundingClientRect().left;
        });
        var faixas = [];
        var fmt = function (n) {return n.toFixed(1);};
        entradas.forEach(function (par) {
          var r = par[0].getBoundingClientRect();
          var x = r.left + r.width/2 - caixa.left;
          var filhos = par[1].map(function (f) {
            var fr=f.getBoundingClientRect();
            return {x:fr.left+fr.width/2-caixa.left,y:fr.top-caixa.top};
          });
          var xs=[x].concat(filhos.map(function(f){return f.x;}));
          var min=Math.min.apply(null,xs),max=Math.max.apply(null,xs);
          var faixa=faixas.findIndex(function (fim) {return fim+6<min;});
          if(faixa<0)faixa=faixas.length;
          faixas[faixa]=max;
          par._linha={x:x,y:r.bottom-caixa.top,filhos:filhos,min:min,max:max,faixa:faixa};
        });
        entradas.forEach(function (par) {
          var l=par._linha;
          var meio=base+(topo-base)*(l.faixa+1)/(faixas.length+1);
          caminho.push("M"+fmt(l.x)+" "+fmt(l.y)+"V"+fmt(meio));
          if(l.min!==l.max)caminho.push("M"+fmt(l.min)+" "+fmt(meio)+"H"+fmt(l.max));
          l.filhos.forEach(function(f){caminho.push("M"+fmt(f.x)+" "+fmt(meio)+"V"+fmt(f.y));});
        });
      });
      svg.innerHTML = caminho.length ? '<path d="' + caminho.join(" ") + '"/>' : "";
    });
  }
  desenharFios();
  window.addEventListener("resize", desenharFios);
  document.addEventListener("vivo:depois", desenharFios);
  if (window.ResizeObserver) {
    var observador = new ResizeObserver(desenharFios);
    document.querySelectorAll(".org-arvore").forEach(function (a) { observador.observe(a); });
    document.addEventListener("vivo:depois", function () { document.querySelectorAll(".org-arvore").forEach(function (a) { observador.observe(a); }); });
  }
  window.addEventListener("load", desenharFios);
})();
