// O servico de coleta (o que esta fresco, o que grava, o que protege) e o
// agendador que o chama sozinho.

import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

import { migrar } from "../backend/banco/migracoes.js";
import { BancoSqlite } from "../backend/banco/sqlite.js";
import { hojeNoFuso, primeiroDoMes } from "../backend/dominio/tempo.js";
import { iniciarAgendador } from "../backend/integracoes/agendador.js";
import { criarServicoDeColeta, avisosDaColeta, CANAL_DA_INTEGRACAO } from "../backend/integracoes/servico.js";
import { INTEGRACOES, estado, temColetaAutomatica } from "../backend/integracoes/registro.js";
import { FONTES } from "../backend/integracoes/fontes.js";

const FUSO = "America/Sao_Paulo";
const silencioso = { log() {}, warn() {}, error() {} };

let banco;
let publicados;
let hoje;
let periodo;

/** Uma fonte falsa: `dados` (ou funcao) e o que a "API" devolve; conta quantas vezes foi chamada. */
function fonte(chave, comportamento) {
  const f = { chave, variaveis: [`${chave.toUpperCase()}_TOKEN`], chamadas: 0 };
  f.buscar = async (...args) => {
    f.chamadas++;
    return typeof comportamento === "function" ? comportamento(...args) : comportamento;
  };
  return f;
}
const ENV = { META_ADS_TOKEN: "x", YOUTUBE_TOKEN: "x", GOOGLE_ADS_TOKEN: "x" };

function servico(fontes, env = ENV) {
  return criarServicoDeColeta({
    banco, env, fuso: FUSO, fontes, registrar: silencioso,
    publicar: (assunto, dados) => publicados.push({ assunto, dados }),
  });
}
const linha = (canal) => banco.um("SELECT * FROM core_metrica WHERE canal = ? AND periodo = ?", [canal, periodo]);
const envelhecer = (canal, minutos) =>
  banco.executar("UPDATE core_metrica SET atualizado_em = ? WHERE canal = ?", [
    new Date(Date.now() - minutos * 60_000).toISOString().replace("T", " ").replace("Z", "000"), canal,
  ]);

beforeEach(async () => {
  banco = new BancoSqlite(":memory:");
  await migrar(banco);
  publicados = [];
  hoje = hojeNoFuso(FUSO);
  periodo = primeiroDoMes(hoje);
});

// Os canais reais das tres fontes que existem.
const meta = (comportamento) => fonte("meta_ads", comportamento);
const youtube = (comportamento) => fonte("youtube", comportamento);
const google = (comportamento) => fonte("google_ads", comportamento);
const DADOS = { investimento: 150.556, alcance: 1000, leads: 12 };

describe("gravar o que a API trouxe", () => {
  test("cada integracao vai para o seu canal, com a origem certa", async () => {
    const f = [meta(DADOS), youtube({ alcance: 5000, inscritos: 300, videos: 42 }), google({ investimento: 2.5, alcance: 8000, leads: 3 })];
    const r = await servico(f).coletar();

    assert.deepEqual(r.map((x) => [x.chave, x.situacao]), [["meta_ads", "gravado"], ["youtube", "gravado"], ["google_ads", "gravado"]]);
    assert.deepEqual(r.map((x) => x.nome), ["Meta Ads", "YouTube", "Google Ads"]);
    const trafego = await linha("trafego");
    assert.deepEqual([trafego.investimento, trafego.alcance, trafego.leads, trafego.origem], [150.56, 1000, 12, "meta_ads"]);
    assert.equal((await linha("youtube")).alcance, 5000);
    assert.equal((await linha("youtube")).leads, 0, "youtube so traz alcance");
    assert.equal((await linha("google_ads")).origem, "google_ads");
  });

  test("o mes gravado e o de hoje no fuso da empresa (dia 1)", async () => {
    await servico([meta(DADOS)]).coletar({ chaves: ["meta_ads"] });
    assert.equal((await banco.um("SELECT periodo FROM core_metrica")).periodo, periodo);
    assert.match(periodo, /^\d{4}-\d{2}-01$/);
  });

  test("numeros estranhos da API nao quebram o banco: negativo, decimal e lixo viram inteiro >= 0", async () => {
    await servico([meta({ investimento: 10, alcance: -5, leads: 3.9 })]).coletar({ chaves: ["meta_ads"] });
    const m = await linha("trafego");
    assert.deepEqual([m.alcance, m.leads], [0, 3]);
    await banco.executar("DELETE FROM core_metrica");
    await servico([meta({ investimento: "abc", alcance: "x", leads: null })]).coletar({ chaves: ["meta_ads"] });
    assert.deepEqual([(await linha("trafego")).investimento, (await linha("trafego")).alcance], [0, 0]);
  });

  test("coletar de novo atualiza a mesma linha e nao apaga conversas nem observacoes", async () => {
    const s = servico([meta(DADOS)]);
    await s.coletar({ chaves: ["meta_ads"] });
    await banco.executar("UPDATE core_metrica SET conversas = 7, observacoes = 'nota' WHERE canal = 'trafego'");
    await envelhecer("trafego", 10);
    await s.coletar({ chaves: ["meta_ads"] });
    const m = await linha("trafego");
    assert.equal((await banco.consultar("SELECT id FROM core_metrica")).length, 1);
    assert.deepEqual([m.conversas, m.observacoes], [7, "nota"]);
  });
});

