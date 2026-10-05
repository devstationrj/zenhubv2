// Pega o GOOGLE_ADS_REFRESH_TOKEN, uma vez, na sua maquina.
//
// O refresh token e a unica credencial do Google Ads que nao se copia de uma
// tela: ele nasce de a pessoa autorizar o app no navegador. Depois disso nao
// expira, e por isso este comando se roda uma vez e nunca mais.
//
// Por que um servidor local no meio: o Google devolve o codigo da autorizacao
// para um endereco, nao para a tela. Com um app do tipo "computador", esse
// endereco pode ser o proprio micro — entao o comando sobe um servidor de
// vida curta em 127.0.0.1, so para receber esse codigo, e desliga em seguida.
//
// O codigo que chega vale uma unica troca e dura poucos minutos; quem fica e
// o refresh token que sai da troca. Ele NAO e impresso em lugar nenhum alem
// da sua tela, e nao e gravado em arquivo: a copia para o .env e manual, de
// proposito.

import http from "node:http";

import { pedirJson } from "./http.js";

const AUTORIZAR = "https://accounts.google.com/o/oauth2/v2/auth";
const TROCAR = "https://oauth2.googleapis.com/token";
const ESCOPO = "https://www.googleapis.com/auth/adwords";

/** Sobe o servidor de uma visita so e devolve { porta, esperarCodigo, fechar }. */
function servidorDeUmaVolta() {
  let entregar;
  let recusar;
  const esperarCodigo = new Promise((ok, erro) => {
    entregar = ok;
    recusar = erro;
  });

  const servidor = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const codigo = url.searchParams.get("code");
    const erro = url.searchParams.get("error");

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(
      `<meta charset="utf-8"><body style="font:16px system-ui;padding:40px">` +
        (codigo
          ? "Autorizado. Pode fechar esta aba e voltar ao terminal."
          : `Nao deu certo: ${erro ?? "o Google nao mandou o codigo"}. Volte ao terminal.`) +
        "</body>",
    );

    if (codigo) entregar(codigo);
    else recusar(new Error(erro ?? "o Google nao devolveu o codigo"));
  });

  return new Promise((pronto) => {
    // Porta 0 = o sistema escolhe uma livre. Fixar uma porta daria conflito com
    // o que ja estiver rodando na maquina.
    servidor.listen(0, "127.0.0.1", () => {
      pronto({
        porta: servidor.address().port,
        esperarCodigo,
        fechar: () => servidor.close(),
      });
    });
  });
}

export async function autorizarGoogleAds(env) {
  const id = env.GOOGLE_ADS_CLIENT_ID;
  const segredo = env.GOOGLE_ADS_CLIENT_SECRET;
  if (!id || !segredo) {
    throw new Error(
      "Preencha GOOGLE_ADS_CLIENT_ID e GOOGLE_ADS_CLIENT_SECRET no .env antes.\n" +
        "Eles saem de: Google Cloud Console > APIs e servicos > Credenciais >\n" +
        'Criar credenciais > ID do cliente OAuth > tipo "App para computador".',
    );
  }

  const { porta, esperarCodigo, fechar } = await servidorDeUmaVolta();
  const redirecionar = `http://127.0.0.1:${porta}`;

  const endereco =
    `${AUTORIZAR}?` +
    new URLSearchParams({
      client_id: id,
      redirect_uri: redirecionar,
      response_type: "code",
      scope: ESCOPO,
      // Sem estes dois o Google devolve so um access_token de uma hora, e o
      // refresh token — que e o que queremos — nao vem.
      access_type: "offline",
      prompt: "consent",
    });

  console.log("\nAbra este endereco no navegador, logado na conta que enxerga o Google Ads da Zen:\n");
  console.log(endereco);
  console.log("\nEsperando a autorizacao... (Ctrl+C cancela)\n");

  try {
    const codigo = await esperarCodigo;
    const resposta = await pedirJson(TROCAR, {
      metodo: "POST",
      formulario: {
        code: codigo,
        client_id: id,
        client_secret: segredo,
        redirect_uri: redirecionar,
        grant_type: "authorization_code",
      },
    });

    if (!resposta.refresh_token) {
      throw new Error(
        "O Google autorizou mas nao mandou refresh token. Isso acontece quando a conta\n" +
          "ja autorizou este app antes. Remova o acesso em\n" +
          "https://myaccount.google.com/permissions e rode de novo.",
      );
    }
    return resposta.refresh_token;
  } finally {
    fechar();
  }
}
