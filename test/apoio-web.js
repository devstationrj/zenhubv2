// Ferramentas dos testes de tela: sobe o painel de verdade (banco em memoria,
// porta livre) e um "navegador" que guarda cookies e cuida do token de CSRF.

import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import pg from "pg";
import { newDb } from "pg-mem";

import { BancoPostgres } from "../backend/banco/postgres.js";
import { BancoSqlite } from "../backend/banco/sqlite.js";
import { montarConfig } from "../backend/config.js";
import * as contas from "../backend/dominio/contas.js";
import { iniciar } from "../backend/iniciar.js";

// O fetch verdadeiro, guardado antes de qualquer teste trocar o global para
// simular as APIs de fora. O "navegador" abaixo nunca usa o simulado.
const fetchReal = globalThis.fetch;

export const SENHA = "Senha-Forte-2026!";

const silencioso = { log() {}, warn() {}, error() {} };

async function limparMidiaProvisoria(pasta) {
  // Só a pasta criada por este helper; nunca a media/ real ou um override do teste.
  const absoluto = path.resolve(pasta);
  if (path.dirname(absoluto) !== path.resolve(os.tmpdir()) || !path.basename(absoluto).startsWith("central-web-test-")) {
    throw new Error("Pasta de mídia de teste fora do diretório temporário esperado.");
  }
  await rm(absoluto, { recursive: true, force: true });
}

/**
 * @returns {Promise<object>} { base, banco, central, hub, coleta, criarConta, navegador, encerrar }
 */
