// REFERÊNCIA (10/11/2026): o protótipo publicado como artifact do Claude. Não é carregado pelo Zen Plus.
// Leia docs/pesquisa-anonima/README.md: o db do artifact (window.claude.use) vira rotas do servidor.

// Pulso da Equipe — a pesquisa de satisfação gamificada da Zen, em React.
//
// Mesmo caminho da Central (frontend/react/*.jsx): este arquivo é empacotado
// pelo esbuild (construir.mjs) num JavaScript só, que o navegador lê.
// Animações com Motion (motion/react); quem pediu menos movimento no sistema
// recebe a versão sem animação (MotionConfig reducedMotion="user").
//
// Dados: capability `db` do artifact. A pesquisa é ANÔNIMA (10/11/2026):
// a resposta vai para anonimas/<id sorteado>, sem conta, sem área e sem data
// (só o mês). O vínculo "esta resposta é minha" fica apenas no canto
// privado de cada pessoa (data/users/<id>/pulso), que nem quem administra lê —
// é o que deixa a pessoa revisar a própria resposta no mesmo mês.
// Só quem administra lê anonimas/ (é o painel).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AnimatePresence, MotionConfig, animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";

/* ================== a pesquisa ================== */
const hoje = new Date();
const CICLO = hoje.getFullYear() + "-" + String(hoje.getMonth() + 1).padStart(2, "0");
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const nomeCiclo = (c) => { const [a, m] = c.split("-"); return MESES[+m - 1] + "/" + a; };
const ROTULOS5 = ["Muito ruim", "Ruim", "Razoável", "Bom", "Excelente"];

const FASES = [
  { id: "base", nome: "Ponto de partida", desc: "Duas perguntas para medir a temperatura geral.", perguntas: [
    { id: "satisfacao", tipo: "estrelas", texto: "Quanto você está satisfeito em trabalhar aqui hoje?", obrig: true },
    { id: "enps", tipo: "escala10", texto: "De 0 a 10, quanto você indicaria a Zen para um amigo trabalhar?", obrig: true },
  ] },
  { id: "equipe", nome: "Equipe", desc: "Como é o dia a dia com as pessoas ao seu redor.", perguntas: [
    { id: "clima", tipo: "estrelas", texto: "Como está o clima com a equipe?", obrig: true },
    { id: "lideranca", tipo: "estrelas", texto: "A liderança deixa claro o que se espera de você?", obrig: true },
    { id: "reconhecimento", tipo: "estrelas", texto: "Você se sente reconhecido pelo que entrega?", obrig: true },
  ] },
  { id: "mensagem", nome: "Mensagem final", desc: "Uma pergunta sobre o plano de saúde e, se quiser, uma mensagem: ela vale bônus.", perguntas: [
    { id: "plano", tipo: "cartas", texto: "Você participa do plano de saúde da empresa?", obrig: true,
      opcoes: [
        { v: "Participo", d: "Estou no plano hoje" },
        { v: "Não participo", d: "E não tenho interesse agora" },
        { v: "Quero participar", d: "Gostaria de entrar no plano" },
        { v: "Prefiro não responder", d: "Tudo bem também" },
      ] },
    { id: "comentario", tipo: "texto", texto: "O que faria seu trabalho ficar melhor?", obrig: false,
      dica: "Escreva 40 caracteres ou mais para ganhar a conquista Voz ativa." },
  ] },
];
const TODAS = FASES.flatMap((f) => f.perguntas);
const LIKERT = [
  ["satisfacao", "Satisfação geral"], ["clima", "Clima com a equipe"], ["lideranca", "Clareza da liderança"],
  ["reconhecimento", "Reconhecimento"],
];

/* ================== XP e conquistas ================== */
const XP_POR_RESPOSTA = 100, XP_BONUS_VOZ = 250, XP_CONCLUSAO = 300, XP_NIVEL = 400;
const respondida = (p, r) => {
  const v = r[p.id];
  if (p.tipo === "multipla") return Array.isArray(v) && v.length > 0;
  if (p.tipo === "texto") return typeof v === "string" && v.trim().length > 0;
  return v !== undefined && v !== null && v !== "";
};
const calcXP = (r, enviado) => {
  let xp = TODAS.filter((p) => respondida(p, r)).length * XP_POR_RESPOSTA;
  if ((r.comentario || "").trim().length >= 40) xp += XP_BONUS_VOZ;
  if (enviado) xp += XP_CONCLUSAO;
  return xp;
};
const XP_MAX = TODAS.length * XP_POR_RESPOSTA + XP_BONUS_VOZ + XP_CONCLUSAO;
const CONQUISTAS = [
  { id: "passo", nome: "Primeiro passo", desc: "Respondeu a primeira pergunta", teste: (r) => TODAS.some((p) => respondida(p, r)) },
  { id: "sincero", nome: "Sem rodeios", desc: "Deu nota de 0 a 10 para a Zen", teste: (r) => r.enps !== undefined },
  { id: "estrategista", nome: "Bem cuidado", desc: "Respondeu sobre o plano de saúde", teste: (r) => !!r.plano },
  { id: "voz", nome: "Voz ativa", desc: "Comentário com 40+ caracteres", teste: (r) => (r.comentario || "").trim().length >= 40 },
  { id: "completo", nome: "Zerou o mapa", desc: "Respondeu todas as perguntas", teste: (r) => TODAS.every((p) => respondida(p, r)) },
  { id: "missao", nome: "Missão cumprida", desc: "Enviou a pesquisa", teste: (r, e) => !!e },
];
const faseCompleta = (i, r) => FASES[i].perguntas.filter((p) => p.obrig).every((p) => respondida(p, r));

