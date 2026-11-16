// Os gráficos das Métricas e da Visão geral em React (10/11/2026, pedido do
// Guilherme: "dashboards interativos, montanha e pizza", com o cartão que sobe
// no mouse como referência).
//
// O servidor continua mandando cada gráfico pronto (parciais/_montanha.html e
// parciais/_pizza.html, com a conta feita em backend/web/graficos.js): sem
// JavaScript o desenho, a legenda e a tabela "Ver os números" estão lá. Quando
// este arquivo carrega, o React assume o miolo de cada gráfico e acrescenta:
//   - MONTANHA: a linha que se desenha da esquerda e a área que sobe junto; a
//     mira que segue o mouse (ou ← → Home End com o gráfico em foco) com a
//     caixinha do valor; e, quando o tempo real traz número novo, a linha que
//     escorrega do desenho velho para o novo em vez de piscar.
//   - PIZZA (rosca): as fatias que se abrem; a fatia em foco salta para fora e o
//     miolo mostra o nome, o valor e a parte dela; na legenda, clicar num nome
//     tira (ou devolve) aquela parte da conta, e as porcentagens se refazem.
//   - NÚMEROS: os números grandes dos cartões contam até o valor; com número
//     novo, contam do velho para o novo.
//
// O tempo real troca o bloco inteiro (tempo-real.js): em vivo:antes os gráficos
// são desmontados e o que estava na tela fica guardado por chave; em vivo:depois
// são montados de novo e partem do guardado. A animação de entrada só acontece
// uma vez por gráfico na visita. prefers-reduced-motion: tudo aparece pronto.
//
// Texto que veio de plataforma é sempre texto (React escapa), nunca HTML.
// Mudou algo aqui? Rode `npm run build` (o navegador não lê .jsx).

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

const reduzido = () => Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
const lerJson = (texto, padrao) => { try { return JSON.parse(texto || ""); } catch { return padrao; } };
const suave = (t) => 1 - Math.pow(1 - t, 3); // desacelera no fim

/** Anima de `de` até `para` (números ou listas de números) e chama `passo` a cada quadro. */
function tween(de, para, duracao, passo) {
  if (reduzido() || duracao <= 0) { passo(para); return () => {}; }
  let quadro = 0;
  const inicio = performance.now();
  const lista = Array.isArray(para);
  const rodar = (agora) => {
    const t = Math.min(1, (agora - inicio) / duracao);
    const k = suave(t);
    passo(lista ? para.map((v, i) => (de[i] ?? 0) + (v - (de[i] ?? 0)) * k) : de + (para - de) * k);
    if (t < 1) quadro = requestAnimationFrame(rodar);
  };
  quadro = requestAnimationFrame(rodar);
  return () => cancelAnimationFrame(quadro);
}

// O que estava na tela antes de o tempo real trocar o bloco, por gráfico.
const guardados = new Map();
const jaEntraram = new Set();

/* ================================================================ MONTANHA */

