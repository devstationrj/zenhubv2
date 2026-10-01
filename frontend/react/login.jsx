// A caixa de entrar, em React.
//
// O servidor continua mandando o formulário pronto (templates/contas/entrar.html):
// sem JavaScript, ele funciona como sempre. Quando este arquivo carrega, o React
// assume a mesma caixa e acrescenta o que HTML puro não faz: mostrar/ocultar a
// senha, avisar do Caps Lock, e o botão "Entrando…" que não deixa enviar duas vezes.
//
// O envio continua sendo um POST normal de formulário — token de CSRF, limite de
// tentativas e redirecionamento ficam todos no servidor, como antes.
//
// Mudou algo aqui? Rode `npm run build` para refazer static/js/login-react.js
// (o navegador não lê .jsx). Mudou o formulário? Mude também o do template.

import { useState } from "react";
import { createRoot } from "react-dom/client";

function Login({ acao, csrf, proximo, erro, usuarioInicial, senhaInicial }) {
  const [usuario, setUsuario] = useState(usuarioInicial);
  const [senha, setSenha] = useState(senhaInicial);
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  const [capsLigado, setCapsLigado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const olharCaps = (evento) => setCapsLigado(Boolean(evento.getModifierState?.("CapsLock")));

  return (
    <>
      <div className="login-marca">
        <b>Central de Marketing</b>
        <span>Zen Seguros</span>
      </div>

      {erro && <div className="login-erro" role="alert">{erro}</div>}

      <form method="post" action={acao} className="login-campos" onSubmit={() => setEnviando(true)}>
        <input type="hidden" name="_csrf" value={csrf} />

        <label className="field" htmlFor="id_username">
          <span>Usuário</span>
          <input
            type="text" name="username" id="id_username" value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            autoComplete="username" autoCapitalize="none" autoFocus={!usuarioInicial} required
          />
        </label>

        <label className="field" htmlFor="id_password">
          <span>Senha</span>
          <span className="login-senha">
            <input
              type={senhaVisivel ? "text" : "password"} name="password" id="id_password" value={senha}
              onChange={(e) => setSenha(e.target.value)} onKeyUp={olharCaps} onKeyDown={olharCaps}
              onBlur={() => setCapsLigado(false)}
              autoComplete="current-password" required aria-describedby="aviso-caps"
            />
            <button
              type="button" className="login-olho" aria-pressed={senhaVisivel}
              onClick={() => setSenhaVisivel((v) => !v)}
            >
              {senhaVisivel ? "Ocultar" : "Mostrar"}
            </button>
          </span>
        </label>
        <p id="aviso-caps" className="login-caps" role="status" hidden={!capsLigado}>
          Caps Lock está ligado.
        </p>

        <input type="hidden" name="next" value={proximo} />
        <button className="btn primary" type="submit" disabled={enviando} aria-busy={enviando}>
          {enviando ? "Entrando…" : "Entrar"}
        </button>
      </form>

      <p className="login-ajuda">
        Sem acesso? Fale com o administrador — as contas são criadas uma a uma.
      </p>
    </>
  );
}

const raiz = document.querySelector("[data-login-react]");
if (raiz) {
  const dados = raiz.dataset;
  createRoot(raiz).render(
    <Login
      acao={dados.acao}
      csrf={dados.csrf}
      proximo={dados.proximo ?? ""}
      erro={dados.erro ?? ""}
      // O que a pessoa (ou o gerenciador de senhas) já digitou antes de o React chegar.
      usuarioInicial={raiz.querySelector("#id_username")?.value ?? ""}
      senhaInicial={raiz.querySelector("#id_password")?.value ?? ""}
    />,
  );
  // Voltou pelo botão "voltar" do navegador: a página vem do cache com "Entrando…" travado.
  window.addEventListener("pageshow", (evento) => {
    if (evento.persisted) window.location.reload();
  });
}