describe("os freios: 5 minutos e 30 segundos", () => {
  test("numero recem-buscado nao e buscado de novo — e a API nem e chamada", async () => {
    const f = meta(DADOS);
    const s = servico([f]);
    await s.coletar({ chaves: ["meta_ads"] });
    const r = await s.coletar({ chaves: ["meta_ads"] });
    assert.equal(r[0].situacao, "fresca");
    assert.equal(f.chamadas, 1);
  });

  test("depois de 5 minutos busca de novo", async () => {
    const f = meta(DADOS);
    const s = servico([f]);
    await s.coletar({ chaves: ["meta_ads"] });
    await envelhecer("trafego", 4);
    assert.equal((await s.coletar({ chaves: ["meta_ads"] }))[0].situacao, "fresca");
    await envelhecer("trafego", 6);
    assert.equal((await s.coletar({ chaves: ["meta_ads"] }))[0].situacao, "gravado");
    assert.equal(f.chamadas, 2);
  });

  test("forcar ffura os 5 minutos mas nao o piso de 30 segundos", async () => {
    const f = meta(DADOS);
    const s = servico([f]);
    await s.coletar({ chaves: ["meta_ads"] });
    await envelhecer("trafego", 2);
    assert.equal((await s.coletar({ chaves: ["meta_ads"], forcar: true }))[0].situacao, "gravado");
    // acabou de gravar: nem o botao busca outra vez
    assert.equal((await s.coletar({ chaves: ["meta_ads"], forcar: true }))[0].situacao, "fresca");
    assert.equal(f.chamadas, 2);
  });

  test("so busca o que precisa: uma fresca, uma velha, uma nunca buscada", async () => {
    const fs = [meta(DADOS), youtube({ alcance: 1 }), google(DADOS)];
    const s = servico(fs);
    await s.coletar({ chaves: ["meta_ads", "youtube"] });
    await envelhecer("youtube", 10);
    const r = await s.coletar();
    assert.deepEqual(r.map((x) => x.situacao), ["fresca", "gravado", "gravado"]);
    assert.deepEqual(fs.map((f) => f.chamadas), [1, 2, 1]);
  });
});

