// Os botões de adicionar, editar e excluir do painel, em React (pedido do
// Guilherme, 05/10/2026).
//
// O servidor continua mandando o botão pronto (macro `acao` em
// templates/parciais/_acoes.html): sem JavaScript, é um link ou um formulário
// comum, e excluir passa pela página de confirmação. Quando este arquivo
// carrega, o React assume cada elemento com data-acao e acrescenta:
//   - o ícone de cada tipo (+, lápis, lixeira, saída), com cor de cada tipo;
//   - "Abrindo…" / "Excluindo…" assim que clica — e não deixa clicar duas vezes;
//   - para excluir (e sair), uma janela que diz o que vai sumir, com Cancelar
//     em foco; no quadro, a pessoa digita o nome para liberar o botão.
//
// Quem decide continua sendo o servidor: confirmar é um POST de formulário
// comum (com o token de CSRF), para a mesma rota da página de confirmação.
//
// O tempo real troca blocos inteiros de HTML: um observador monta os botões
// que chegam e desmonta os que saem. Com a janela aberta, o bloco de onde ela
// saiu fica "segurado" (data-segurar), para a pergunta não sumir no meio.
//
// Mudou algo aqui? Rode `npm run build` (o navegador não lê .jsx).

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";

const DESENHOS = {
  adicionar: <path d="M12 5v14M5 12h14" />,
  editar: (
    <>
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
      <path d="M13.5 6.5l4 4" />
    </>
  ),
  excluir: (
    <>
      <path d="M4 7h16M10 11v6M14 11v6" />
      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </>
  ),
  sair: (
    <>
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <path d="M10 17l-5-5 5-5M5 12h11" />
    </>
  ),
};

const ANDANDO = { adicionar: "Abrindo…", editar: "Abrindo…", excluir: "Excluindo…", sair: "Saindo…" };

function Icone({ tipo, tamanho = 15 }) {
  return (
    <svg
      className="acao-icone" viewBox="0 0 24 24" width={tamanho} height={tamanho} aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
    >
      {DESENHOS[tipo] ?? DESENHOS.editar}
    </svg>
  );
}

function csrf() {
  return document.querySelector('meta[name="csrf-token"]')?.getAttribute("content") ?? "";
}

/** Um POST de formulário comum: o servidor responde com o redirecionamento de sempre. */
function enviar(url, campos) {
  const form = document.createElement("form");
  form.method = "post";
  form.action = url;
  form.hidden = true;
  for (const [nome, valor] of campos) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = nome;
    input.value = valor;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
}

/** A janela de "tem certeza?". */
function Confirmacao({ tipo, titulo, texto, digitar, botao, origem, aoFechar, aoConfirmar }) {
  const dialogo = useRef(null);
  const [valor, setValor] = useState("");
  const [indo, setIndo] = useState(false);
  const idTitulo = useId();
  const idTexto = useId();
  const confere = !digitar || valor.trim() === digitar.trim();

  useEffect(() => {
    const d = dialogo.current;
    d.showModal();
    // Enquanto a pessoa decide, o tempo real não troca o bloco de onde a pergunta saiu.
    const bloco = origem.closest("[data-vivo]");
    bloco?.setAttribute("data-segurar", "");
    return () => {
      bloco?.removeAttribute("data-segurar");
      document.dispatchEvent(new CustomEvent("vivo:liberar"));
      if (d.open) d.close();
    };
  }, [origem]);

  return (
    <dialog
      ref={dialogo} className={`acao-dialogo acao-dialogo-${tipo}`}
      aria-labelledby={idTitulo} aria-describedby={texto ? idTexto : undefined}
      onClose={aoFechar}
      // Clicar fora (no fundo escuro) é desistir.
      onClick={(e) => { if (e.target === dialogo.current && !indo) dialogo.current.close(); }}
      onCancel={(e) => { if (indo) e.preventDefault(); }}
    >
      <form
        className="acao-dialogo-corpo"
        onSubmit={(e) => {
          e.preventDefault();
          if (!confere || indo) return;
          setIndo(true);
          aoConfirmar(valor);
        }}
      >
        <span className="acao-dialogo-simbolo" aria-hidden="true"><Icone tipo={tipo} tamanho={22} /></span>
        <h2 id={idTitulo}>{titulo}</h2>
        {texto && <p id={idTexto}>{texto}</p>}
        {digitar && (
          <label className="field acao-dialogo-digitar">
            <span>Para confirmar, digite <b>{digitar}</b></span>
            <input
              value={valor} onChange={(e) => setValor(e.target.value)} autoFocus
              autoComplete="off" spellCheck={false} aria-invalid={valor !== "" && !confere}
            />
          </label>
        )}
        <div className="acao-dialogo-botoes">
          <button type="button" className="btn" autoFocus={!digitar} disabled={indo} onClick={() => dialogo.current.close()}>
            Cancelar
          </button>
          <button type="submit" className="btn primary acao-dialogo-confirmar" disabled={!confere || indo}>
            <Icone tipo={tipo} />
            <span>{indo ? ANDANDO[tipo] : botao}</span>
          </button>
        </div>
      </form>
    </dialog>
  );
}

