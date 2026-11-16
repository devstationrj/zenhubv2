// A pesquisa anônima em jeito de jogo (10/11/2026), sobre o formulário pronto de
// templates/paginas/pesquisa.html. Fases num mapa de constelação (uma por vez, como
// uma esteira), conquistas e a chuva de estrelas no fim. Sem XP nem nível (11/11/2026).
//
// O envio continua sendo o POST do formulário, com o _csrf: este arquivo só
// redesenha as perguntas e manda os mesmos campos. Sem framer-motion: CSS e
// requestAnimationFrame. Mudou as perguntas? Mude também o template.
//
// Depois de mexer: `npm run build` (gera static/js/pesquisa-react.js).

import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";

const FASES = [
  { nome: "Ponto de partida", desc: "Como você se sente e o que percebe de mudança na empresa.", perguntas: [
    { id: "satisfacao", tipo: "estrelas", texto: "Quanto você está satisfeito em trabalhar aqui hoje?" },
    { id: "enps", tipo: "escala", texto: "De 0 a 10, quanto você indicaria a Zen para um amigo trabalhar?" },
    { id: "sentimento_empresa", tipo: "texto", texto: "Qual sentimento você tem em relação à empresa?",
      dica: "Conte o que mais influencia esse sentimento." },
    { id: "melhorias_recentes", tipo: "texto", texto: "Você percebeu alguma melhoria nos últimos meses? Se sim, o que percebeu?",
      dica: "Se percebeu mudanças, conte o que melhorou." },
  ] },
  { nome: "Equipe", desc: "O ambiente, as relações e a atuação das lideranças.", perguntas: [
    { id: "clima", tipo: "estrelas", texto: "Como está o clima com a equipe?" },
    { id: "ambiente_trabalho", tipo: "texto", texto: "Qual é a sua percepção em relação ao ambiente de trabalho? Detalhe com o que você não concorda e o que sugere de melhoria.",
      dica: "Fale do dia a dia e das melhorias que você sugere." },
    { id: "lideranca", tipo: "estrelas", texto: "A liderança deixa claro o que se espera de você?" },
    { id: "lideranca_setor", tipo: "texto", texto: "O que você enxerga da sua liderança de setor?",
      dica: "Comente a atuação de quem lidera seu setor." },
    { id: "lideranca_corporativa", tipo: "texto", texto: "O que você enxerga da sua liderança corporativa?",
      dica: "Comente a atuação da liderança da empresa." },
    { id: "reconhecimento", tipo: "estrelas", texto: "Você se sente reconhecido pelo que entrega?" },
  ] },
  { nome: "Mensagem final", desc: "O plano de saúde, o que melhorar e o que fortalecer.", perguntas: [
    { id: "plano", tipo: "cartas", texto: "Você quer participar do plano de saúde da empresa?", opcoes: [
      ["Quero participar", "Gostaria de estar no plano"], ["Não quero participar", "Não tenho interesse agora"],
    ] },
    { id: "plano_obs", tipo: "texto", opcional: true, texto: "Observações sobre o plano de saúde",
      dica: "Dúvidas, dependentes, o que pesa na sua escolha." },
    { id: "comentario", tipo: "texto", texto: "O que você acha que falta na empresa para melhorar em um aspecto geral?",
      dica: "Que mudanças fariam mais diferença?" },
    { id: "pontos_fortes", tipo: "texto", texto: "O que você acha que tem na empresa que é muito bom e precisa ser intensificado?",
      dica: "Conte o que vale fortalecer e manter." },
    { id: "obstaculos", tipo: "texto", texto: "Existe algo no setor ou na empresa que atrapalhe o seu desempenho?",
      dica: "Conte o que atrapalha. Se não houver nada, escreva que não." },
  ] },
];
const TODAS = FASES.flatMap((f) => f.perguntas);
const ROTULOS = ["Muito ruim", "Ruim", "Razoável", "Bom", "Excelente"];
const ESTRELA = "M12 2.6l2.8 6 6.6.7-4.9 4.5 1.4 6.5L12 17l-5.9 3.3 1.4-6.5L2.6 9.3l6.6-.7z";

const respondida = (p, r) => (p.tipo === "texto" ? (r[p.id] || "").trim().length > 0 : r[p.id] !== undefined && r[p.id] !== null && r[p.id] !== "");
const voz = (r) => TODAS.some((p) => p.tipo === "texto" && (r[p.id] || "").trim().length >= 40);
const CONQUISTAS = [
  ["Primeiro passo", (r) => TODAS.some((p) => respondida(p, r))],
  ["Sem rodeios", (r) => r.enps !== undefined && r.enps !== null],
  ["Bem cuidado", (r) => Boolean(r.plano)],
  ["Voz ativa", voz],
  ["Zerou o mapa", (r) => TODAS.every((p) => respondida(p, r))],
];
const faseCompleta = (i, r) => FASES[i].perguntas.filter((p) => !p.opcional).every((p) => respondida(p, r));
const semMovimento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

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
    <div className={`pq-cartao${erro ? " com-erro" : ""}`} data-pergunta={p.id}>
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
          <textarea rows={4} maxLength={limite} value={valor || ""} aria-label={p.texto} required={!p.opcional}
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
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);
  const ganhas = useRef(new Set(CONQUISTAS.filter(([, t]) => t(r)).map(([n]) => n)));
  const palco = useRef(null);

  const obrigatorias = TODAS.filter((p) => !p.opcional);
  const feitas = obrigatorias.filter((p) => respondida(p, r)).length;
  const progresso = (feitas / obrigatorias.length) * 100;

  const escolher = (id, valor) => {
    const novo = { ...r, [id]: valor };
    setR(novo);
    const nova = CONQUISTAS.find(([n, t]) => !ganhas.current.has(n) && t(novo));
    if (nova) {
      ganhas.current.add(nova[0]);
      setAviso(`Conquista: ${nova[0]}`);
      setTimeout(() => setAviso(""), 2200);
    }
  };

  // Como uma esteira: anda uma fase por vez. Volta-se a qualquer fase anterior;
  // para a frente, só depois de responder a fase atual (o mapa trava as seguintes).
  const alcancavel = (i) => i <= fase || FASES.slice(0, i).every((_, k) => faseCompleta(k, r));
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
        <span className="pq-barra" role="progressbar" aria-label="Perguntas respondidas" aria-valuemin={0} aria-valuemax={obrigatorias.length} aria-valuenow={feitas}>
          <i style={{ width: `${progresso}%` }} />
        </span>
        <span><b>{feitas}</b> de {obrigatorias.length} respondidas</span>
      </div>

      <ol className="pq-mapa" aria-label="Fases">
        {FASES.map((f, i) => (
          <li key={f.nome} className={`${i === fase ? "atual" : ""}${faseCompleta(i, r) ? " feita" : ""}${alcancavel(i) ? "" : " travada"}`}>
            <button type="button" onClick={() => ir(i)} disabled={!alcancavel(i)} aria-current={i === fase ? "step" : undefined}
              title={alcancavel(i) ? undefined : "Responda a fase atual para seguir"}>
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