/* ================== ícones ================== */
const DESENHOS = {
  passo: <path d="M5 19c2-6 5-9 9-11M14 8l1-4 4 1M10 13l-3 1" />,
  sincero: <><circle cx="12" cy="12" r="8" /><path d="M8 12h8M12 8v8" /></>,
  estrategista: <><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 8v8M8 10.5l8 3" /></>,
  voz: <path d="M4 6h16v10H9l-5 4z" />,
  completo: <path d="M4 18L9 6l5 8 3-4 3 8z" />,
  missao: <path d="M12 2.6l2.8 6 6.6.7-4.9 4.5 1.4 6.5L12 17l-5.9 3.3 1.4-6.5L2.6 9.3l6.6-.7z" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  seta: <path d="M5 12h14M13 6l6 6-6 6" />,
  voltar: <path d="M19 12H5M11 6l-6 6 6 6" />,
  sol: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  lua: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  pulso: <path d="M3 12h4l2-5 4 10 2-5h6" />,
  mascara: <><path d="M3 7c3-1 6-1.5 9-1.5S18 6 21 7c0 6-3.5 10-9 10S3 13 3 7Z" /><path d="M7.5 10.5c.8-.6 2-.6 2.8 0M13.7 10.5c.8-.6 2-.6 2.8 0" /></>,
  relogio: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2h6" /></>,
};
const Icone = ({ nome, cheio, className }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}
    fill={cheio ? "currentColor" : "none"} stroke={cheio ? "none" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {DESENHOS[nome]}
  </svg>
);
const ESTRELA = "M12 2.6l2.8 6 6.6.7-4.9 4.5 1.4 6.5L12 17l-5.9 3.3 1.4-6.5L2.6 9.3l6.6-.7z";

/* ================== utilidades ================== */
const fmt1 = (n) => n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (n) => Math.round(n) + "%";
const media = (rows, k) => { const v = rows.map((r) => r[k]).filter((x) => typeof x === "number"); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

/** Um número que corre até o valor novo. */
function Contador({ valor, casas = 0, prefixoSinal = false }) {
  const reduz = useReducedMotion();
  const mv = useMotionValue(valor);
  const texto = useTransform(mv, (v) => {
    const s = casas ? fmt1(v) : String(Math.round(v));
    return prefixoSinal && Math.round(v) > 0 ? "+" + s : s;
  });
  useEffect(() => {
    if (reduz) { mv.set(valor); return; }
    const c = animate(mv, valor, { duration: 0.7, ease: [0.2, 0.9, 0.3, 1] });
    return () => c.stop();
  }, [valor, reduz]);
  return <motion.span>{texto}</motion.span>;
}

/* ================== céu (só no tema Noite) ================== */
function Ceu({ noite, explosoes }) {
  const ref = useRef(null);
  const faiscas = useRef([]);
  const reduz = useReducedMotion();
  useEffect(() => {
    const c = ref.current, cx = c.getContext("2d");
    let estrelas = [], raf = 0, vivo = true;
    const monta = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      c.width = innerWidth * dpr; c.height = innerHeight * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      estrelas = Array.from({ length: Math.round(innerWidth * innerHeight / 5200) }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: Math.random() * 1.2 + 0.2, f: Math.random() * 6.3, v: 0.4 + Math.random() }));
    };
    const quadro = (t) => {
      if (!vivo) return;
      cx.clearRect(0, 0, innerWidth, innerHeight);
      if (noite) for (const s of estrelas) {
        cx.globalAlpha = reduz ? 0.7 : 0.4 + 0.6 * Math.abs(Math.sin(t / 1000 * s.v * 0.6 + s.f));
        cx.fillStyle = "#fff"; cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, 6.3); cx.fill();
      }
      faiscas.current = faiscas.current.filter((p) => p.vida > 0);
      for (const p of faiscas.current) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.05; p.vx *= 0.99; p.vida--;
        cx.globalAlpha = Math.max(0, p.vida / p.max); cx.fillStyle = p.c;
        cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 6.3); cx.fill();
      }
      cx.globalAlpha = 1;
      raf = requestAnimationFrame(quadro);
    };
    monta(); raf = requestAnimationFrame(quadro);
    addEventListener("resize", monta);
    return () => { vivo = false; cancelAnimationFrame(raf); removeEventListener("resize", monta); };
  }, [noite, reduz]);
  useEffect(() => {
    if (!explosoes || reduz) return;
    const cores = noite ? ["#3b7bff", "#5c92ff", "#ffffff", "#a9c4ff"] : ["#0004f6", "#3b7bff", "#9fa9ff", "#0b1230"];
    const x = innerWidth / 2, y = Math.min(innerHeight * 0.3, 260);
    for (let i = 0; i < 170; i++) {
      const a = Math.random() * 6.3, v = 2 + Math.random() * 6;
      faiscas.current.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, r: 1 + Math.random() * 2.4, vida: 70 + Math.random() * 50, max: 120, c: cores[i % 4] });
    }
  }, [explosoes]);
  return <canvas ref={ref} aria-hidden="true" style={{ position: "fixed", inset: 0, width: "100%", height: "100%", zIndex: noite ? 0 : 50, pointerEvents: "none" }} />;
}

/* ================== avisos ================== */
function Avisos({ itens }) {
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence initial={false}>
        {itens.slice(-2).map((t) => (
          <motion.div key={t.id} className="toast" layout
            initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}>
            {t.icone && <Icone nome={t.icone} />}
            <div>{t.titulo && <>{t.titulo}<br /></>}<strong>{t.texto}</strong></div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/* +100 XP que sobe do ponto clicado */
function Flutuantes({ itens }) {
  return (
    <AnimatePresence>
      {itens.map((f) => (
        <motion.div key={f.id} className="xp-flutua" style={{ left: f.x, top: f.y }}
          initial={{ opacity: 0, y: 0, scale: 0.6 }} animate={{ opacity: 1, y: -34, scale: 1 }} exit={{ opacity: 0, y: -54 }}
          transition={{ type: "spring", stiffness: 300, damping: 18 }}>
          {f.txt}
        </motion.div>
      ))}
    </AnimatePresence>
  );
}

/* ================== missão ================== */
function Hud({ xp }) {
  const nivel = Math.floor(xp / XP_NIVEL) + 1, falta = XP_NIVEL - (xp % XP_NIVEL);
  const anterior = useRef(nivel);
  const [subiu, setSubiu] = useState(0);
  useEffect(() => { if (nivel > anterior.current) setSubiu((n) => n + 1); anterior.current = nivel; }, [nivel]);
  return (
    <div className="hud">
      <div className="nivel">
        <motion.div key={nivel} className="nivel-num" aria-hidden="true"
          initial={{ scale: subiu ? 1.6 : 1, opacity: subiu ? 0 : 1 }} animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 380, damping: 14 }}>{nivel}</motion.div>
        <div className="nivel-txt"><b>Nível {nivel}</b>{falta} XP para o próximo</div>
      </div>
      <div className="xp">
        <div className="xp-linha"><span>Experiência da missão</span><b><Contador valor={xp} /> XP</b></div>
        <div className="xp-barra" role="progressbar" aria-valuemin={0} aria-valuemax={XP_MAX} aria-valuenow={xp} aria-label="XP">
          <motion.i initial={false} animate={{ width: Math.min(100, xp / XP_MAX * 100) + "%" }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
        </div>
      </div>
      <AnimatePresence>
        {subiu > 0 && (
          <motion.div key={subiu} className="subiu" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 1.2 }} />
        )}
      </AnimatePresence>
    </div>
  );
}

