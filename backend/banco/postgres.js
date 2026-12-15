// PostgreSQL (producao). Mesma interface do SQLite, para o resto do codigo nao
// saber em qual dos dois esta rodando.
//
// O que o driver devolve por padrao nao serve: DATE e TIMESTAMP viram objeto
// Date (e mudam de dia conforme o fuso do servidor) e NUMERIC/BIGINT viram
// texto. Aqui tudo volta no mesmo formato do SQLite — texto "AAAA-MM-DD",
// "AAAA-MM-DD HH:MM:SS.ffffff" e numero.

import pg from "pg";

import { montarInsercao } from "./sql.js";

const COMO_TEXTO = new Set([1082, 1083, 1114]); // DATE, TIME, TIMESTAMP
const COMO_NUMERO = new Set([20, 1700]); // BIGINT, NUMERIC
const PRAZO_DA_CONEXAO_MS = 10_000;

const tipos = {
  getTypeParser(oid, formato) {
    if (COMO_TEXTO.has(oid)) return (valor) => valor;
    if (COMO_NUMERO.has(oid)) return (valor) => (valor === null ? null : Number(valor));
    return pg.types.getTypeParser(oid, formato);
  },
};

/** O SQL do projeto usa `?`; o PostgreSQL quer $1, $2... */
export function numerarMarcas(sql) {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
}

const dois = (n) => String(n).padStart(2, "0");

/**
 * Se o driver devolver Date para uma coluna de data (um Pool criado sem os
 * `tipos` acima, ou um simulador), volta ao texto que o resto do codigo espera.
 * Usa o tipo da coluna que o proprio resultado informa: um Date sozinho nao diz
 * se era DATE ou TIMESTAMP.
 */
function normalizarLinhas(resultado) {
  const rows = resultado.rows ?? [];
  const tipoPorColuna = new Map((resultado.fields ?? []).map((f) => [f.name, f.dataTypeID]));

  for (const linha of rows) {
    for (const nome of Object.keys(linha)) {
      const v = linha[nome];
      if (!(v instanceof Date) || Number.isNaN(v.getTime())) continue;

      const dia = `${v.getUTCFullYear()}-${dois(v.getUTCMonth() + 1)}-${dois(v.getUTCDate())}`;
      const hora = `${dois(v.getUTCHours())}:${dois(v.getUTCMinutes())}:${dois(v.getUTCSeconds())}`;
      // Sem metadado da coluna (simulador), Date exatamente a meia-noite UTC e
      // um DATE; qualquer outro e um TIMESTAMP.
      const tipo = tipoPorColuna.get(nome) ?? (v.getTime() % 86_400_000 === 0 ? 1082 : 1114);

      if (tipo === 1082) linha[nome] = dia;
      else if (tipo === 1083) linha[nome] = hora;
      else linha[nome] = `${dia} ${hora}.${String(v.getUTCMilliseconds()).padStart(3, "0")}000`;
    }
  }
  return rows;
}

// O PostgreSQL recusa o caractere nulo dentro de texto (o SQLite e o pg-mem
// aceitam): um ?canal=%00 na URL virava erro 500. Ele nunca e texto de verdade.
const NULO = /\u0000/g;

function normalizar(parametros) {
  return parametros.map((p) =>
    p === undefined ? null
    : typeof p === "boolean" ? (p ? 1 : 0)
    : typeof p === "string" ? p.replace(NULO, "")
    : p);
}

function contextoDe(executor, dialeto) {
  const consultar = async (sql, parametros = []) =>
    normalizarLinhas(await executor.query(numerarMarcas(sql), normalizar(parametros)));
  return {
    dialeto,
    consultar,
    um: async (sql, parametros = []) => (await consultar(sql, parametros))[0],
    executar: async (sql, parametros = []) => ({
      alterados: (await executor.query(numerarMarcas(sql), normalizar(parametros))).rowCount ?? 0,
    }),
    executarDdl: async (lista) => {
      for (const sql of lista) await executor.query(sql);
    },
    inserir: async (tabela, dados, { retorno = "id" } = {}) => {
      const [sql, parametros] = montarInsercao(tabela, dados, retorno);
      if (!retorno) {
        await executor.query(numerarMarcas(sql), normalizar(parametros));
        return undefined;
      }
      return (await consultar(sql, parametros))[0][retorno];
    },
  };
}

export class BancoPostgres {
  dialeto = "postgres";

  #pool;

  /** @param {string|object} origem  URL de conexao, ou um Pool ja pronto (testes). */
  constructor(origem) {
    this.#pool =
      typeof origem === "string"
        ? // Sem prazo, um banco inalcancavel deixa cada pedido pendurado esperando conexao.
          new pg.Pool({ connectionString: origem, max: 10, types: tipos, connectionTimeoutMillis: PRAZO_DA_CONEXAO_MS })
        : origem;
    // O pool avisa por "error" quando uma conexao OCIOSA cai (o banco reiniciou, a rede
    // cortou). Sem ninguem ouvindo, o EventEmitter lanca e derruba o processo inteiro, com
    // as salas e os canais de tempo real junto. A conexao ja foi descartada pelo pool; a
    // proxima consulta abre outra. So o codigo vai para o log: a mensagem pode trazer o host.
    if (typeof this.#pool?.on === "function") {
      this.#pool.on("error", (erro) => {
        console.error(`[banco] conexão ociosa do pool caiu (${erro?.code ?? erro?.name ?? "erro"}); o pool segue com as demais.`);
      });
    }
  }

  #geral = null;

  get #contexto() {
    this.#geral ??= contextoDe(this.#pool, this.dialeto);
    return this.#geral;
  }

  consultar(sql, parametros) {
    return this.#contexto.consultar(sql, parametros);
  }

  um(sql, parametros) {
    return this.#contexto.um(sql, parametros);
  }

  executar(sql, parametros) {
    return this.#contexto.executar(sql, parametros);
  }

  executarDdl(lista) {
    return this.#contexto.executarDdl(lista);
  }

  inserir(tabela, dados, opcoes) {
    return this.#contexto.inserir(tabela, dados, opcoes);
  }

  async transacao(corpo) {
    const cliente = await this.#pool.connect();
    try {
      await cliente.query("BEGIN");
      try {
        const resultado = await corpo(contextoDe(cliente, this.dialeto));
        await cliente.query("COMMIT");
        return resultado;
      } catch (erro) {
        await cliente.query("ROLLBACK");
        throw erro;
      }
    } finally {
      cliente.release();
    }
  }

  async fechar() {
    await this.#pool.end();
  }
}