describe("lancamento manual e sagrado", () => {
  test("se ha um lancamento a mao neste mes, a coleta nem chama a API e avisa", async () => {
    await banco.inserir("core_metrica", {
      canal: "trafego", periodo, investimento: 999, alcance: 1, leads: 1, conversas: 0, origem: "manual", observacoes: "", atualizado_em: "2020-01-01 00:00:00.000000",
    });
    const f = meta(DADOS);
    const r = await servico([f]).coletar({ chaves: ["meta_ads"] });
    assert.equal(r[0].situacao, "manual");
    assert.equal(f.chamadas, 0, "nem gasta cota");
    assert.equal((await linha("trafego")).investimento, 999);
    assert.deepEqual(avisosDaColeta(r), [{ ruim: false, texto: avisosDaColeta(r)[0].texto }]);
    assert.match(avisosDaColeta(r)[0].texto, /Apague o lançamento para voltar ao automático/);
  });

  test("e se a pessoa lancar a mao NO MEIO da busca, a gravacao nao passa por cima", async () => {
    const f = meta(async () => {
      // enquanto a API "responde", alguem digita o numero na tela
      await banco.inserir("core_metrica", {
        canal: "trafego", periodo, investimento: 5, alcance: 5, leads: 5, conversas: 0, origem: "manual", observacoes: "", atualizado_em: "2026-01-01 00:00:00.000000",
      });
      return DADOS;
    });
    const r = await servico([f]).coletar({ chaves: ["meta_ads"] });
    assert.equal(r[0].situacao, "manual");
    assert.deepEqual([(await linha("trafego")).leads, (await linha("trafego")).origem], [5, "manual"]);
  });

  test("outro mes nao interfere: manual de mes passado nao bloqueia o de agora", async () => {
    await banco.inserir("core_metrica", {
      canal: "trafego", periodo: "2020-01-01", investimento: 1, alcance: 1, leads: 1, conversas: 0, origem: "manual", observacoes: "", atualizado_em: "2020-01-01 00:00:00.000000",
    });
    assert.equal((await servico([meta(DADOS)]).coletar({ chaves: ["meta_ads"] }))[0].situacao, "gravado");
  });
});

describe("falhas e situacoes", () => {
  test("uma que falha nao derruba as outras, e o motivo vem sem segredo", async () => {
    const env = { ...ENV, META_ADS_TOKEN: "segredo-comprido-da-meta" };
    const ruim = meta(async () => { throw new Error("token rejeitado: segredo-comprido-da-meta"); });
    const r = await servico([ruim, youtube({ alcance: 9 })], env).coletar({ chaves: ["meta_ads", "youtube"] });
    assert.deepEqual(r.map((x) => x.situacao), ["falhou", "gravado"]);
    assert.equal(r[0].erro, "token rejeitado: ***");
    assert.equal((await linha("youtube")).alcance, 9);
    assert.equal(await linha("trafego"), undefined, "a que falhou nao gravou nada");
  });

  test("sem chave e vazia nao gravam, e aparecem como tal", async () => {
    const r = await servico([meta(DADOS), youtube(null)], { YOUTUBE_TOKEN: "x" }).coletar({ chaves: ["meta_ads", "youtube"] });
    assert.deepEqual(r.map((x) => x.situacao), ["sem_chave", "vazia"]);
    assert.equal((await banco.consultar("SELECT id FROM core_metrica")).length, 0);
  });

  test("chave desconhecida e ignorada e repetida conta uma vez", async () => {
    const f = meta(DADOS);
    const r = await servico([f]).coletar({ chaves: ["nao_existe", "meta_ads", "meta_ads"] });
    assert.deepEqual(r.map((x) => x.chave), ["meta_ads"]);
    assert.equal(f.chamadas, 1);
  });
});

