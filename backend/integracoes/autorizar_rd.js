// Pega o RD_REFRESH_TOKEN do RD Station Marketing, uma vez, na sua maquina.
//
// Mesma ideia do autorizar_google.js: o refresh token nasce de alguem autorizar
// o aplicativo no navegador, e o RD devolve o codigo para um endereco. Aqui esse
// endereco e um servidor de vida curta no proprio micro.
//
// Diferenca do Google: o RD compara o endereco de retorno ao pe da letra com a
// "URL de callback" cadastrada no aplicativo, porta incluida. Por isso a porta e
// fixa e o endereco e sempre o mesmo — cadastre exatamente ENDERECO_DE_RETORNO.
//
// O refresh token NAO e gravado em arquivo nem vai para log: aparece so na sua
// tela, e a copia para o .env e manual, de proposito.

import { randomBytes } from "node:crypto";

import { servidorDeUmaVolta } from "./autorizar_google.js";
import { pedirJson } from "./http.js";

const AUTORIZAR = "https://api.rd.services/auth/dialog";
const TROCAR = "https://api.rd.services/auth/token?token_by=code";
export const PORTA = 8765;
export const ENDERECO_DE_RETORNO = `http://localhost:${PORTA}/rd`;

export async function autorizarRdMarketing(env) {
  const id = env.RD_CLIENT_ID?.trim();
  const segredo = env.RD_CLIENT_SECRET?.trim();
  if (!id || !segredo) {
    throw new Error(
      "Preencha RD_CLIENT_ID e RD_CLIENT_SECRET no .env antes.\n" +
        "Eles saem de: appstore.rdstation.com > App Publisher > Quero criar um aplicativo >\n" +
        `Aplicativo privado, com a URL de callback ${ENDERECO_DE_RETORNO}\n` +
        "(depois: Meus apps > tres pontos > Obter credenciais).",
    );
  }

  const estado = randomBytes(16).toString("hex");
  const { esperarCodigo, fechar } = await servidorDeUmaVolta({ porta: PORTA, plataforma: "o RD Station", estado });
  const endereco = `${AUTORIZAR}?${new URLSearchParams({ client_id: id, redirect_uri: ENDERECO_DE_RETORNO, state: estado })}`;

  console.log("\nAbra este endereco no navegador, logado na conta do RD Station Marketing da Zen:\n");
  console.log(endereco);
  console.log(`\n(A URL de callback do aplicativo precisa ser exatamente ${ENDERECO_DE_RETORNO}.`);
  console.log("Se acabou de mudar no aplicativo, o RD leva ate 1 hora para aceitar.)");
  console.log("\nEsperando a autorizacao... (Ctrl+C cancela)\n");

  try {
    const codigo = await esperarCodigo;
    const resposta = await pedirJson(TROCAR, { metodo: "POST", json: { client_id: id, client_secret: segredo, code: codigo } });
    if (!resposta.refresh_token) throw new Error("O RD Station autorizou mas nao mandou o refresh token.");
    return resposta.refresh_token;
  } finally {
    fechar();
  }
}