function Montanha({ chave, pontos, moldura, titulo }) {
  const { largura, altura, esquerda, direita, topo, base, grade, eixoX, vazio } = moldura;
  const alvoY = useMemo(() => pontos.map((p) => p[1]), [pontos]);
  const anterior = guardados.get("m:" + chave);
  const mesmoTamanho = anterior && anterior.length === alvoY.length;
  const [ys, setYs] = useState(mesmoTamanho ? anterior : alvoY);
  const [indice, setIndice] = useState(null);
  const [entrando] = useState(() => !jaEntraram.has("m:" + chave) && !reduzido());
  const [pulsa, setPulsa] = useState(false);
  const svgRef = useRef(null);
  const linhaRef = useRef(null);
  const dicaRef = useRef(null);
  const palcoRef = useRef(null);
  const gradiente = "montanha-r-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");

  // Número novo: a linha escorrega do desenho velho para o novo, e a ponta pisca.
  useEffect(() => {
    jaEntraram.add("m:" + chave);
    const de = mesmoTamanho ? anterior : alvoY;
    const mudou = mesmoTamanho && de.some((v, i) => v !== alvoY[i]);
    const parar = tween(de, alvoY, mudou ? 700 : 0, (v) => { setYs(v); guardados.set("m:" + chave, v); });
    if (mudou) setPulsa(true);
    return parar;
  }, [alvoY]);

  // O comprimento da linha, para ela se desenhar da esquerda na primeira vez.
  useLayoutEffect(() => {
    if (entrando && linhaRef.current && linhaRef.current.getTotalLength) {
      linhaRef.current.style.setProperty("--comprimento", String(Math.ceil(linhaRef.current.getTotalLength())));
    }
  }, [entrando]);

  const coords = pontos.map((p, i) => [p[0], ys[i] ?? p[1]]);
  const linha = coords.map((c, i) => `${i ? "L" : "M"}${c[0]},${c[1]}`).join(" ");
  const area = coords.length ? `M${coords[0][0]},${base} ${coords.map((c) => `L${c[0]},${c[1]}`).join(" ")} L${coords.at(-1)[0]},${base} Z` : "";
  const ultimo = coords.at(-1);

  const maisPerto = (evento) => {
    const svg = svgRef.current;
    const matriz = svg && svg.getScreenCTM();
    if (!matriz || !pontos.length) return null;
    const pt = svg.createSVGPoint();
    pt.x = evento.clientX;
    pt.y = evento.clientY;
    const x = pt.matrixTransform(matriz.inverse()).x;
    let melhor = 0;
    for (let i = 1; i < pontos.length; i++) if (Math.abs(pontos[i][0] - x) < Math.abs(pontos[melhor][0] - x)) melhor = i;
    return melhor;
  };

  const teclas = (evento) => {
    if (!pontos.length) return;
    let i = indice ?? pontos.length - 1;
    if (evento.key === "ArrowLeft") i -= 1;
    else if (evento.key === "ArrowRight") i += 1;
    else if (evento.key === "Home") i = 0;
    else if (evento.key === "End") i = pontos.length - 1;
    else return;
    evento.preventDefault();
    setIndice(Math.max(0, Math.min(pontos.length - 1, i)));
  };

  // A caixinha fica sobre o ponto, sem sair do cartão.
  useLayoutEffect(() => {
    const dica = dicaRef.current;
    const svg = svgRef.current;
    const ponto = indice !== null ? coords[indice] : null;
    if (!ponto || !dica || !svg) return;
    const posicionar = () => {
      const retangulo = svg.getBoundingClientRect();
      const escala = retangulo.width / largura;
      const x = ponto[0] * escala;
      const y = ponto[1] * escala;
      const esquerdaDica = Math.max(0, Math.min(retangulo.width - dica.offsetWidth, x - dica.offsetWidth / 2));
      let topoDica = y - dica.offsetHeight - 12;
      if (topoDica < 0) topoDica = y + 14;
      topoDica = Math.max(0, Math.min(retangulo.height - dica.offsetHeight, topoDica));
      dica.style.transform = `translate(${Math.round(esquerdaDica)}px,${Math.round(topoDica)}px)`;
    };
    posicionar();
    if (typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(posicionar);
    observador.observe(svg);
    return () => observador.disconnect();
  });

  const p = indice !== null ? pontos[indice] : null;
  const c = indice !== null ? coords[indice] : null;
  const ultimoTexto = pontos.length ? `: último valor ${pontos.at(-1)[3]} em ${pontos.at(-1)[2]}` : "";

  return (
    <div ref={palcoRef} className={"montanha-palco" + (entrando ? " montanha-entrando" : "")}
      onPointerLeave={(e) => { if (document.activeElement !== svgRef.current) setIndice(null); else e.preventDefault(); }}>
      <svg ref={svgRef} viewBox={`0 0 ${largura} ${altura}`} role="img" tabIndex={0}
        aria-label={`${titulo}${ultimoTexto}.${pontos.length ? " Use as setas para percorrer." : " Sem dados."}`}
        onPointerMove={(e) => { const i = maisPerto(e); if (i !== null && i !== indice) setIndice(i); }}
        onFocus={() => setIndice(pontos.length ? pontos.length - 1 : null)} onBlur={() => setIndice(null)} onKeyDown={teclas}>
        <defs>
          <linearGradient id={gradiente} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="montanha-cor-topo" />
            <stop offset="1" className="montanha-cor-base" />
          </linearGradient>
        </defs>
        {grade.map((g, i) => (
          <g key={"g" + i}>
            <line className={"montanha-grade" + (i === 0 ? " base" : "")} x1={esquerda} x2={direita} y1={g.y} y2={g.y} />
            <text className="montanha-eixo" x={esquerda - 8} y={g.y + 4} textAnchor="end">{g.texto}</text>
          </g>
        ))}
        {eixoX.map((r, i) => (
          <text key={"x" + i} className="montanha-eixo" x={r.x} y={base + 18}
            textAnchor={i === eixoX.length - 1 ? "end" : i === 0 ? "start" : "middle"}>{r.texto}</text>
        ))}
        {vazio ? (
          <path className="montanha-linha zero" d={linha} />
        ) : (
          <>
            <path className="montanha-area" d={area} fill={`url(#${gradiente})`} />
            <path ref={linhaRef} className="montanha-linha" d={linha} />
            {ultimo && <circle className={"montanha-fim" + (pulsa ? " pulsa" : "")} cx={ultimo[0]} cy={ultimo[1]} r="4" onAnimationEnd={() => setPulsa(false)} />}
          </>
        )}
        {c && (
          <>
            <line className="montanha-mira" x1={c[0]} x2={c[0]} y1={topo} y2={base} />
            <circle className="montanha-mira-ponto" cx={c[0]} cy={c[1]} r="4.5" />
          </>
        )}
      </svg>
      <div ref={dicaRef} className="montanha-dica" role="status" hidden={!p}>
        <strong>{p ? p[3] : ""}</strong>
        <span>{p ? p[2] : ""}</span>
      </div>
    </div>
  );
}

