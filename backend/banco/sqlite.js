// SQLite pelo modulo embutido do Node (node:sqlite) — sem dependencia nativa.
//
// O modulo e sincrono e ha uma conexao so. Isso e simples e rapido, mas tem
// uma armadilha: uma transacao aberta "pertence" a conexao inteira. Se, no
// meio dela, outra requisicao rodasse um comando, ele entraria na mesma
// transacao — e um ROLLBACK desfaria o que a outra pessoa gravou.
//
// Por isso, enquanto ha transacao aberta, todo comando de fora espera a vez.
// Quem esta dentro da transacao usa o `tx` que recebe, que nao espera.

import { DatabaseSync } from "node:sqlite";

import { montarInsercao } from "./sql.js";

function normalizar(parametros) {
  return parametros.map((p) => {
    if (p === undefined) return null;
    if (typeof p === "boolean") return p ? 1 : 0;
    return p;
  });
}

export class BancoSqlite {
  dialeto = "sqlite";

  #db;
  #preparados = new Map();
  #transacaoAtiva = null;

  constructor(arquivo) {
    this.#db = new DatabaseSync(arquivo);
    this.#db.exec("PRAGMA foreign_keys = ON");
    this.#db.exec("PRAGMA busy_timeout = 5000");
    // WAL deixa quem le nao esperar quem escreve — e o SQLite fica bem mais
    // confortavel com varias abas abertas. Nao existe para banco em memoria.
    if (arquivo !== ":memory:") this.#db.exec("PRAGMA journal_mode = WAL");
  }

  #preparar(sql) {
    let declaracao = this.#preparados.get(sql);
    if (!declaracao) {
      declaracao = this.#db.prepare(sql);
      // Limite simples: o painel tem poucas consultas distintas.
      if (this.#preparados.size > 300) this.#preparados.clear();
      this.#preparados.set(sql, declaracao);
    }
    return declaracao;
  }

  #ler(sql, parametros) {
    return this.#preparar(sql)
      .all(...normalizar(parametros))
      .map((linha) => ({ ...linha }));
  }

  #escrever(sql, parametros) {
    const r = this.#preparar(sql).run(...normalizar(parametros));
    return { alterados: Number(r.changes) };
  }

  #contexto() {
    const ctx = {
      dialeto: this.dialeto,
      consultar: async (sql, parametros = []) => this.#ler(sql, parametros),
      um: async (sql, parametros = []) => this.#ler(sql, parametros)[0],
      executar: async (sql, parametros = []) => this.#escrever(sql, parametros),
      executarDdl: async (lista) => lista.forEach((sql) => this.#db.exec(sql)),
      inserir: async (tabela, dados, { retorno = "id" } = {}) => {
        const [sql, parametros] = montarInsercao(tabela, dados, retorno);
        if (!retorno) {
          this.#escrever(sql, parametros);
          return undefined;
        }
        return this.#ler(sql, parametros)[0][retorno];
      },
    };
    return ctx;
  }

  // Cada metodo checa a fila e roda no mesmo trecho sincrono: entre o `while`
  // e a execucao nao ha `await`, entao nenhuma transacao pode começar no meio.

  async consultar(sql, parametros = []) {
    while (this.#transacaoAtiva) await this.#transacaoAtiva;
    return this.#ler(sql, parametros);
  }

  async um(sql, parametros = []) {
    while (this.#transacaoAtiva) await this.#transacaoAtiva;
    return this.#ler(sql, parametros)[0];
  }

  async executar(sql, parametros = []) {
    while (this.#transacaoAtiva) await this.#transacaoAtiva;
    return this.#escrever(sql, parametros);
  }

  async executarDdl(lista) {
    while (this.#transacaoAtiva) await this.#transacaoAtiva;
    lista.forEach((sql) => this.#db.exec(sql));
  }

  async inserir(tabela, dados, opcoes) {
    while (this.#transacaoAtiva) await this.#transacaoAtiva;
    return this.#contexto().inserir(tabela, dados, opcoes);
  }

  async transacao(corpo) {
    while (this.#transacaoAtiva) await this.#transacaoAtiva;
    let terminar;
    this.#transacaoAtiva = new Promise((ok) => {
      terminar = ok;
    });
    try {
      this.#db.exec("BEGIN IMMEDIATE");
      try {
        const resultado = await corpo(this.#contexto());
        this.#db.exec("COMMIT");
        return resultado;
      } catch (erro) {
        this.#db.exec("ROLLBACK");
        throw erro;
      }
    } finally {
      this.#transacaoAtiva = null;
      terminar();
    }
  }

  async fechar() {
    while (this.#transacaoAtiva) await this.#transacaoAtiva;
    this.#preparados.clear();
    this.#db.close();
  }
}