function Constelacao({ fase, r, enviado, irPara }) {
  // As estrelas se espalham pela largura, em zigue-zague, quantas fases houver.
  const n = FASES.length;
  const xs = FASES.map((_, i) => (n < 2 ? 500 : 90 + (i * 820) / (n - 1)));
  const ys = FASES.map((_, i) => (i % 2 ? 36 : 76));
  return (
    <svg className="constelacao" viewBox="0 0 1000 120" role="group" aria-label="Mapa das fases">
      {FASES.slice(0, -1).map((_, i) => {
        const aceso = faseCompleta(i, r) && (fase > i || enviado);
        return (
          <g key={i}>
            <line className="traco" x1={xs[i]} y1={ys[i]} x2={xs[i + 1]} y2={ys[i + 1]} />
            <motion.line className="traco aceso" x1={xs[i]} y1={ys[i]} x2={xs[i + 1]} y2={ys[i + 1]}
              initial={false} animate={{ pathLength: aceso ? 1 : 0, opacity: aceso ? 1 : 0 }} transition={{ duration: 0.6, ease: "easeOut" }} />
          </g>
        );
      })}
      {FASES.map((f, i) => {
        const atual = i === fase;
        const feita = faseCompleta(i, r) && !atual && (i < fase || enviado);
        const alcancavel = i <= fase || FASES.slice(0, i).every((_, k) => faseCompleta(k, r));
        const ir = () => alcancavel && irPara(i);
        return (
          <g key={f.id} className={"no" + (alcancavel ? "" : " travado")} onClick={ir}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ir(); } }}
            tabIndex={alcancavel ? 0 : undefined} role={alcancavel ? "button" : undefined}
            aria-label={`Fase ${i + 1}: ${f.nome}${feita ? " (concluída)" : ""}`}>
            {atual && <circle className="halo" cx={xs[i]} cy={ys[i]} r="22" />}
            <motion.circle className={"estrela" + (atual ? " atual" : feita ? " feita" : "")} cx={xs[i]} cy={ys[i]}
              initial={false} animate={{ r: atual ? 11 : 8 }} transition={{ type: "spring", stiffness: 400, damping: 15 }} />
            <text className={atual ? "atual" : ""} x={xs[i]} y={ys[i] + (ys[i] < 60 ? -20 : 32)} textAnchor="middle">{f.nome}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Estrelas({ p, v, responder }) {
  const [sobre, setSobre] = useState(0);
  const mostra = sobre || v || 0;
  return (
    <div className="estrelas" role="radiogroup" aria-label={p.texto} onMouseLeave={() => setSobre(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <motion.button key={n} type="button" role="radio" aria-checked={v === n} aria-label={`${n} de 5, ${ROTULOS5[n - 1]}`}
          onMouseEnter={() => setSobre(n)} onClick={(e) => responder(p.id, n, e.currentTarget)}
          whileHover={{ scale: 1.12, rotate: -6 }} whileTap={{ scale: 0.85 }}>
          <motion.svg viewBox="0 0 24 24" aria-hidden="true"
            animate={v >= n ? { scale: [1, 1.35, 1] } : { scale: 1 }} transition={{ duration: 0.35, delay: v >= n ? (n - 1) * 0.04 : 0 }}>
            <path d={ESTRELA} style={{ fill: mostra >= n ? (sobre && !(v >= n) ? "var(--line-accent)" : "var(--accent)") : "var(--surface-3)" }} />
          </motion.svg>
        </motion.button>
      ))}
      <AnimatePresence mode="wait">
        {mostra > 0 && (
          <motion.span key={mostra} className="rotulo" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.12 }}>
            {ROTULOS5[mostra - 1]}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

function Pergunta({ p, r, responder, digitar }) {
  const v = r[p.id];
  let corpo = null;
  if (p.tipo === "estrelas") corpo = <Estrelas p={p} v={v} responder={responder} />;
  else if (p.tipo === "escala10") corpo = (
    <>
      <div className="escala" role="radiogroup" aria-label={p.texto}>
        {Array.from({ length: 11 }, (_, n) => (
          <motion.button key={n} type="button" role="radio" aria-checked={v === n} className={"peca" + (v === n ? " on" : "")}
            animate={v === n ? { y: [0, -6, 0] } : { y: 0 }} transition={{ duration: 0.3 }}
            onClick={(e) => responder(p.id, n, e.currentTarget)}>{n}</motion.button>
        ))}
      </div>
      <div className="escala-pontas"><span>Jamais indicaria</span><span>Indicaria com certeza</span></div>
    </>
  );
  else if (p.tipo === "multipla") {
    const sel = v || [];
    corpo = (
      <div className="opcoes">
        {p.opcoes.map((o) => {
          const on = sel.includes(o);
          return (
            <motion.button key={o} type="button" aria-pressed={on} className={"peca" + (on ? " on" : "")} layout
              onClick={(e) => {
                let novo = on ? sel.filter((x) => x !== o) : [...sel, o];
                if (novo.length > p.max) novo = novo.slice(-p.max);
                responder(p.id, novo, e.currentTarget);
              }}>
              <AnimatePresence initial={false}>
                {on && (
                  <motion.span initial={{ width: 0, opacity: 0 }} animate={{ width: 16, opacity: 1 }} exit={{ width: 0, opacity: 0 }} style={{ display: "inline-flex", overflow: "hidden" }}>
                    <Icone nome="check" className="marca-sel" />
                  </motion.span>
                )}
              </AnimatePresence>
              {o}
            </motion.button>
          );
        })}
      </div>
    );
  } else if (p.tipo === "unica" || p.tipo === "cartas") corpo = (
    <div className={"opcoes" + (p.tipo === "cartas" ? " cartas" : "")} role="radiogroup" aria-label={p.texto}>
      {p.opcoes.map((o) => {
        const val = o.v ?? o, on = v === val;
        return (
          <motion.button key={val} type="button" role="radio" aria-checked={on} className={"peca" + (on ? " on" : "")}
            animate={on && p.tipo === "cartas" ? { rotate: [0, -2, 2, 0] } : { rotate: 0 }} transition={{ duration: 0.35 }}
            onClick={(e) => responder(p.id, val, e.currentTarget)}>
            {p.tipo === "cartas" ? <><b>{val}</b><small>{o.d}</small></> : val}
          </motion.button>
        );
      })}
    </div>
  );
  else if (p.tipo === "texto") {
    const n = (v || "").trim().length;
    corpo = (
      <>
        <textarea maxLength={1500} placeholder="Escreva com liberdade." value={v || ""} onChange={(e) => digitar(p.id, e.target.value, e.target)} />
        <div className={"contador" + (n >= 40 ? " bonus" : "")}>{n >= 40 ? "Bônus de +250 XP garantido" : `${n} de 40 caracteres para o bônus`}</div>
        <div className="xp-barra" style={{ height: 4, marginTop: 6, background: "var(--surface-3)", maxWidth: 240 }}>
          <motion.i style={{ background: n >= 40 ? "var(--ok)" : "var(--accent)" }} initial={false} animate={{ width: Math.min(100, n / 40 * 100) + "%" }} />
        </div>
      </>
    );
  }
  return (
    <div className="perg">
      <h3>{p.texto}{!p.obrig && <span className="opcional">opcional</span>}</h3>
      {p.dica ? <p className="dica">{p.dica}</p> : p.tipo === "multipla" ? <p className="dica">Até {p.max}.</p> : null}
      {corpo}
    </div>
  );
}

function Missao({ estado, acoes }) {
  const { tela, fase, r, enviado, enviando, jaRespondeu, salvoNaNuvem, temDb, direcao } = estado;
  const reduz = useReducedMotion();
  const xp = calcXP(r, enviado);

  if (tela === "abertura") {
    return (
      <section className="abertura">
        <motion.h2 initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>Sua opinião vale XP</motion.h2>
        <p>Três fases rápidas sobre como está o trabalho aqui. Cada resposta rende experiência, e algumas escolhas desbloqueiam conquistas.</p>
        <div className="selos">
          <motion.div className="selo-info" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
            <span className="selo-icone"><Icone nome="mascara" /></span>
            <div><b>Anônima</b><span>A resposta é gravada sem o seu nome, sem a sua conta e sem data. Ninguém, nem a liderança, consegue saber quem respondeu o quê.</span></div>
          </motion.div>
          <motion.div className="selo-info" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18 }}>
            <span className="selo-icone"><Icone nome="relogio" /></span>
            <div><b>Temporária</b><span>Esta pesquisa fica no ar só por um período. Depois ela sai, e o painel guarda apenas os números somados.</span></div>
          </motion.div>
        </div>
        <div className="regras">
          {[[String(FASES.length), "fases"], ["2 min", "em média"], [XP_MAX + " XP", "possíveis"], [String(CONQUISTAS.length), "conquistas"]].map(([b, t], i) => (
            <motion.div key={t} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.07 }}><b>{b}</b>{t}</motion.div>
          ))}
        </div>
        <button className="botao grande" onClick={acoes.comecar}>
          {jaRespondeu ? "Revisar minhas respostas" : "Começar a missão"}<Icone nome="seta" />
        </button>
        {jaRespondeu && <p className="aviso">Você já respondeu o ciclo de {nomeCiclo(CICLO)}. Se mudar algo, a nova versão substitui a anterior.</p>}
        {!temDb && <p className="aviso">Nesta visualização as respostas não ficam salvas. Abra pelo link compartilhado, com sua conta, para enviar.</p>}
      </section>
    );
  }

  if (tela === "fim") {
    return (
      <>
        <Hud xp={xp} />
        <section className="fim">
          <motion.h2 initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 16 }}>Missão cumprida</motion.h2>
          <div className="xp-final"><Contador valor={xp} /> de {XP_MAX} XP</div>
          <p>{salvoNaNuvem ? "Suas respostas foram enviadas. Obrigado por dizer como está de verdade." : "Respostas registradas só nesta visualização: abra pelo link compartilhado para enviar."}</p>
          <div className="conquistas">
            {CONQUISTAS.map((c, i) => {
              const on = c.teste(r, true);
              return (
                <motion.div key={c.id} className={"conq" + (on ? " on" : "")}
                  initial={{ opacity: 0, y: 18, rotateX: 50 }} animate={{ opacity: on ? 1 : 0.5, y: 0, rotateX: 0 }}
                  transition={{ delay: 0.25 + i * 0.09, type: "spring", stiffness: 260, damping: 20 }}>
                  <Icone nome={c.id} /><b>{c.nome}</b><span>{c.desc}</span>
                </motion.div>
              );
            })}
          </div>
          <button className="botao neutro" onClick={acoes.revisar}><Icone nome="voltar" />Revisar respostas</button>
        </section>
      </>
    );
  }

  const f = FASES[fase], ultima = fase === FASES.length - 1;
  const faltam = f.perguntas.filter((p) => p.obrig && !respondida(p, r)).length;
  const deslize = reduz ? 0 : 60;
  return (
    <>
      <Hud xp={xp} />
      <Constelacao fase={fase} r={r} enviado={enviado} irPara={acoes.irPara} />
      <div className="fase-palco">
        <AnimatePresence mode="wait" custom={direcao} initial={false}>
          <motion.section key={f.id} className="fase" aria-labelledby="tf" custom={direcao}
            variants={{
              entra: (d) => ({ opacity: 0, x: d * deslize }),
              fica: { opacity: 1, x: 0 },
              sai: (d) => ({ opacity: 0, x: -d * deslize }),
            }}
            initial="entra" animate="fica" exit="sai" transition={{ type: "spring", stiffness: 360, damping: 34 }}>
            <div className="fase-cab"><h2 id="tf">{f.nome}</h2><small>Fase {fase + 1} de {FASES.length}</small></div>
            <p className="desc">{f.desc}</p>
            {f.perguntas.map((p) => <Pergunta key={p.id} p={p} r={r} responder={acoes.responder} digitar={acoes.digitar} />)}
            <div className="nav">
              {fase > 0 ? <button className="botao leve" onClick={acoes.voltar}><Icone nome="voltar" />Voltar</button> : <span />}
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <AnimatePresence mode="wait">
                  {faltam > 0 && (
                    <motion.span key={faltam} className="falta" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}>
                      {faltam === 1 ? "Falta 1 resposta" : `Faltam ${faltam} respostas`}
                    </motion.span>
                  )}
                </AnimatePresence>
                <motion.button className="botao" disabled={faltam > 0 || enviando} onClick={acoes.avancar}
                  animate={faltam === 0 && !reduz ? { scale: [1, 1.06, 1] } : { scale: 1 }} transition={{ duration: 0.4 }}>
                  {ultima ? (enviando ? "Enviando…" : "Enviar e concluir") : "Próxima fase"}<Icone nome={ultima ? "check" : "seta"} />
                </motion.button>
              </div>
            </div>
          </motion.section>
        </AnimatePresence>
      </div>
    </>
  );
}