export async function subir({ env = {}, config: extraConfig = {}, limiteDeLogin, equipeAutomatica = true, registrar = silencioso } = {}) {
  const config = {
    ...montarConfig({
      DEBUG: "True", SECRET_KEY: "chave-de-teste-com-bem-mais-de-32-caracteres", PORT: "0", HOST: "127.0.0.1",
      ALLOWED_HOSTS: "127.0.0.1,localhost",
    }),
    ...extraConfig,
  };
  // TESTE_BANCO=pg roda a mesma suite contra o PostgreSQL simulado (pg-mem).
  // TESTE_BANCO=pg-real roda contra um PostgreSQL de verdade (TESTE_DATABASE_URL):
  // cada subida ganha um esquema proprio, apagado no fim, e os arquivos de teste
  // podem rodar em paralelo sem um ver as tabelas do outro.
  const esquema = process.env.TESTE_BANCO === "pg-real" ? await criarEsquemaDeTeste() : null;
  const banco = esquema
    ? new BancoPostgres(comEsquema(process.env.TESTE_DATABASE_URL, esquema))
    : process.env.TESTE_BANCO === "pg"
      ? new BancoPostgres(new (newDb().adapters.createPg().Pool)())
      : new BancoSqlite(":memory:");
  const midiaProvisoria = Object.hasOwn(extraConfig, "pastaMidia") ? null
    : await mkdtemp(path.join(os.tmpdir(), "central-web-test-"));
  if (midiaProvisoria) config.pastaMidia = midiaProvisoria;
  // (o iniciar() ja migra — migrar duas vezes so incomoda o pg-mem)
  let central;
  try {
    central = await iniciar({ config, banco, env, registrar, agendar: false, limiteDeLogin });
  } catch (erro) {
    await banco.fechar();
    if (esquema) await comCliente((c) => c.query(`DROP SCHEMA ${esquema} CASCADE`));
    if (midiaProvisoria) await limparMidiaProvisoria(midiaProvisoria);
    throw erro;
  }
  const base = `http://127.0.0.1:${central.porta}`;

  /**
   * Cria a conta. Desde 05/11/2026 conta sem equipe nao ve aba nenhuma, entao toda conta
   * que nao administra entra na equipe "Equipe de teste" (criada na primeira vez), com a
   * pessoa informada ou uma com o proprio nome de usuario. `semEquipe: true` deixa a
   * conta de fora, para os testes dessa regra; `subir({ equipeAutomatica: false })` desliga
   * para a suite inteira (as que montam as proprias equipes).
   */
  let equipeDeTodos = null;
  async function criarConta(username, grupo, extra = {}) {
    const id = await contas.criarUsuario(banco, {
      username, senha: SENHA, grupo, superusuario: extra.superusuario ?? false, email: extra.email ?? "",
    });
    if (extra.pessoa) {
      await banco.inserir("core_responsavel", {
        nome: extra.pessoa, area: "", ativo: 1, atualizado_em: "2026-01-01 00:00:00.000000", usuario_id: id,
      });
    }
    const administra = extra.superusuario || grupo === "Administracao";
    if (equipeAutomatica && !administra && !extra.semEquipe) {
      let pessoa = await banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [id]);
      if (!pessoa) pessoa = { id: await banco.inserir("core_responsavel", { nome: username, area: "", ativo: 1, atualizado_em: "2026-01-01 00:00:00.000000", usuario_id: id }) };
      if (!equipeDeTodos) {
        equipeDeTodos = await banco.inserir("core_equipe", { nome: "Equipe de teste", cor: "cinza", descricao: "", lider_id: null, pai_id: null, posicao: 0, atualizado_em: "2026-01-01 00:00:00.000000" });
      }
      await banco.inserir("core_equipemembro", { equipe_id: equipeDeTodos, pessoa_id: pessoa.id });
    }
    return id;
  }

  /**
   * Uma equipe de teste com as pessoas dessas contas (05/11/2026: projeto e arquivo sao
   * sempre de uma equipe, entao quase todo teste precisa de uma). Conta sem pessoa ganha
   * uma com o proprio nome de usuario. Devolve o id da equipe.
   */
  async function equipeDeTeste(nome, usernames, { lider = null } = {}) {
    const pessoas = [];
    for (const username of usernames) {
      const u = await banco.um("SELECT id FROM auth_user WHERE username = ?", [username]);
      if (!u) throw new Error(`conta ${username} nao existe`);
      let p = await banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [u.id]);
      if (!p) p = { id: await banco.inserir("core_responsavel", { nome: username, area: "", ativo: 1, atualizado_em: "2026-01-01 00:00:00.000000", usuario_id: u.id }) };
      pessoas.push(p.id);
    }
    const { salvarEquipe } = await import("../backend/dominio/equipes.js");
    const liderId = lider ? pessoas[usernames.indexOf(lider)] : null;
    return (await salvarEquipe(banco, { nome, cor: "azul", membros: pessoas, lider: liderId })).id;
  }

  return {
    base, banco, central, config, hub: central.hub, coleta: central.coleta, criarConta, equipeDeTeste,
    navegador: () => new Navegador(base),
    encerrar: async () => {
      try {
        await central.encerrar();
        if (esquema) await comCliente((c) => c.query(`DROP SCHEMA ${esquema} CASCADE`));
      } finally {
        if (midiaProvisoria) await limparMidiaProvisoria(midiaProvisoria);
      }
    },
  };
}

async function comCliente(corpo) {
  const url = process.env.TESTE_DATABASE_URL;
  if (!url) throw new Error("TESTE_BANCO=pg-real precisa de TESTE_DATABASE_URL (postgres://...)");
  const cliente = new pg.Client({ connectionString: url });
  await cliente.connect();
  try {
    return await corpo(cliente);
  } finally {
    await cliente.end();
  }
}

