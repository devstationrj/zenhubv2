// Troca o fetch global por um roteiro de respostas, para nenhum teste sair
// pela rede. Cada chamada consome a proxima resposta e fica registrada.

const fetchOriginal = globalThis.fetch;

export function simularRede(respostas) {
  const chamadas = [];
  const fila = [...respostas];
  globalThis.fetch = async (url, pedido = {}) => {
    chamadas.push({ url: String(url), pedido });
    const proxima = fila.shift();
    if (!proxima) throw new Error(`chamada inesperada: ${url}`);
    if (proxima.falhaDeRede) throw new TypeError("fetch failed");
    return new Response(
      typeof proxima.corpo === "string" ? proxima.corpo : JSON.stringify(proxima.corpo ?? {}),
      { status: proxima.status ?? 200 },
    );
  };
  return chamadas;
}

export function restaurarRede() {
  globalThis.fetch = fetchOriginal;
}