/* ================== painel ================== */
function Barra({ largura, cor, tip, rotulo, mostraTip, atraso = 0, className, style }) {
  return (
    <motion.span className={"alvo " + (className || "")} tabIndex={0} aria-label={rotulo}
      style={{ background: cor, ...style }} initial={{ width: 0 }} animate={{ width: largura }}
      transition={{ type: "spring", stiffness: 120, damping: 22, delay: atraso }}
      onPointerMove={(e) => mostraTip(tip, e.clientX, e.clientY)} onPointerLeave={() => mostraTip(null)}
      onFocus={(e) => { const b = e.currentTarget.getBoundingClientRect(); mostraTip(tip, b.left + b.width / 2, b.top); }} onBlur={() => mostraTip(null)} />
  );
}

function BarrasH({ pares, total, unidade, mostraTip, sufixo, escalaMax }) {
  if (!pares.length) return <div className="vazio">Sem escolhas ainda.</div>;
  const mx = escalaMax || Math.max(...pares.map((p) => p[1]));
  return (
    <div className="hbarras">
      {pares.map(([nm, v, extra], i) => (
        <motion.div key={nm} className="hb" layout transition={{ type: "spring", stiffness: 300, damping: 30 }}>
          <div className="n">{nm}</div>
          <div className="t"><Barra largura={(v / mx * 100) + "%"} cor="var(--s-pos)" atraso={i * 0.04}
            tip={extra || <><b>{nm}</b><br />{v} {unidade} ({pct(v / total * 100)} das respostas)</>} rotulo={`${nm}: ${v}`} mostraTip={mostraTip} style={{ display: "block", height: "100%", borderRadius: "0 4px 4px 0" }} /></div>
          <div className="v">{sufixo ? sufixo(v) : <>{v} <small>{pct(v / total * 100)}</small></>}</div>
        </motion.div>
      ))}
    </div>
  );
}