async function criarEsquemaDeTeste() {
  const esquema = `teste_${process.pid}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  await comCliente((c) => c.query(`CREATE SCHEMA ${esquema}`));
  return esquema;
}

/** A mesma URL, com as tabelas indo para (e sendo lidas de) `esquema`. */
function comEsquema(url, esquema) {
  const u = new URL(url);
  u.searchParams.set("options", `-c search_path=${esquema}`);
  return u.toString();
}

/** Um navegador minimo: cookies, sem seguir redirecionamento, e o token de CSRF da ultima pagina. */
export class Navegador {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
    this.csrf = "";
  }

  #cabecalhos(extra = {}) {
    const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    return { ...(cookie ? { cookie } : {}), ...extra };
  }

  #guardarCookies(resposta) {
    for (const linha of resposta.headers.getSetCookie?.() ?? []) {
      const [par] = linha.split(";");
      const i = par.indexOf("=");
      const nome = par.slice(0, i).trim();
      const valor = par.slice(i + 1).trim();
      if (/max-age=0/i.test(linha) || valor === "") this.cookies.delete(nome);
      else this.cookies.set(nome, valor);
    }
  }

  async pedir(caminho, { metodo = "GET", corpo, cabecalhos = {}, seguir = false } = {}) {
    const resposta = await fetchReal(this.base + caminho, {
      method: metodo,
      redirect: seguir ? "follow" : "manual",
      headers: this.#cabecalhos(cabecalhos),
      body: corpo,
    });
    this.#guardarCookies(resposta);
    const texto = await resposta.text();
    const achado = /name="_csrf" value="([^"]+)"|name="csrf-token" content="([^"]+)"/.exec(texto)
      ?? /content="([^"]+)" name="csrf-token"/.exec(texto);
    if (achado) this.csrf = achado[1] ?? achado[2];
    return { status: resposta.status, texto, cabecalhos: resposta.headers, local: resposta.headers.get("location") };
  }

  get(caminho, opcoes) {
    return this.pedir(caminho, opcoes);
  }

  /** POST de formulario, ja com o token de CSRF da ultima pagina vista. */
  post(caminho, dados = {}, { comCsrf = true, cabecalhos = {} } = {}) {
    // Um valor em lista (as caixas de "membros") vira o campo repetido, como o navegador manda.
    const corpo = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...(comCsrf ? { _csrf: this.csrf } : {}), ...dados })) {
      for (const item of [].concat(v)) corpo.append(k, item);
    }
    return this.pedir(caminho, {
      metodo: "POST", corpo, cabecalhos: { "content-type": "application/x-www-form-urlencoded", ...cabecalhos },
    });
  }

  /** POST com arquivo (multipart). */
  postArquivo(caminho, campos, arquivo, { comCsrf = true } = {}) {
    const form = new FormData();
    if (comCsrf) form.set("_csrf", this.csrf);
    for (const [k, v] of Object.entries(campos)) form.set(k, v);
    if (arquivo) form.set("imagem", new Blob([arquivo.buffer], { type: arquivo.tipo ?? "image/png" }), arquivo.nome ?? "arte.png");
    return this.pedir(caminho, { metodo: "POST", corpo: form });
  }

  async entrar(usuario, senha = SENHA) {
    await this.get("/contas/entrar/");
    return this.post("/contas/entrar/", { username: usuario, password: senha });
  }
}

// ------------------------------------------------------------------ SSE

/** Abre /eventos/ e junta o que chega. Devolve { eventos, esperar(fn), fechar() }. */
export async function abrirEventos(base, cookies, consulta) {
  const controle = new AbortController();
  const cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  const resposta = await fetchReal(`${base}/eventos/?${consulta}`, { headers: { cookie }, signal: controle.signal });
  const eventos = [];
  let pendente = "";
  let aviso = null;

  const leitura = (async () => {
    try {
      const leitor = resposta.body.getReader();
      const decodificador = new TextDecoder();
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        pendente += decodificador.decode(value, { stream: true });
        let corte;
        while ((corte = pendente.indexOf("\n\n")) >= 0) {
          const bloco = pendente.slice(0, corte);
          pendente = pendente.slice(corte + 2);
          const evento = /^event: (.+)$/m.exec(bloco)?.[1];
          const dados = /^data: (.+)$/m.exec(bloco)?.[1];
          if (evento) {
            eventos.push({ evento, dados: JSON.parse(dados) });
            aviso?.();
          }
        }
      }
    } catch {
      /* fechado de proposito */
    }
  })();

  return {
    status: resposta.status,
    tipo: resposta.headers.get("content-type"),
    eventos,
    /** Espera ate `condicao(eventos)` ficar verdadeira (ate 2 s). */
    async esperar(condicao, ms = 2000) {
      const limite = Date.now() + ms;
      while (Date.now() < limite) {
        if (condicao(eventos)) return true;
        await new Promise((ok) => {
          aviso = ok;
          setTimeout(ok, 25);
        });
      }
      return condicao(eventos);
    },
    fechar() {
      controle.abort();
      return leitura;
    },
  };
}
