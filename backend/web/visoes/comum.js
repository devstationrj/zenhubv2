// Apoio das telas: o que quase toda rota precisa.

import { hojeNoFuso } from "../../dominio/tempo.js";
import { caminhoSeguro } from "../rotas.js";

/** "12" -> 12; qualquer outra coisa (0, -1, "abc", numero gigante) -> null. */
export function idDe(valor) {
  const t = String(valor ?? "");
  if (!/^\d{1,10}$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n <= 2_147_483_647 ? n : null;
}

export const hojeDaEmpresa = (config) => hojeNoFuso(config.fuso);

/** Para onde voltar depois de salvar: o ?next= (ou o campo escondido), se for deste site. */
export function destinoSeguro(req, padrao) {
  return caminhoSeguro(req.body?.next || req.query?.next, padrao);
}

export function naoEncontrado(res, mensagem = "Não achei o que você procurava.") {
  return res.status(404).renderizar("paginas/404.html", { titulo: "Não encontrado", mensagem });
}

/**
 * Renderiza a pagina inteira ou, com ?parcial=<bloco>, so aquele bloco.
 * E assim que a tela troca um pedaco sozinha quando o servidor avisa que mudou:
 * pede a mesma URL de novo, com o mesmo filtro, e recebe so o HTML do bloco.
 */
export async function paginaOuBloco(req, res, { pagina, blocos, dados }) {
  const pedido = String(req.query.parcial ?? "");
  if (pedido && Object.hasOwn(blocos, pedido)) return res.renderizar(blocos[pedido], dados);
  if (pedido) return res.status(404).type("text/plain").send("Bloco desconhecido.");
  if (req.method === "GET" && res.statusCode === 200) await req.registrarUso?.(dados.aba);
  return res.renderizar(pagina, dados);
}