/* =================================================================== PIZZA */

const LADO = 200;
const RAIO = 92;
const MIOLO = 58;
const SALTO = 7; // quanto a fatia em foco sai do lugar

function polar(raio, angulo) {
  const rad = (angulo - 90) * (Math.PI / 180);
  return [LADO / 2 + raio * Math.cos(rad), LADO / 2 + raio * Math.sin(rad)];
}

/** O mesmo desenho de backend/web/graficos.js (caminhoDaFatia), feito no navegador para animar. */
function caminho(de, ate) {
  const f = (n) => Math.round(n * 10) / 10;
  if (ate - de <= 0.01) return "";
  if (ate - de >= 359.99) {
    const [ax, ay] = polar(RAIO, 0);
    const [bx, by] = polar(RAIO, 180);
    const [cx, cy] = polar(MIOLO, 0);
    const [dx, dy] = polar(MIOLO, 180);
    return `M${f(ax)},${f(ay)} A${RAIO},${RAIO} 0 1 1 ${f(bx)},${f(by)} A${RAIO},${RAIO} 0 1 1 ${f(ax)},${f(ay)} Z `
      + `M${f(cx)},${f(cy)} A${MIOLO},${MIOLO} 0 1 0 ${f(dx)},${f(dy)} A${MIOLO},${MIOLO} 0 1 0 ${f(cx)},${f(cy)} Z`;
  }
  const grande = ate - de > 180 ? 1 : 0;
  const [x1, y1] = polar(RAIO, de);
  const [x2, y2] = polar(RAIO, ate);
  const [x3, y3] = polar(MIOLO, ate);
  const [x4, y4] = polar(MIOLO, de);
  return `M${f(x1)},${f(y1)} A${RAIO},${RAIO} 0 ${grande} 1 ${f(x2)},${f(y2)} L${f(x3)},${f(y3)} A${MIOLO},${MIOLO} 0 ${grande} 0 ${f(x4)},${f(y4)} Z`;
}

const formatadores = {
  inteiro: new Intl.NumberFormat("pt-BR"),
  decimal: new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }),
  reais: new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }),
};
const porcento = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

// O valor inteiro continua na legenda e na tabela. No miolo, apenas o texto que
// ultrapassa a abertura da rosca é comprimido, sem cortar algarismos ou fatias.
function TextoNoMiolo({ texto, className, y }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const elemento = ref.current;
    if (!elemento || !elemento.getComputedTextLength) return;
    let montado = true;
    const ajustar = () => {
      if (!montado) return;
      elemento.removeAttribute("textLength");
      if (elemento.getComputedTextLength() > 100) elemento.setAttribute("textLength", "100");
    };
    ajustar();
    // A fonte do painel pode terminar de carregar depois da primeira medição.
    document.fonts?.ready.then(ajustar);
    return () => { montado = false; };
  }, [texto]);
  return <text ref={ref} className={className} x={LADO / 2} y={y} textAnchor="middle" lengthAdjust="spacingAndGlyphs">{texto}</text>;
}

/** Os ângulos finais de cada fatia (as de fora ficam com 0 grau, no lugar onde estariam). */
function angulos(fatias, fora) {
  const total = fatias.reduce((s, f, i) => s + (fora.has(i) ? 0 : f.valor), 0);
  let a = 0;
  return fatias.flatMap((f, i) => {
    const parte = total && !fora.has(i) ? (f.valor / total) * 360 : 0;
    const de = a;
    a += parte;
    return [de, a];
  });
}

