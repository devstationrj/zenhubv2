// A pesquisa anônima em jeito de jogo (10/11/2026), sobre o formulário pronto de
// templates/contas/pesquisa.html. Fases num mapa de constelação, XP, nível,
// "+100 XP" a cada resposta, conquistas e a chuva de estrelas no fim.
//
// O envio continua sendo o POST do formulário, com o _csrf: este arquivo só
// redesenha as perguntas e manda os mesmos campos. Sem framer-motion: CSS e
// requestAnimationFrame. Mudou as perguntas? Mude também o template.
//
// Depois de mexer: `npm run build` (gera static/js/pesquisa-react.js).

import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

const FASES = [
  { nome: "Ponto de partida", desc: "Duas perguntas para medir a temperatura geral.", perguntas: [
    { id: "satisfacao", tipo: "estrelas", texto: "Quanto você está satisfeito em trabalhar aqui hoje?" },
    { id: "enps", tipo: "escala", texto: "De 0 a 10, quanto você indicaria a Zen para um amigo trabalhar?" },
  ] },
  { nome: "Equipe", desc: "Como é o dia a dia com as pessoas ao seu redor.", perguntas: [
    { id: "clima", tipo: "estrelas", texto: "Como está o clima com a equipe?" },
    { id: "lideranca", tipo: "estrelas", texto: "A liderança deixa claro o que se espera de você?" },
    { id: "reconhecimento", tipo: "estrelas", texto: "Você se sente reconhecido pelo que entrega?" },
  ] },
  { nome: "Mensagem final", desc: "Uma pergunta sobre o plano de saúde e, se quiser, uma mensagem: ela vale bônus.", perguntas: [
    { id: "plano", tipo: "cartas", texto: "Você participa do plano de saúde da empresa?", opcoes: [
      ["Participo", "Estou no plano hoje"], ["Não participo", "E não tenho interesse agora"],
      ["Quero participar", "Gostaria de entrar no plano"], ["Prefiro não responder", "Tudo bem também"],
    ] },
    { id: "comentario", tipo: "texto", opcional: true, texto: "O que faria seu trabalho ficar melhor?",
      dica: "Escreva 40 caracteres ou mais para ganhar a conquista Voz ativa." },
  ] },
];
const TODAS = FASES.flatMap((f) => f.perguntas);
const ROTULOS = ["Muito ruim", "Ruim", "Razoável", "Bom", "Excelente"];
const XP_RESPOSTA = 100, XP_VOZ = 250, XP_NIVEL = 400;
const ESTRELA = "M12 2.6l2.8 6 6.6.7-4.9 4.5 1.4 6.5L12 17l-5.9 3.3 1.4-6.5L2.6 9.3l6.6-.7z";

