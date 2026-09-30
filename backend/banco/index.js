// Abre o banco certo a partir da DATABASE_URL — a mesma regra de antes:
// vazia = SQLite em db.sqlite3 (desenvolvimento); postgres://... = producao.

import path from "node:path";

import { BancoPostgres } from "./postgres.js";
import { BancoSqlite } from "./sqlite.js";

/** "sqlite:///db.sqlite3", "sqlite:////caminho/absoluto", "sqlite:///C:/pasta/x.db", ":memory:" */
export function arquivoSqliteDe(url, raiz) {
  if (url === ":memory:" || url === "sqlite://:memory:" || url === "sqlite::memory:") return ":memory:";
  const resto = url.replace(/^sqlite:\/\//, "");
  // "/x" de "sqlite:///x" e relativo a raiz; "//x" (quatro barras no total) e absoluto.
  if (resto.startsWith("//")) return resto.slice(1);
  if (/^\/[A-Za-z]:/.test(resto)) return resto.slice(1); // Windows: /C:/pasta
  const relativo = resto.startsWith("/") ? resto.slice(1) : resto;
  return path.isAbsolute(relativo) ? relativo : path.join(raiz, relativo);
}

export function abrirBanco(url, raiz) {
  if (!url) return new BancoSqlite(path.join(raiz, "db.sqlite3"));
  if (url === ":memory:" || url.startsWith("sqlite:")) return new BancoSqlite(arquivoSqliteDe(url, raiz));
  if (/^postgres(ql)?:\/\//.test(url)) return new BancoPostgres(url);
  throw new Error(`DATABASE_URL nao reconhecida: use postgres://... ou sqlite:///arquivo`);
}