describe("uma coleta de cada vez", () => {
  test("pedidos ao mesmo tempo dividem a mesma busca: a API e chamada uma vez so", async () => {
    let liberar;
    let segurar = true; // so a primeira busca fica esperando; as seguintes respondem na hora
    const f = meta(() => (segurar ? new Promise((ok) => { liberar = () => ok(DADOS); }) : DADOS));
    const s = servico([f]);

    const a = s.coletar({ chaves: ["meta_ads"] });
    const b = s.coletar({ chaves: ["meta_ads"] });
    const c = s.coletar({ chaves: ["meta_ads"], forcar: true });
    await new Promise((ok) => setTimeout(ok, 20));
    segurar = false;
    liberar();

    const [ra, rb, rc] = await Promise.all([a, b, c]);
    assert.equal(f.chamadas, 1);
    assert.deepEqual(ra, rb);
    assert.deepEqual(ra, rc);
    // e depois de terminar, uma nova coleta volta a funcionar normalmente
    await envelhecer("trafego", 10);
    await s.coletar({ chaves: ["meta_ads"] });
    assert.equal(f.chamadas, 2);
  });

  test("REGRESSAO: a coleta de um dia de outro mes grava naquele mes e busca ate aquele dia", async () => {
    let periodoPedido;
    const f = meta((p) => { periodoPedido = p; return DADOS; });
    const r = await servico([f]).coletar({ chaves: ["meta_ads"], forcar: true, dia: "2026-08-31" });
    assert.equal(r[0].situacao, "gravado");
    assert.deepEqual(periodoPedido, { inicio: "2026-08-01", fim: "2026-08-31" });
    assert.ok(await banco.um("SELECT id FROM core_metrica WHERE canal = 'trafego' AND periodo = '2026-08-01'"));
  });

  test("REGRESSAO: o fechamento de outro dia nao pega carona na coleta de hoje em andamento", async () => {
    let liberar;
    let segurar = true;
    const pedidos = [];
    const f = meta((p) => {
      pedidos.push(p.fim);
      return segurar ? new Promise((ok) => { liberar = () => ok(DADOS); }) : DADOS;
    });
    const s = servico([f]);
    const deHoje = s.coletar({ chaves: ["meta_ads"] });
    const fechamento = s.coletar({ chaves: ["meta_ads"], forcar: true, dia: "2026-08-31" });
    await new Promise((ok) => setTimeout(ok, 20));
    segurar = false;
    liberar();
    await Promise.all([deHoje, fechamento]);
    assert.deepEqual(pedidos, [hoje, "2026-08-31"]);
  });

  test("uma coleta que estoura excecao nao trava as proximas", async () => {
    await banco.executarDdl(["DROP TABLE core_metrica"]);
    const s = servico([meta(DADOS)]);
    await assert.rejects(s.coletar({ chaves: ["meta_ads"] }));
    await migrar(banco).catch(() => {});
    await banco.executarDdl(["CREATE TABLE IF NOT EXISTS core_metrica (id integer primary key autoincrement, canal varchar(20) not null, periodo date not null, investimento decimal not null, alcance integer not null, leads integer not null, conversas integer not null, origem varchar(20) not null, observacoes text not null, atualizado_em datetime not null, constraint metrica_unica_por_canal_periodo unique (canal, periodo))"]);
    assert.equal((await s.coletar({ chaves: ["meta_ads"] }))[0].situacao, "gravado");
  });
});

describe("avisar quem esta olhando", () => {
  test("numero novo publica 'canais' com os avisos; nada de novo, silencio", async () => {
    const s = servico([meta(DADOS)]);
    await s.coletar({ chaves: ["meta_ads"] });
    assert.deepEqual(publicados.map((p) => p.assunto), ["canais"]);
    await s.coletar({ chaves: ["meta_ads"] });
    assert.equal(publicados.length, 1, "fresca: ninguem e empurrado a toa");
  });

  test("um aviso de falha e publicado uma vez, nao a cada rodada", async () => {
    const s = servico([meta(async () => { throw new Error("HTTP 500"); })]);
    await s.coletar({ chaves: ["meta_ads"] });
    await s.coletar({ chaves: ["meta_ads"] });
    await s.coletar({ chaves: ["meta_ads"] });
    assert.equal(publicados.length, 1);
    assert.match(publicados[0].dados.avisos[0].texto, /Meta Ads não respondeu/);
    assert.equal(publicados[0].dados.avisos[0].ruim, true);
    assert.equal(s.ultimo().avisos.length, 1, "quem abre a tela depois tambem sabe");
  });

  test("quando volta ao normal, o aviso some (e isso tambem e publicado)", async () => {
    let falha = true;
    const s = servico([meta(async () => { if (falha) throw new Error("HTTP 500"); return DADOS; })]);
    await s.coletar({ chaves: ["meta_ads"] });
    falha = false;
    await s.coletar({ chaves: ["meta_ads"] });
    assert.deepEqual(publicados.map((p) => p.dados.avisos.length), [1, 0]);
  });
});

