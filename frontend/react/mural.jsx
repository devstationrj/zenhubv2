// O palco do Mural em React (03/11/2026, no modelo do portal do g1): o enquadramento
// com a ESTEIRA de todos os avisos passando sozinha em cima, o DESTAQUE grande à
// esquerda e os três IMPORTANTES à direita.
//
// O servidor continua mandando o palco pronto (parciais/_mural.html): sem JavaScript
// tudo aparece e cada cartão é um link. Quando este arquivo carrega, o React assume o
// palco (data-mural-react, com os dados em data-mural-dados) e acrescenta o que é
// movimento: a entrada em cascata dos cartões, a foto que cresce no hover, a esteira
// que anda e para quando o mouse está em cima ou algo dentro dela tem foco, e o
// pisca-pisca do destaque fixado.
//
// O tempo real troca o bloco inteiro: o palco é desmontado em vivo:antes e montado
// de novo em vivo:depois. prefers-reduced-motion deixa a esteira parada (rola à mão).
//
// Mudou algo aqui? Rode `npm run build` (o navegador não lê .jsx).

import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

const VELOCIDADE = 40; // px por segundo na esteira
const reduzido = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const dataCurta = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? `${m[3]}/${m[2]}` : ""; };

function FotoOuInicial({ aviso, classe }) {
  if (aviso.capa) return <img className={classe} src={`/media/${aviso.capa}`} alt="" loading="lazy" />;
  return <span className={`${classe} sem-capa`} aria-hidden="true"><b>{(aviso.titulo || "?").charAt(0).toUpperCase()}</b></span>;
}

function Chamadas({ linhas }) {
  if (!linhas || !linhas.length) return null;
  return <ul className="portal-chamadas">{linhas.map((l, i) => <li key={i}>{l}</li>)}</ul>;
}

function Autor({ aviso }) {
  return (
    <small className="portal-autor">
      {aviso.autor_foto ? <img className="avatar avatar-foto" src={`/media/${aviso.autor_foto}`} alt="" width={20} height={20} /> : <span className="avatar">{aviso.autor_iniciais || "?"}</span>}
      {aviso.autor || "alguém"}{aviso.autor_area ? ` · ${aviso.autor_area}` : ""} · {dataCurta(aviso.criado_em)}
    </small>
  );
}

/** O destaque: a capa (se houver) em cima, o título grande e as chamadas. */
function Principal({ aviso, entrou }) {
  return (
    <a className={`portal-principal ${aviso.capa ? "com-capa" : ""} ${entrou ? "entrou" : ""}`} href={aviso.link} style={{ "--i": 0 }}>
      {aviso.capa && <img className="portal-capa" src={`/media/${aviso.capa}`} alt="" loading="eager" />}
      <div className="portal-principal-texto">
        <span className={`portal-selo ${aviso.fixado ? "fixado" : ""}`}>
          {aviso.fixado ? <><i className="portal-pulso" aria-hidden="true" />Fixado</> : "Destaque"}
        </span>
        <h2>{aviso.titulo}</h2>
        <Chamadas linhas={aviso.linhas} />
        <Autor aviso={aviso} />
      </div>
    </a>
  );
}

/** Um importante: foto em cima, título e até duas chamadas. */
function Importante({ aviso, indice, entrou }) {
  return (
    <a className={`portal-importante ${entrou ? "entrou" : ""}`} href={aviso.link} style={{ "--i": indice }}>
      <FotoOuInicial aviso={aviso} classe="portal-importante-foto" />
      <div className="portal-importante-texto">
        <h3>{aviso.titulo}</h3>
        <Chamadas linhas={(aviso.linhas || []).slice(0, 2)} />
        <Autor aviso={aviso} />
      </div>
    </a>
  );
}