function Painel({ linhas, erro, temDb, mostraTip, avisar }) {
  const [ciclo, setCiclo] = useState(CICLO);
  const [verTabela, setVerTabela] = useState(false);

  if (!temDb) return <div className="painel-vazio"><h3>Painel indisponível aqui</h3><p>Abra pelo link do artifact, com sua conta, para ver as respostas.</p></div>;
  if (linhas === null) return <p className="estado">{erro || "Carregando respostas…"}</p>;

  const ciclos = [...new Set([CICLO, ...linhas.map((r) => r.ciclo)])].sort().reverse();
  const doCiclo = linhas.filter((r) => r.ciclo === ciclo);
  const rows = doCiclo;
  const chave = ciclo;

  const cab = (
    <div className="painel-cab">
      <div><h2>Resultados do pulso</h2><p>{erro || "Atualiza ao vivo conforme a equipe responde."}</p></div>
      <div className="filtros">
        <label>Ciclo<select value={ciclo} onChange={(e) => setCiclo(e.target.value)}>{ciclos.map((c) => <option key={c} value={c}>{nomeCiclo(c)}</option>)}</select></label>
      </div>
    </div>
  );
  if (!rows.length) return <>{cab}<div className="painel-vazio"><h3>Nenhuma resposta em {nomeCiclo(ciclo)}</h3><p>Compartilhe esta página com a equipe, com acesso de Colaborador, para as respostas começarem a chegar.</p></div></>;

  const n = rows.length, sat = media(rows, "satisfacao");
  const notas = rows.map((r) => r.enps).filter((x) => typeof x === "number");
  const en = notas.length ? (() => { const pro = notas.filter((x) => x >= 9).length, det = notas.filter((x) => x <= 6).length; return { n: notas.length, pro, det, neu: notas.length - pro - det, score: Math.round((pro - det) / notas.length * 100) }; })() : null;
  const medias = LIKERT.map(([k]) => media(rows, k)).filter((x) => x !== null);
  const indice = medias.length ? (medias.reduce((a, b) => a + b, 0) / medias.length - 1) / 4 * 100 : null;
  const faixa = !en ? null : en.score >= 50 ? ["Zona de excelência", "M5 12l5 5 9-10"] : en.score >= 0 ? ["Zona de aperfeiçoamento", "M5 12h14"] : ["Zona crítica", "M12 5v9M12 18v1"];

  const corL = ["var(--s-neg)", "var(--s-neg-2)", "var(--s-neu)", "var(--s-pos-2)", "var(--s-pos)"];
  const dados = LIKERT.map(([k, nome]) => {
    const c = [0, 0, 0, 0, 0]; rows.forEach((r) => { if (typeof r[k] === "number") c[r[k] - 1]++; });
    const tot = c.reduce((a, b) => a + b, 0) || 1;
    return { k, nome, c, p: c.map((x) => x / tot * 100), media: media(rows, k) };
  });
  const dist = Array(11).fill(0); notas.forEach((x) => dist[x]++);
  const maxD = Math.max(1, ...dist);
  const corE = (i) => (i <= 6 ? "var(--s-neg)" : i <= 8 ? "var(--s-neu)" : "var(--s-pos)");
  const grupoE = (i) => (i <= 6 ? "Detrator" : i <= 8 ? "Neutro" : "Promotor");

  const contPl = {}; rows.forEach((r) => { if (r.plano) contPl[r.plano] = (contPl[r.plano] || 0) + 1; });
  const pl = TODAS.find((p) => p.id === "plano").opcoes.map((o) => [o.v, contPl[o.v] || 0]).filter((x) => x[1] > 0);
  // Em ordem de id (sorteado), não de chegada: a ordem não entrega quem respondeu por último.
  const coments = rows.filter((r) => (r.comentario || "").trim()).sort((a, b) => String(a.id).localeCompare(String(b.id)));

  const copiarCSV = async () => {
    const cols = ["ciclo", ...LIKERT.map((l) => l[0]), "enps", "plano", "comentario"];
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [cols.join(";"), ...rows.map((r) => cols.map((c) => q(Array.isArray(r[c]) ? r[c].join(", ") : r[c])).join(";"))].join("\n");
    try { await navigator.clipboard.writeText(csv); avisar({ texto: "Dados copiados. Cole numa planilha." }); }
    catch { avisar({ texto: "O navegador bloqueou a cópia. Tente de novo." }); }
  };

  const bloco = (i) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.05 * i, duration: 0.35 } });

  return (
    <>
      {cab}
      <div className="grade" key={chave}>
        <motion.div className="kpis" {...bloco(0)}>
          <div className="kpi"><div className="rot">Respostas</div><div className="val"><Contador valor={n} /></div><div className="det">{nomeCiclo(ciclo)}, anônimas</div></div>
          <div className="kpi"><div className="rot">Satisfação geral</div><div className="val">{sat !== null ? <Contador valor={sat} casas={1} /> : "–"}<small>/5</small></div><div className="det">Média das notas em estrelas</div></div>
          <div className={"kpi" + (en && en.score < 0 ? " alerta" : "")}><div className="rot">eNPS</div><div className="val">{en ? <Contador valor={en.score} prefixoSinal /> : "–"}</div>
            {faixa && <span className="faixa"><svg viewBox="0 0 24 24"><path d={faixa[1]} stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>{faixa[0]}</span>}</div>
          <div className="kpi"><div className="rot">Índice de clima</div><div className="val">{indice !== null ? <Contador valor={indice} /> : "–"}<small>/100</small></div><div className="det">Média das quatro dimensões</div></div>
        </motion.div>

        <motion.div className="bloco c7" {...bloco(1)}>
          <h3>Como a equipe avalia cada dimensão</h3>
          <p className="sub">Distribuição das notas; à esquerda do eixo, as negativas. O número à direita é a média.</p>
          <div className="legenda">{ROTULOS5.map((t, i) => <span key={t}><i style={{ background: corL[i] }} />{t}</span>)}</div>
          <div className="likert">
            {dados.map((d, li) => {
              const neg = d.p[0] + d.p[1] + d.p[2] / 2;
              return (
                <div className="lk-linha" key={d.k}>
                  <div className="lk-nome">{d.nome}</div>
                  <div className="lk-trilho">
                    <motion.div className="lk-barra" initial={{ left: "50%", width: 0 }} animate={{ left: (50 - neg / 2) + "%", width: "50%" }} transition={{ type: "spring", stiffness: 110, damping: 20, delay: li * 0.05 }}>
                      {d.p.map((pp, i) => pp > 0 && (
                        <span key={i} className="alvo" tabIndex={0} style={{ width: pp + "%", background: corL[i] }} aria-label={`${d.nome}, ${ROTULOS5[i]}: ${d.c[i]}`}
                          onPointerMove={(e) => mostraTip(<><b>{d.nome}</b><br />{ROTULOS5[i]}: {d.c[i]} ({pct(pp)})</>, e.clientX, e.clientY)} onPointerLeave={() => mostraTip(null)}
                          onFocus={(e) => { const b = e.currentTarget.getBoundingClientRect(); mostraTip(<><b>{d.nome}</b><br />{ROTULOS5[i]}: {d.c[i]} ({pct(pp)})</>, b.left + b.width / 2, b.top); }} onBlur={() => mostraTip(null)} />
                      ))}
                    </motion.div>
                    <div className="eixo" />
                  </div>
                  <div className="lk-media">{d.media !== null ? fmt1(d.media) : "–"}</div>
                </div>
              );
            })}
          </div>
          <div className="lk-escala"><span /><div><span>100% negativo</span><span>0</span><span>100% positivo</span></div><span /></div>
          <AnimatePresence>
            {verTabela && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: "hidden" }}>
                <table className="tab"><thead><tr><th>Dimensão</th>{ROTULOS5.map((t) => <th key={t}>{t}</th>)}<th>Média</th></tr></thead>
                  <tbody>{dados.map((d) => <tr key={d.k}><td>{d.nome}</td>{d.c.map((x, i) => <td key={i}>{x}</td>)}<td>{d.media !== null ? fmt1(d.media) : "–"}</td></tr>)}</tbody></table>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="acoes-bloco">
            <button className="botao neutro pequeno" onClick={() => setVerTabela((v) => !v)}>{verTabela ? "Esconder tabela" : "Ver como tabela"}</button>
            <button className="botao neutro pequeno" onClick={copiarCSV}>Copiar dados (CSV)</button>
          </div>
        </motion.div>

        <motion.div className="bloco c5" {...bloco(2)}>
          <h3>eNPS: indicaria a Zen para trabalhar?</h3>
          <p className="sub">Quantas pessoas deram cada nota de 0 a 10.</p>
          <div className="colunas">
            {dist.map((v, i) => (
              <div className="col" key={i}>
                {v > 0 && <motion.em initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 + i * 0.03 }} style={{ bottom: `calc(${v / maxD * 100}% + 2px)` }}>{v}</motion.em>}
                <motion.span className="alvo" tabIndex={v ? 0 : -1} style={{ background: corE(i) }} aria-label={`Nota ${i}: ${v}`}
                  initial={{ height: 0 }} animate={{ height: (v / maxD * 100) + "%" }} transition={{ type: "spring", stiffness: 140, damping: 18, delay: i * 0.03 }}
                  onPointerMove={(e) => mostraTip(<><b>Nota {i}</b> ({grupoE(i)})<br />{v} {v === 1 ? "resposta" : "respostas"}</>, e.clientX, e.clientY)} onPointerLeave={() => mostraTip(null)} />
              </div>
            ))}
          </div>
          <div className="colunas-eixo">{dist.map((_, i) => <span key={i}>{i}</span>)}</div>
          {en && (
            <>
              <div className="enps-trio">
                {[["det", "Detratores (0–6)", "var(--s-neg)"], ["neu", "Neutros (7–8)", "var(--s-neu)"], ["pro", "Promotores (9–10)", "var(--s-pos)"]].map(([k, nm, c], i) => en[k] > 0 && (
                  <Barra key={k} largura={(en[k] / en.n * 100) + "%"} cor={c} atraso={0.3 + i * 0.08} rotulo={`${nm}: ${en[k]}`}
                    tip={<><b>{nm}</b><br />{en[k]} ({pct(en[k] / en.n * 100)})</>} mostraTip={mostraTip} style={{ display: "block", height: "100%" }} />
                ))}
              </div>
              <div className="legenda" style={{ margin: 0 }}>
                <span><i style={{ background: "var(--s-neg)" }} />Detratores {pct(en.det / en.n * 100)}</span>
                <span><i style={{ background: "var(--s-neu)" }} />Neutros {pct(en.neu / en.n * 100)}</span>
                <span><i style={{ background: "var(--s-pos)" }} />Promotores {pct(en.pro / en.n * 100)}</span>
              </div>
            </>
          )}
        </motion.div>

        <motion.div className="bloco c12" {...bloco(3)}><h3>Plano de saúde</h3><p className="sub">Quem participa, quem não participa e quem gostaria de entrar.</p><BarrasH pares={pl} total={n} unidade="pessoas" mostraTip={mostraTip} /></motion.div>

        <motion.div className="bloco c12" {...bloco(5)}>
          <h3>Mensagens da equipe</h3><p className="sub">{coments.length} {coments.length === 1 ? "comentário anônimo" : "comentários anônimos"}, em ordem aleatória.</p>
          {coments.length ? (
            <div className="comentarios">
              <AnimatePresence initial={false}>
                {coments.map((r) => (
                  <motion.div key={r.id} className="coment" layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
                    {r.comentario}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          ) : <div className="vazio">Nenhum comentário neste recorte.</div>}
        </motion.div>
      </div>
    </>
  );
}

/* ================== app ================== */
function App() {
  const [tema, setTema] = useState(() => { try { return localStorage.getItem("pulso-tema") || "dia"; } catch { return "dia"; } });
  useEffect(() => { document.documentElement.dataset.tema = tema; try { localStorage.setItem("pulso-tema", tema); } catch {} }, [tema]);

  const [aba, setAba] = useState("missao");
  const [m, setM] = useState({ tela: "abertura", fase: 0, r: {}, enviado: false, enviando: false, jaRespondeu: false, salvoNaNuvem: false, direcao: 1 });
  const [conexao, setConexao] = useState({ db: null, uid: null, podeVerPainel: false, pronto: false });
  const [linhas, setLinhas] = useState(null);
  const [erroPainel, setErroPainel] = useState("");
  const [avisos, setAvisos] = useState([]);
  const [flutuantes, setFlutuantes] = useState([]);
  const [tip, setTip] = useState(null);
  const [explosoes, setExplosoes] = useState(0);
  const vistas = useRef(new Set());
  const seq = useRef(0);

  const avisar = useCallback((a) => {
    const id = ++seq.current;
    setAvisos((l) => [...l.slice(-3), { ...a, id }]);
    setTimeout(() => setAvisos((l) => l.filter((x) => x.id !== id)), 3200);
  }, []);
  const flutuar = (el, txt) => {
    if (!el) return;
    const b = el.getBoundingClientRect(), id = ++seq.current;
    setFlutuantes((l) => [...l, { id, x: b.left + b.width / 2 - 30, y: b.top - 8, txt }]);
    setTimeout(() => setFlutuantes((l) => l.filter((x) => x.id !== id)), 700);
  };
  const mostraTip = useCallback((conteudo, x, y) => setTip(conteudo ? { conteudo, x, y } : null), []);

  // conquistas novas viram aviso
  useEffect(() => {
    for (const c of CONQUISTAS) {
      if (!vistas.current.has(c.id) && c.teste(m.r, m.enviado)) {
        vistas.current.add(c.id);
        if (c.id !== "missao") avisar({ icone: c.id, titulo: "Conquista desbloqueada", texto: c.nome });
      }
    }
  }, [m.r, m.enviado]);

  // conexão com o db e o usuário
  useEffect(() => {
    (async () => {
      let db = null, uid = null, pode = false;
      try {
        const [user, d] = await Promise.all([window.claude?.use?.("user") ?? null, window.claude?.use?.("db") ?? null]);
        db = d;
        if (user) {
          try { uid = await user.id(); } catch {}
          try { pode = !!(await user.canEdit()); } catch {}
        }
        if (db && uid) {
          const s = await db.doc("data/users/" + uid + "/pulso").get();
          const meu = s.exists && s.data().ciclos && s.data().ciclos[CICLO];
          if (meu && meu.respostas) {
            const resto = meu.respostas;
            CONQUISTAS.forEach((c) => { if (c.teste(resto, true)) vistas.current.add(c.id); });
            setM((x) => ({ ...x, r: JSON.parse(JSON.stringify(resto)), jaRespondeu: true, enviado: true }));
          }
        }
      } catch {}
      setConexao({ db, uid, podeVerPainel: pode, pronto: true });
    })();
  }, []);

  // painel ao vivo: assina uma vez, quando quem administra abre a aba
  const assinado = useRef(false);
  useEffect(() => {
    if (aba !== "painel" || !conexao.db || assinado.current) return;
    assinado.current = true;
    const timer = setTimeout(() => setErroPainel((e) => e || "As respostas ainda não chegaram. Verifique a conexão; a página continua tentando."), 10000);
    conexao.db.collection("anonimas").onSnapshot((snap) => {
      const l = [];
      snap.docs.forEach((d) => { const r = d.data(); if (r && r.ciclo) l.push({ ...r, id: d.id }); });
      setLinhas(l);
      if (!snap.metadata.fromCache) { clearTimeout(timer); setErroPainel(""); }
    }, () => { clearTimeout(timer); setLinhas((x) => x || []); setErroPainel("Não foi possível ler as respostas agora. Recarregue a página mais tarde."); });
  }, [aba, conexao.db]);

  const topo = () => scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

  const acoes = {
    comecar: () => setM((x) => ({ ...x, tela: "fase", fase: 0, direcao: 1 })),
    revisar: () => { setM((x) => ({ ...x, tela: "fase", fase: 0, direcao: -1 })); topo(); },
    irPara: (i) => setM((x) => ({ ...x, fase: i, direcao: i >= x.fase ? 1 : -1 })),
    voltar: () => { setM((x) => ({ ...x, fase: x.fase - 1, direcao: -1 })); topo(); },
    responder: (pid, valor, el) => {
      setM((x) => {
        const r = { ...x.r, [pid]: valor };
        if (Array.isArray(valor) && !valor.length) delete r[pid];
        const ganho = calcXP(r, x.enviado) - calcXP(x.r, x.enviado);
        if (ganho > 0) queueMicrotask(() => flutuar(el, `+${ganho} XP`));
        return { ...x, r };
      });
    },
    digitar: (pid, valor, el) => {
      setM((x) => {
        const r = { ...x.r, [pid]: valor };
        if (!valor.trim()) delete r[pid];
        const ganho = calcXP(r, x.enviado) - calcXP(x.r, x.enviado);
        if (ganho > 0) queueMicrotask(() => flutuar(el, `+${ganho} XP`));
        return { ...x, r };
      });
    },
    avancar: async () => {
      if (m.fase < FASES.length - 1) { setM((x) => ({ ...x, fase: x.fase + 1, direcao: 1 })); topo(); return; }
      setM((x) => ({ ...x, enviando: true }));
      let ok = false;
      if (conexao.db && conexao.uid) {
        try {
          // 1) o canto privado diz se já existe uma resposta minha neste mês (e qual id sorteado)
          const privado = conexao.db.doc("data/users/" + conexao.uid + "/pulso");
          const atual = await privado.get();
          const ciclos = { ...((atual.exists && atual.data().ciclos) || {}) };
          const anterior = ciclos[CICLO] && ciclos[CICLO].id;
          // 2) a resposta vai para anonimas/ com id sorteado, sem conta e sem data (só o mês)
          const ref = anterior ? conexao.db.doc("anonimas/" + anterior) : conexao.db.collection("anonimas").doc();
          const { area, ...semArea } = m.r;
          await ref.set({ ...semArea, ciclo: CICLO });
          // 3) só eu guardo o vínculo, para revisar no mesmo mês
          ciclos[CICLO] = { id: ref.id, respostas: semArea };
          await privado.set({ ciclos });
          ok = true;
        } catch (e) {
          setM((x) => ({ ...x, enviando: false }));
          avisar({ texto: e && e.code === "invalid_argument"
            ? "Sua conta não tem permissão para enviar. Peça acesso de Colaborador a quem compartilhou."
            : "Não foi possível enviar agora. Suas respostas continuam aqui: tente de novo em instantes." });
          return;
        }
      }
      setM((x) => ({ ...x, enviando: false, enviado: true, salvoNaNuvem: ok, jaRespondeu: ok || x.jaRespondeu, tela: "fim" }));
      topo(); setExplosoes((n) => n + 1);
    },
  };

  const temDb = !!conexao.db;
  const abas = [["missao", "Responder"], ["painel", "Resultados"]];

  return (
    <MotionConfig reducedMotion="user">
      <Ceu noite={tema === "noite"} explosoes={explosoes} />
      <div className="app">
        <header className="topo">
          <div className="marca"><span className="selo"><Icone nome="pulso" /></span><h1>Pulso da equipe</h1></div>
          <span className="espaco" />
          {conexao.podeVerPainel && (
            <nav className="seletor" role="tablist">
              {abas.map(([id, nome]) => (
                <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}>
                  {aba === id && <motion.span layoutId="luz-aba" className="luz" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                  <span style={{ position: "relative" }}>{nome}</span>
                </button>
              ))}
            </nav>
          )}
          <motion.button className="tema-botao" whileTap={{ rotate: 180, scale: 0.9 }} onClick={() => setTema((t) => (t === "noite" ? "dia" : "noite"))}
            aria-label={tema === "noite" ? "Mudar para o tema Dia" : "Mudar para o tema Noite"}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={tema} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.18 }} style={{ display: "grid" }}>
                <Icone nome={tema === "noite" ? "sol" : "lua"} />
              </motion.span>
            </AnimatePresence>
          </motion.button>
        </header>
        <main className="folha">
          <div className="folha-int">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={aba} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
                {aba === "painel" && conexao.podeVerPainel
                  ? <Painel linhas={linhas} erro={erroPainel} temDb={temDb} mostraTip={mostraTip} avisar={avisar} />
                  : <Missao estado={{ ...m, temDb }} acoes={acoes} />}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </div>
      <Avisos itens={avisos} />
      <Flutuantes itens={flutuantes} />
      <div id="tip" role="tooltip" className={tip ? "on" : ""} style={tip ? { left: tip.x, top: tip.y } : undefined}>{tip?.conteudo}</div>
    </MotionConfig>
  );
}

createRoot(document.getElementById("raiz")).render(<App />);