function Pizza({ chave, dados, titulo }) {
  const { fatias, unidade, formato } = dados;
  const [fora, setFora] = useState(() => new Set());
  const [foco, setFoco] = useState(null);
  const alvo = useMemo(() => angulos(fatias, fora), [fatias, fora]);
  const guardado = guardados.get("p:" + chave);
  const primeira = !jaEntraram.has("p:" + chave) && !reduzido();
  // Na primeira vez a rosca se abre a partir do meio-dia (todas as fatias com 0 grau).
  const [atual, setAtual] = useState(() => (guardado && guardado.length === alvo.length ? guardado : primeira ? alvo.map(() => 0) : alvo));
  const atualRef = useRef(atual);
  atualRef.current = atual;

  useEffect(() => {
    jaEntraram.add("p:" + chave);
    return tween(atualRef.current, alvo, primeira && !fora.size ? 900 : 450, (v) => { setAtual(v); guardados.set("p:" + chave, v); });
  }, [alvo]);

  const visiveis = fatias.filter((_, i) => !fora.has(i));
  const soma = visiveis.reduce((s, f) => s + f.valor, 0);
  const fmt = formatadores[formato] || formatadores.inteiro;
  const parte = (f) => (soma ? f.valor / soma : 0);

  const alternar = (i) => {
    const novo = new Set(fora);
    if (novo.has(i)) novo.delete(i);
    // Sempre sobra pelo menos uma parte: uma pizza vazia não diz nada.
    else if (fatias.length - novo.size > 1) novo.add(i);
    setFora(novo);
    if (novo.has(i) && foco === i) setFoco(null);
  };

  const teclas = (evento) => {
    const ativas = fatias.map((_, i) => i).filter((i) => !fora.has(i));
    if (!ativas.length) return;
    const pos = foco === null ? -1 : ativas.indexOf(foco);
    if (evento.key === "ArrowRight" || evento.key === "ArrowDown") setFoco(ativas[(pos + 1) % ativas.length]);
    else if (evento.key === "ArrowLeft" || evento.key === "ArrowUp") setFoco(ativas[(pos - 1 + ativas.length) % ativas.length]);
    else if (evento.key === "Escape") setFoco(null);
    else return;
    evento.preventDefault();
  };

  const emFoco = foco !== null && !fora.has(foco) ? fatias[foco] : null;
  const descricao = visiveis.map((f) => `${f.nome} ${porcento.format(parte(f))}`).join(", ");

  // O React desenha dentro do .pizza-corpo do servidor: rosca e legenda lado a lado.
  return (
    <>
      <svg className="pizza-rosca" viewBox={`0 0 ${LADO} ${LADO}`} role="img" tabIndex={0}
        aria-label={`${titulo}: ${descricao}. Use as setas para percorrer as partes.`}
        onKeyDown={teclas} onBlur={() => setFoco(null)} onPointerLeave={() => setFoco(null)}>
        {fatias.map((f, i) => {
          const de = atual[i * 2] ?? 0;
          const ate = atual[i * 2 + 1] ?? 0;
          const d = caminho(de, ate);
          if (!d) return null;
          const meio = (de + ate) / 2;
          const [dx, dy] = foco === i ? polar(SALTO, meio).map((v) => v - LADO / 2) : [0, 0];
          return (
            <path key={f.nome} className={`pizza-fatia cor-${f.cor}` + (foco !== null && foco !== i ? " apagada" : "")} d={d}
              style={{ transform: `translate(${dx}px,${dy}px)` }}
              onPointerEnter={() => setFoco(i)} onClick={() => setFoco(foco === i ? null : i)} />
          );
        })}
        <TextoNoMiolo className="pizza-miolo-valor" y={LADO / 2 + (emFoco ? -4 : 2)}
          texto={emFoco ? porcento.format(parte(emFoco)) : fmt.format(soma)} />
        <TextoNoMiolo className="pizza-miolo-rotulo" y={LADO / 2 + (emFoco ? 14 : 22)}
          texto={emFoco ? (emFoco.nome.length > 16 ? emFoco.nome.slice(0, 15) + "…" : emFoco.nome) : unidade} />
        {emFoco && <TextoNoMiolo className="pizza-miolo-rotulo" y={LADO / 2 + 30} texto={emFoco.texto} />}
      </svg>
      <ul className="pizza-legenda">
        {fatias.map((f, i) => {
          const desligada = fora.has(i);
          return (
            <li key={f.nome} className={(foco === i ? "realce" : "") + (desligada ? " fora" : "")}
              onPointerEnter={() => !desligada && setFoco(i)} onPointerLeave={() => setFoco(null)}>
              <button type="button" className="pizza-item" aria-pressed={!desligada}
                title={`${f.nome}: ${f.texto}. ${f.dentro ? f.dentro.join(", ") + ". " : ""}${desligada ? "Devolver à conta" : "Tirar da conta"}`}
                onClick={() => alternar(i)} onFocus={() => !desligada && setFoco(i)} onBlur={() => setFoco(null)}>
                <i className={`pizza-cor cor-${f.cor}`} aria-hidden="true" />
                <span className="pizza-nome">{f.nome}</span>
                <b>{f.texto}</b>
                <small>{desligada ? "fora" : porcento.format(parte(f))}</small>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/* ================================================================= NÚMEROS */

// Um número em português dentro de um texto: "1.284", "R$ 4.800", "34,5%", "3,2".
const NUMERO = /-?\d{1,3}(?:\.\d{3})+(?:,\d+)?|-?\d+(?:,\d+)?/;

function lerNumero(texto) {
  const m = NUMERO.exec(texto);
  if (!m) return null;
  const casas = (m[0].split(",")[1] || "").length;
  const valor = Number(m[0].replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(valor)) return null;
  return { valor, casas, antes: texto.slice(0, m.index), depois: texto.slice(m.index + m[0].length) };
}

const contando = new WeakMap();

function contar(el) {
  // Só o número sozinho no elemento (sem filhos): nomes ("Ana") e tempos ("1h05") ficam como estão.
  if (el.children.length || contando.has(el)) return;
  const texto = el.textContent;
  if (/\d+h\d|\bmin\b/.test(texto)) return;
  const lido = lerNumero(texto);
  if (!lido) return;
  const chave = "n:" + (el.closest("[data-fonte]")?.getAttribute("data-fonte") || "") + ":" + (el.parentElement?.textContent || "").replace(/\s+/g, " ").replace(texto, "").slice(0, 60);
  const de = guardados.has(chave) ? guardados.get(chave) : (jaEntraram.has(chave) ? lido.valor : 0);
  guardados.set(chave, lido.valor);
  jaEntraram.add(chave);
  if (de === lido.valor) return;
  const f = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: lido.casas, maximumFractionDigits: lido.casas });
  contando.set(el, true);
  el.setAttribute("aria-live", "off");
  tween(de, lido.valor, 800, (v) => {
    el.textContent = lido.antes + f.format(v) + lido.depois;
    if (v === lido.valor) { el.textContent = texto; contando.delete(el); }
  });
}

/* ================================================================ MONTAGEM */

const raizes = new Map();

function montarMontanha(figura) {
  const palco = figura.querySelector(".montanha-palco");
  if (!palco || raizes.has(palco)) return;
  const pontos = lerJson(figura.getAttribute("data-montanha"), null);
  const moldura = lerJson(figura.getAttribute("data-montanha-moldura"), null);
  if (!pontos || !moldura) return; // sem a moldura, fica o desenho do servidor
  const chave = figura.getAttribute("data-chave") || figura.querySelector("figcaption b")?.textContent || String(raizes.size);
  const titulo = figura.querySelector("figcaption b")?.textContent || "Gráfico";
  // O React troca o miolo: a mesma div, agora desenhada por ele.
  const lugar = document.createElement("div");
  lugar.className = "montanha-ilha";
  palco.replaceWith(lugar);
  const raiz = createRoot(lugar);
  raizes.set(lugar, raiz);
  raiz.render(<Montanha chave={chave} pontos={pontos} moldura={moldura} titulo={titulo} />);
}

function montarPizza(figura) {
  const corpo = figura.querySelector(".pizza-corpo");
  if (!corpo || raizes.has(corpo)) return;
  const dados = lerJson(figura.getAttribute("data-pizza"), null);
  if (!dados || !dados.fatias || !dados.fatias.length) return;
  const titulo = figura.querySelector("figcaption b")?.textContent || "Gráfico";
  const chave = figura.getAttribute("data-chave") || titulo;
  const raiz = createRoot(corpo);
  raizes.set(corpo, raiz);
  raiz.render(<Pizza chave={chave} dados={dados} titulo={titulo} />);
}

function montarTodos(escopo) {
  escopo.querySelectorAll("figure[data-montanha]").forEach(montarMontanha);
  escopo.querySelectorAll("figure[data-pizza]").forEach(montarPizza);
  escopo.querySelectorAll(".metricas-numero > b, .chcard dd, .montanha-destaque, .kpi .v").forEach(contar);
}

function desmontarTodos(escopo) {
  for (const [el, raiz] of raizes) {
    if (escopo.contains(el)) {
      raiz.unmount();
      raizes.delete(el);
    }
  }
}

function iniciar() {
  montarTodos(document);
  document.querySelectorAll("[data-vivo]").forEach((bloco) => {
    bloco.addEventListener("vivo:antes", () => desmontarTodos(bloco));
    bloco.addEventListener("vivo:depois", () => montarTodos(bloco));
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
else iniciar();