describe("o catalogo e as fontes nao divergem", () => {
  test("toda fonte tem canal, ficha na tela de Conexoes e as mesmas variaveis", () => {
    for (const f of FONTES) {
      assert.ok(CANAL_DA_INTEGRACAO[f.chave], `${f.chave} sem canal`);
      const ficha = INTEGRACOES.find((i) => i.chave === f.chave);
      assert.ok(ficha, `${f.chave} sem ficha`);
      assert.deepEqual(ficha.variaveis, f.variaveis);
    }
    assert.deepEqual(Object.keys(CANAL_DA_INTEGRACAO).sort(), FONTES.map((f) => f.chave).sort());
  });

  test("estado: ligada, incompleta ou desligada — so olhando o ambiente", () => {
    const meta = INTEGRACOES.find((i) => i.chave === "meta_ads");
    assert.deepEqual(estado(meta, { META_ADS_TOKEN: "a", META_ADS_ACCOUNT_ID: "b" }), ["configurada", []]);
    assert.deepEqual(estado(meta, { META_ADS_TOKEN: "a" }), ["parcial", ["META_ADS_ACCOUNT_ID"]]);
    assert.deepEqual(estado(meta, {}), ["desligada", ["META_ADS_TOKEN", "META_ADS_ACCOUNT_ID"]]);
    assert.equal(temColetaAutomatica({ META_ADS_TOKEN: "a", META_ADS_ACCOUNT_ID: "b" }), true);
    assert.equal(temColetaAutomatica({ TRELLO_KEY: "a", TRELLO_TOKEN: "b", TRELLO_BOARD_ID: "c" }), false, "trello nao e metrica");
    assert.equal(temColetaAutomatica({}), false);
  });
});