function Acao({ tipo, rotulo, rotuloAria, dica, classe, url, campos, post, confirmar, origem }) {
  const [indo, setIndo] = useState(false);
  const [aberto, setAberto] = useState(false);

  // Voltou pelo "voltar" do navegador (página guardada em memória): o botão volta ao normal.
  useEffect(() => {
    const voltar = (e) => { if (e.persisted) setIndo(false); };
    window.addEventListener("pageshow", voltar);
    return () => window.removeEventListener("pageshow", voltar);
  }, []);

  const conteudo = (
    <>
      <Icone tipo={tipo} />
      <span className="acao-rotulo">{indo ? ANDANDO[tipo] : rotulo}</span>
    </>
  );
  const comum = { className: `${classe}${indo ? " acao-indo" : ""}`, title: dica, "aria-label": rotuloAria || undefined };

  // Adicionar e editar sem pergunta: continua sendo um link (abre em outra aba com Ctrl, como sempre).
  if (!confirmar && !post) {
    return (
      <a
        {...comum} href={url} aria-busy={indo || undefined}
        onClick={(e) => {
          if (indo) { e.preventDefault(); return; }
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
          setIndo(true);
        }}
      >
        {conteudo}
      </a>
    );
  }

  // POST sem pergunta (ex.: pôr de capa): envia na hora.
  if (!confirmar) {
    return (
      <button {...comum} type="button" disabled={indo} onClick={() => { setIndo(true); enviar(url, campos); }}>
        {conteudo}
      </button>
    );
  }

  return (
    <>
      <button {...comum} type="button" aria-haspopup="dialog" onClick={() => setAberto(true)}>
        {conteudo}
      </button>
      {aberto && createPortal(
        <Confirmacao
          tipo={tipo} {...confirmar} origem={origem}
          aoFechar={() => setAberto(false)}
          aoConfirmar={(digitado) => {
            setIndo(true);
            enviar(url, confirmar.digitar ? [...campos, ["confirmacao", digitado]] : campos);
          }}
        />,
        document.body,
      )}
    </>
  );
}

// --------------------------------------------------------------- montagem

const raizes = new WeakMap();

function montar(el) {
  if (!(el instanceof HTMLElement) || !el.isConnected) return;
  const d = el.dataset;
  const ehForm = el instanceof HTMLFormElement;
  const botao = ehForm ? el.querySelector("button") : el;
  if (!botao) return;
  const tipo = d.acao;
  const pergunta = tipo === "excluir" || tipo === "sair" || Boolean(d.confirmarTitulo);

  const props = {
    tipo,
    rotulo: d.rotulo || botao.textContent.trim(),
    rotuloAria: d.rotuloAria,
    dica: el.getAttribute("title") || d.rotulo,
    classe: botao.className,
    // O formulário já traz o token; o link de excluir leva para a página de
    // confirmação, que aceita o mesmo POST.
    url: ehForm ? el.action : el.href,
    post: ehForm,
    campos: ehForm ? [...new FormData(el)].map(([k, v]) => [k, String(v)]) : [["_csrf", csrf()]],
    confirmar: pergunta
      ? {
          titulo: d.confirmarTitulo || `${d.rotulo}?`,
          texto: d.confirmarTexto || (tipo === "excluir" ? "Não dá para desfazer." : ""),
          digitar: d.confirmarDigitar || "",
          botao: d.confirmarBotao || d.rotulo,
        }
      : null,
  };

  const raiz = document.createElement("span");
  raiz.className = "acao-raiz";
  el.replaceWith(raiz);
  const root = createRoot(raiz);
  raizes.set(raiz, root);
  root.render(<Acao {...props} origem={raiz} />);
}

function montarDentro(no) {
  if (!(no instanceof Element)) return;
  if (no.matches("[data-acao]")) montar(no);
  no.querySelectorAll?.("[data-acao]").forEach(montar);
}

function desmontarDentro(no) {
  if (!(no instanceof Element)) return;
  const achadas = no.matches(".acao-raiz") ? [no] : [...no.querySelectorAll(".acao-raiz")];
  for (const raiz of achadas) {
    const root = raizes.get(raiz);
    if (!root) continue;
    raizes.delete(raiz);
    // Fora do ciclo de quem está trocando o HTML (o React não gosta de desmontar no meio de outro render).
    queueMicrotask(() => root.unmount());
  }
}

montarDentro(document.body);
new MutationObserver((mudancas) => {
  for (const m of mudancas) {
    m.removedNodes.forEach(desmontarDentro);
    m.addedNodes.forEach(montarDentro);
  }
}).observe(document.body, { childList: true, subtree: true });
