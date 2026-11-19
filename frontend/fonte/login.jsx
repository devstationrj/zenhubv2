// A caixa de entrar, em React.
//
// O servidor continua mandando o formulário pronto (templates/paginas/entrar.html):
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

function Login({ acao, csrf, proximo, erro, usuarioInicial, senhaInicial, conta }) {
  const [usuario, setUsuario] = useState(usuarioInicial);
  const [senha, setSenha] = useState(senhaInicial);
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  const [capsLigado, setCapsLigado] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const olharCaps = (evento) => setCapsLigado(Boolean(evento.getModifierState?.("CapsLock")));

  return (
    <>
      {/* Com a conta escolhida, a foto e o nome (que o servidor põe acima da caixa) fazem o papel do título. */}
      {!conta && (
        <div className="login-marca">
          <b>Zen Plus</b>
        </div>
      )}

      {erro && <div className="login-erro" role="alert">{erro}</div>}

      <form method="post" action={acao} className="login-campos" onSubmit={() => setEnviando(true)}>
        <input type="hidden" name="_csrf" value={csrf} />

        {conta ? (
          // A conta já está escolhida (quem já entrou neste navegador): só a senha.
          <>
            <input type="hidden" name="conta" value={conta} />
            <input type="text" name="username" id="id_username" value={usuario} autoComplete="username" readOnly hidden />
          </>
        ) : (
          <label className="field" htmlFor="id_username">
            <span>Usuário</span>
            <input
              type="text" name="username" id="id_username" value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              autoComplete="username" autoCapitalize="none" autoFocus={!usuarioInicial} required
            />
          </label>
        )}

        <label className="field" htmlFor="id_password">
          <span>Senha</span>
          <span className="login-senha">
            <input
              type={senhaVisivel ? "text" : "password"} name="password" id="id_password" value={senha}
              onChange={(e) => setSenha(e.target.value)} onKeyUp={olharCaps} onKeyDown={olharCaps}
              onBlur={() => setCapsLigado(false)}
              autoComplete="current-password" required aria-describedby="aviso-caps" autoFocus={Boolean(conta)}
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

      {!conta && (
        <p className="login-ajuda">
          Sem acesso? Fale com o administrador — as contas são criadas uma a uma.
        </p>
      )}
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
      usuarioInicial={dados.usuario ?? raiz.querySelector("#id_username")?.value ?? ""}
      conta={dados.conta ?? ""}
      senhaInicial={raiz.querySelector("#id_password")?.value ?? ""}
    />,
  );
  // Voltou pelo botão "voltar" do navegador: a página vem do cache com "Entrando…" travado.
  window.addEventListener("pageshow", (evento) => {
    if (evento.persisted) window.location.reload();
  });
}