describe("agendador", () => {
  function preparar({ interessados = true, agora }) {
    const chamadas = [];
    const s = { coletar: async (o) => { chamadas.push(o ?? {}); return []; } };
    const hub = { temInteressados: () => interessados };
    const ag = iniciarAgendador({ servico: s, hub, fuso: FUSO, agora: () => agora.atual, registrar: silencioso, intervaloMs: 3_600_000 });
    return { chamadas, ag };
  }

  test("com alguem acompanhando os Canais, pede a coleta; sem ninguem, nao chama a API", async () => {
    const agora = { atual: new Date("2026-09-25T15:00:00Z") };
    const com = preparar({ interessados: true, agora });
    await com.ag.passo();
    assert.deepEqual(com.chamadas, [{}]);
    com.ag.parar();

    const sem = preparar({ interessados: false, agora });
    await sem.ag.passo();
    assert.deepEqual(sem.chamadas, []);
    sem.ag.parar();
  });

  test("as 3h da manha fazem o fechamento do dia (forcado) uma vez so, mesmo sem ninguem olhando", async () => {
    const agora = { atual: new Date("2026-09-25T05:00:00Z") }; // 02:00 em Sao Paulo
    const { chamadas, ag } = preparar({ interessados: false, agora });
    await ag.passo();
    assert.deepEqual(chamadas, [], "ainda nao deu 3h");

    agora.atual = new Date("2026-09-25T06:30:00Z"); // 03:30
    await ag.passo();
    assert.deepEqual(chamadas, [{ forcar: true, dia: "2026-09-24" }], "fecha o dia que terminou");
    await ag.passo();
    assert.equal(chamadas.length, 1, "no mesmo dia, so uma vez");

    agora.atual = new Date("2026-09-26T06:30:00Z");
    await ag.passo();
    assert.equal(chamadas.length, 2, "no dia seguinte, de novo");
    ag.parar();
  });

  test("REGRESSAO: no dia 1, o fechamento e do ultimo dia do mes anterior", async () => {
    const agora = { atual: new Date("2026-10-01T05:00:00Z") }; // 02:00 do dia 1 em Sao Paulo
    const { chamadas, ag } = preparar({ interessados: false, agora });
    agora.atual = new Date("2026-10-01T06:30:00Z");
    await ag.passo();
    assert.deepEqual(chamadas, [{ forcar: true, dia: "2026-09-30" }]);
    ag.parar();
  });

  test("ligar o servidor depois das 3h nao dispara fechamento (reiniciar nao pode virar rodada de chamadas)", async () => {
    const { chamadas, ag } = preparar({ interessados: false, agora: { atual: new Date("2026-09-25T18:00:00Z") } });
    await ag.passo();
    assert.deepEqual(chamadas, []);
    ag.parar();
  });

  test("REGRESSAO: o fechamento que falha tenta de novo (so o que faltou), com intervalo e limite", async () => {
    const agora = { atual: new Date("2026-09-25T05:00:00Z") }; // 02:00 em Sao Paulo
    const chamadas = [], avisos = [], erros = [];
    let resposta = () => { throw new Error("banco caiu"); };
    const ag = iniciarAgendador({
      servico: { coletar: async (o) => { chamadas.push(o ?? {}); return resposta(); } },
      hub: { temInteressados: () => false }, fuso: FUSO, intervaloMs: 3_600_000, agora: () => agora.atual,
      registrar: { ...silencioso, warn: (m) => avisos.push(m), error: (m) => erros.push(m) },
    });
    const fechamento = { forcar: true, dia: "2026-09-24" };

    agora.atual = new Date("2026-09-25T06:00:00Z"); // 03:00
    await ag.passo();
    assert.deepEqual(chamadas, [fechamento]);
    assert.match(avisos[0], /tentativa 1 de 4.*banco caiu/);

    agora.atual = new Date("2026-09-25T06:01:00Z");
    await ag.passo();
    assert.equal(chamadas.length, 1, "um minuto depois ainda nao: nada de rajada nas plataformas");

    resposta = () => [{ chave: "ga4", nome: "Google Analytics", situacao: "gravado" }, { chave: "meta", nome: "Meta Ads", situacao: "falhou", erro: "503" }];
    agora.atual = new Date("2026-09-25T06:15:00Z");
    await ag.passo();
    assert.deepEqual(chamadas[1], fechamento, "depois de uma excecao, tenta tudo de novo");
    assert.match(avisos[1], /tentativa 2 de 4.*Meta Ads/);

    resposta = () => [{ chave: "meta", nome: "Meta Ads", situacao: "gravado" }];
    agora.atual = new Date("2026-09-25T06:30:00Z");
    await ag.passo();
    assert.deepEqual(chamadas[2], { ...fechamento, chaves: ["meta"] }, "so o canal que faltou");

    agora.atual = new Date("2026-09-25T07:30:00Z");
    await ag.passo();
    assert.equal(chamadas.length, 3, "fechou: nao chama mais no mesmo dia");
    assert.deepEqual(erros, []);
    ag.parar();
  });

  test("o fechamento desiste depois de quatro tentativas e registra o que faltou", async () => {
    const agora = { atual: new Date("2026-09-25T05:00:00Z") };
    const chamadas = [], erros = [];
    const ag = iniciarAgendador({
      servico: { coletar: async (o) => { chamadas.push(o ?? {}); return [{ chave: "meta", nome: "Meta Ads", situacao: "falhou", erro: "503" }]; } },
      hub: { temInteressados: () => false }, fuso: FUSO, intervaloMs: 3_600_000, agora: () => agora.atual,
      registrar: { ...silencioso, error: (m) => erros.push(m) },
    });
    for (let minuto = 0; minuto <= 120; minuto += 5) {
      agora.atual = new Date(Date.parse("2026-09-25T06:00:00Z") + minuto * 60_000);
      await ag.passo();
    }
    assert.equal(chamadas.length, 4);
    assert.match(erros[0], /2026-09-24 ficou incompleto depois de 4 tentativas: sem Meta Ads/);

    agora.atual = new Date("2026-09-26T06:00:00Z");
    await ag.passo();
    assert.deepEqual(chamadas[4], { forcar: true, dia: "2026-09-25" }, "o dia seguinte comeca do zero, com todos os canais");
    ag.parar();
  });

  test("falha na coleta e registrada e nao derruba o agendador", async () => {
    const erros = [];
    const ag = iniciarAgendador({
      servico: { coletar: async () => { throw new Error("banco caiu"); } },
      hub: { temInteressados: () => true }, fuso: FUSO, intervaloMs: 3_600_000,
      agora: () => new Date("2026-09-25T15:00:00Z"), registrar: { ...silencioso, error: (m) => erros.push(m) },
    });
    await ag.passo();
    assert.match(erros[0], /banco caiu/);
    ag.parar();
  });
});