function Cartao({ aviso, copia }) {
  return (
    <a className="esteira-cartao" href={aviso.link} aria-hidden={copia ? "true" : undefined} tabIndex={copia ? -1 : undefined}>
      <FotoOuInicial aviso={aviso} classe="esteira-foto" />
      <span className="esteira-texto"><b>{aviso.titulo}</b><small>{aviso.autor || "alguém"} · {dataCurta(aviso.criado_em)}</small></span>
    </a>
  );
}

/**
 * A esteira: a lista duas vezes, lado a lado, e o trilho anda metade do próprio
 * comprimento em loop — quando a cópia chega onde a original estava, recomeça sem
 * salto. A duração vem da largura medida, para a velocidade ser a mesma em qualquer
 * tela. Com poucos cartões a lista é repetida até encher, para não sobrar vazio.
 */
function Esteira({ avisos }) {
  const trilho = useRef(null);
  const [duracao, setDuracao] = useState(0);
  const [parada, setParada] = useState(false);
  const semMovimento = reduzido();

  useEffect(() => {
    if (!trilho.current || semMovimento) return;
    const medir = () => setDuracao(trilho.current ? (trilho.current.scrollWidth / 2) / VELOCIDADE : 0);
    medir();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(medir) : null;
    if (ro) ro.observe(trilho.current);
    Array.from(trilho.current.querySelectorAll("img")).forEach((img) => { if (!img.complete) img.addEventListener("load", medir, { once: true }); });
    return () => { if (ro) ro.disconnect(); };
  }, [avisos, semMovimento]);

  if (!avisos.length) return null;
  const anda = !semMovimento && duracao > 0;
  const vezes = semMovimento ? 1 : Math.max(1, Math.ceil(6 / avisos.length));
  const fila = Array.from({ length: vezes }, () => avisos).flat();
  return (
    <section
      className={`esteira ${anda ? "andando" : ""} ${parada ? "parada" : ""}`}
      aria-label="Mais avisos"
      onMouseEnter={() => setParada(true)}
      onMouseLeave={() => setParada(false)}
      onFocus={() => setParada(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setParada(false); }}
    >
      <div className="esteira-trilho" ref={trilho} style={anda ? { "--duracao": `${duracao}s` } : undefined}>
        {fila.map((a, i) => <Cartao key={`${a.id}-${i}`} aviso={a} copia={i >= avisos.length} />)}
        {!semMovimento && fila.map((a, i) => <Cartao key={`copia-${a.id}-${i}`} aviso={a} copia />)}
      </div>
    </section>
  );
}

function Palco({ dados }) {
  const [entrou, setEntrou] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setEntrou(true));
    return () => cancelAnimationFrame(id);
  }, []);
  if (!dados.principal) return null;
  const importantes = dados.importantes || [];
  return (
    <>
      <Esteira avisos={dados.esteira || []} />
      <div className="portal">
      <div className="portal-esquerda">
        <Principal aviso={dados.principal} entrou={entrou} />
      </div>
      {importantes.length > 0 && (
        <div className="portal-direita">
          {importantes.map((a, i) => <Importante key={a.id} aviso={a} indice={i + 1} entrou={entrou} />)}
        </div>
      )}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ montagem

const raizes = new Map();

function montar(el) {
  if (raizes.has(el)) return;
  let dados;
  try { dados = JSON.parse(el.dataset.muralDados || "{}"); } catch { return; }
  const raiz = createRoot(el);
  raizes.set(el, raiz);
  raiz.render(<Palco dados={dados} />);
}

function desmontar(el) {
  const raiz = raizes.get(el);
  if (!raiz) return;
  raizes.delete(el);
  raiz.unmount();
}

function montarTodos(escopo) {
  (escopo || document).querySelectorAll("[data-mural-react]").forEach(montar);
}

function iniciar() {
  montarTodos(document);
  document.querySelectorAll(".mural[data-vivo]").forEach((bloco) => {
    bloco.addEventListener("vivo:antes", () => bloco.querySelectorAll("[data-mural-react]").forEach(desmontar));
    bloco.addEventListener("vivo:depois", () => montarTodos(bloco));
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
else iniciar();
