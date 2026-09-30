// A unica porta de saida para a internet.
//
// Duas regras moram aqui porque valem para todas as APIs:
//
//  1. Tempo limite. Uma plataforma que nao responde nao pode segurar a tela
//     de Canais para sempre.
//  2. A mensagem de erro NUNCA leva a URL. Meta e YouTube recebem a chave na
//     propria URL (?access_token=..., ?key=...), e a mensagem de erro vai parar
//     no JSON que a tela recebe e no log da rotina diaria.

const LIMITE_MS = 30_000;
const LIMITE_DO_DETALHE = 300;

function detalheDoErro(corpo) {
  if (!corpo || typeof corpo !== "object") return "";
  const erro = corpo.error;
  let texto = "";
  if (typeof erro === "string") {
    // OAuth do Google: { error: "invalid_grant", error_description: "..." }
    texto = [erro, corpo.error_description].filter(Boolean).join(": ");
  } else if (erro && typeof erro === "object") {
    // Meta, YouTube e Google Ads: { error: { message: "..." } }
    texto = erro.message || erro.status || "";
  }
  return String(texto).slice(0, LIMITE_DO_DETALHE);
}

/**
 * Chama uma API que responde JSON.
 * Devolve o corpo ja convertido; levanta Error com mensagem sem segredo.
 */
export async function pedirJson(url, { metodo = "GET", cabecalhos = {}, json, formulario } = {}) {
  const pedido = {
    method: metodo,
    headers: { ...cabecalhos },
    signal: AbortSignal.timeout(LIMITE_MS),
  };
  if (json !== undefined) {
    pedido.body = JSON.stringify(json);
    pedido.headers["Content-Type"] = "application/json";
  } else if (formulario) {
    // URLSearchParams faz o fetch usar application/x-www-form-urlencoded.
    pedido.body = new URLSearchParams(formulario);
  }

  let resposta;
  try {
    resposta = await fetch(url, pedido);
  } catch (erro) {
    throw new Error(
      erro?.name === "TimeoutError"
        ? "a API não respondeu a tempo"
        : "falha de rede ao chamar a API",
    );
  }

  const texto = await resposta.text();
  let corpo = null;
  try {
    corpo = JSON.parse(texto);
  } catch {
    // corpo nao e JSON — tratado abaixo, conforme o status
  }

  if (!resposta.ok) {
    const detalhe = detalheDoErro(corpo);
    throw new Error(detalhe ? `HTTP ${resposta.status}: ${detalhe}` : `HTTP ${resposta.status}`);
  }
  if (corpo === null) {
    throw new Error("a resposta da API não é JSON");
  }
  return corpo;
}
