// Pedacinhos de SQL que os dois bancos usam do mesmo jeito.

const IDENTIFICADOR = /^[a-z_][a-z0-9_]*$/;

/** Nome de tabela/coluna vem do codigo, nunca do usuario — e mesmo assim confere. */
export function identificador(nome) {
  if (!IDENTIFICADOR.test(nome)) throw new Error(`identificador SQL invalido: ${nome}`);
  return nome;
}

/**
 * INSERT com `?` no lugar dos valores. Por padrao devolve o `id` gerado
 * (RETURNING id); tabela sem coluna `id` passa `retorno: null`.
 */
export function montarInsercao(tabela, dados, retorno = "id") {
  const colunas = Object.keys(dados).map(identificador);
  const marcas = colunas.map(() => "?").join(", ");
  const devolve = retorno ? ` RETURNING ${identificador(retorno)}` : "";
  return [
    `INSERT INTO ${identificador(tabela)} (${colunas.join(", ")}) VALUES (${marcas})${devolve}`,
    Object.values(dados),
  ];
}

/** UPDATE ... SET a = ?, b = ? — a parte WHERE quem chama acrescenta. */
export function montarAtribuicoes(dados) {
  const colunas = Object.keys(dados).map(identificador);
  return [colunas.map((c) => `${c} = ?`).join(", "), Object.values(dados)];
}

/** Escapa \, % e _ para uso num LIKE (o escape e a barra invertida). */
export function escaparLike(texto) {
  return String(texto).replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * A clausula que faz a barra invertida escapar no LIKE. No SQLite ela precisa
 * ser dita; no PostgreSQL a barra invertida ja e o escape padrao.
 */
export function clausulaEscape(dialeto) {
  return dialeto === "sqlite" ? " ESCAPE '\\'" : "";
}