const respondida = (p, r) => (p.tipo === "texto" ? (r[p.id] || "").trim().length > 0 : r[p.id] !== undefined && r[p.id] !== null && r[p.id] !== "");
const voz = (r) => (r.comentario || "").trim().length >= 40;
const xpDe = (r) => TODAS.filter((p) => respondida(p, r)).length * XP_RESPOSTA + (voz(r) ? XP_VOZ : 0);
const CONQUISTAS = [
  ["Primeiro passo", (r) => TODAS.some((p) => respondida(p, r))],
  ["Sem rodeios", (r) => r.enps !== undefined && r.enps !== null],
  ["Bem cuidado", (r) => Boolean(r.plano)],
  ["Voz ativa", voz],
  ["Zerou o mapa", (r) => TODAS.every((p) => respondida(p, r))],
];
const faseCompleta = (i, r) => FASES[i].perguntas.filter((p) => !p.opcional).every((p) => respondida(p, r));
const semMovimento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** O número que conta até o valor novo. */
function Contador({ valor }) {
  const [mostrado, setMostrado] = useState(valor);
  const de = useRef(valor);
  useEffect(() => {
    if (semMovimento()) { setMostrado(valor); de.current = valor; return undefined; }
    const inicio = performance.now();
    const origem = de.current;
    let quadro;
    const passo = (t) => {
      const k = Math.min(1, (t - inicio) / 450);
      setMostrado(Math.round(origem + (valor - origem) * (1 - (1 - k) ** 3)));
      if (k < 1) quadro = requestAnimationFrame(passo);
      else de.current = valor;
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [valor]);
  return <>{mostrado}</>;
}

function Estrelas({ p, valor, escolher }) {
  const [sobre, setSobre] = useState(0);
  const aceso = sobre || valor || 0;
  return (
    <div className="pq-estrelas-jogo" role="radiogroup" aria-label={p.texto} onMouseLeave={() => setSobre(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={valor === n} aria-label={`${n} de 5: ${ROTULOS[n - 1]}`}
          className={n <= aceso ? "on" : ""} onMouseEnter={() => setSobre(n)} onClick={(e) => escolher(n, e)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ESTRELA} /></svg>
        </button>
      ))}
      <span className="pq-rotulo">{aceso ? ROTULOS[aceso - 1] : "Escolha de 1 a 5"}</span>
    </div>
  );
}

function Pergunta({ p, r, escolher, erro, limite }) {
  const valor = r[p.id];
  return (
    <div className={`pq-cartao${erro ? " com-erro" : ""}`}>
      <h3>{p.texto}{p.opcional && <small> (opcional)</small>}</h3>
      {p.tipo === "estrelas" && <Estrelas p={p} valor={valor} escolher={(v, e) => escolher(p.id, v, e)} />}
      {p.tipo === "escala" && (
        <div className="pq-escala-jogo" role="radiogroup" aria-label={p.texto}>
          {Array.from({ length: 11 }, (_, n) => (
            <button key={n} type="button" role="radio" aria-checked={valor === n} className={`peca${valor === n ? " on" : ""}`}
              onClick={(e) => escolher(p.id, n, e)}>{n}</button>
          ))}
          <span className="pq-escala-pe"><span>nada provável</span><span>muito provável</span></span>
        </div>
      )}
      {p.tipo === "cartas" && (
        <div className="pq-cartas" role="radiogroup" aria-label={p.texto}>
          {p.opcoes.map(([v, d]) => (
            <button key={v} type="button" role="radio" aria-checked={valor === v} className={`peca${valor === v ? " on" : ""}`}
              onClick={(e) => escolher(p.id, v, e)}><b>{v}</b><small>{d}</small></button>
          ))}
        </div>
      )}
      {p.tipo === "texto" && (
        <>
          <textarea rows={4} maxLength={limite} value={valor || ""} aria-label={p.texto}
            onChange={(e) => escolher(p.id, e.target.value, null)} />
          <p className="pq-dica">{p.dica} <span>{(valor || "").length}/{limite}</span></p>
        </>
      )}
      {erro && <p className="pq-erro">{erro}</p>}
    </div>
  );
}

function Pesquisa({ acao, csrf, erros, valoresIniciais, erroGeral, limite }) {
  const [r, setR] = useState(() => Object.fromEntries(Object.entries(valoresIniciais).filter(([, v]) => v !== null)));
  const [fase, setFase] = useState(() => {
    const primeira = FASES.findIndex((f) => f.perguntas.some((p) => erros[p.id]));
    return primeira >= 0 ? primeira : 0;
  });
  const [flutuantes, setFlutuantes] = useState([]);
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);
  const ganhas = useRef(new Set(CONQUISTAS.filter(([, t]) => t(r)).map(([n]) => n)));
  const palco = useRef(null);

  const xp = xpDe(r);
  const nivel = Math.floor(xp / XP_NIVEL) + 1;
  const noNivel = ((xp % XP_NIVEL) / XP_NIVEL) * 100;

  const escolher = (id, valor, evento) => {
    const novo = { ...r, [id]: valor };
    const ganho = xpDe(novo) - xp;
    setR(novo);
    if (ganho > 0 && evento && palco.current) {
      const caixa = palco.current.getBoundingClientRect();
      const x = evento.clientX ? evento.clientX - caixa.left : caixa.width / 2;
      const y = evento.clientY ? evento.clientY - caixa.top : 40;
      const chave = Math.random();
      setFlutuantes((l) => [...l, { chave, x, y, texto: `+${ganho} XP` }]);
      setTimeout(() => setFlutuantes((l) => l.filter((f) => f.chave !== chave)), 900);
    }
    const nova = CONQUISTAS.find(([n, t]) => !ganhas.current.has(n) && t(novo));
    if (nova) {
      ganhas.current.add(nova[0]);
      setAviso(`Conquista: ${nova[0]}`);
      setTimeout(() => setAviso(""), 2200);
    }
  };

  const ultima = fase === FASES.length - 1;
  const pronta = faseCompleta(fase, r);
  const tudo = FASES.every((_, i) => faseCompleta(i, r));
  const ir = (i) => { setFase(i); palco.current?.scrollIntoView({ behavior: semMovimento() ? "auto" : "smooth", block: "start" }); };

  return (
    <form method="post" action={acao} className="pq-jogo" onSubmit={() => setEnviando(true)}>
      <input type="hidden" name="_csrf" value={csrf} />
      {TODAS.map((p) => <input key={p.id} type="hidden" name={p.id} value={r[p.id] ?? ""} />)}

      {erroGeral && <div className="login-erro" role="alert">{erroGeral}</div>}

      <div className="pq-hud">
        <span className="pq-nivel">Nível <b><Contador valor={nivel} /></b></span>
        <span className="pq-barra" role="progressbar" aria-label="XP no nível" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(noNivel)}>
          <i style={{ width: `${noNivel}%` }} />
        </span>
        <span className="pq-xp"><b><Contador valor={xp} /></b> XP</span>
      </div>

      <ol className="pq-mapa" aria-label="Fases">
        {FASES.map((f, i) => (
          <li key={f.nome} className={`${i === fase ? "atual" : ""}${faseCompleta(i, r) ? " feita" : ""}`}>
            <button type="button" onClick={() => ir(i)} aria-current={i === fase ? "step" : undefined}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ESTRELA} /></svg>
              <span>{f.nome}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="pq-palco" ref={palco}>
        <div className="pq-fase-cabeca" key={fase}>
          <h2>{FASES[fase].nome}</h2>
          <p>{FASES[fase].desc}</p>
        </div>
        <div className="pq-perguntas" key={`p${fase}`}>
          {FASES[fase].perguntas.map((p) => (
            <Pergunta key={p.id} p={p} r={r} escolher={escolher} erro={erros[p.id]} limite={limite} />
          ))}
        </div>
        {flutuantes.map((f) => (
          <span key={f.chave} className="pq-flutua" style={{ left: f.x, top: f.y }} aria-hidden="true">{f.texto}</span>
        ))}
      </div>

      <div className="pq-nav">
        {fase > 0 && <button type="button" className="botao neutro" onClick={() => ir(fase - 1)}>Voltar</button>}
        {!ultima && <button type="button" className="botao" disabled={!pronta} onClick={() => ir(fase + 1)}>Próxima fase</button>}
        {ultima && (
          <button type="submit" className="botao grande" disabled={!tudo || enviando} aria-busy={enviando}>
            {enviando ? "Enviando…" : "Enviar resposta"}
          </button>
        )}
      </div>
      <p className="pq-conquista" role="status" aria-live="polite">{aviso}</p>
    </form>
  );
}

/** A chuva de estrelas do fim (só quando acabou de enviar). */
function chuva(alvo) {
  if (semMovimento()) return;
  const camada = document.createElement("div");
  camada.className = "pq-chuva";
  camada.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 40; i++) {
    const s = document.createElement("i");
    s.style.left = `${Math.random() * 100}%`;
    s.style.animationDelay = `${Math.random() * 1.2}s`;
    s.style.animationDuration = `${1.6 + Math.random() * 1.4}s`;
    s.style.setProperty("--tam", `${8 + Math.random() * 14}px`);
    camada.appendChild(s);
  }
  alvo.appendChild(camada);
  setTimeout(() => camada.remove(), 4000);
}

const ler = (texto, padrao) => { try { return JSON.parse(texto || ""); } catch { return padrao; } };
const raiz = document.querySelector("[data-pesquisa-react]");
if (raiz) {
  const d = raiz.dataset;
  createRoot(raiz).render(
    <Pesquisa acao={d.acao} csrf={d.csrf} erros={ler(d.erros, {})} valoresIniciais={ler(d.valores, {})}
      erroGeral={d.erroGeral} limite={Number(d.limite) || 1500} />,
  );
}
const fim = document.querySelector('[data-pesquisa-fim="agora"]');
if (fim) chuva(document.body);
