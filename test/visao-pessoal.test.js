import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { organizarVisao, preferenciasDaVisao, registrarUso } from "../backend/dominio/visao-pessoal.js";
import { subir } from "./apoio-web.js";

let app, ana, bia, navegador;
before(async () => {
  app = await subir();
  ana = await app.criarConta("ana", "Marketing");
  bia = await app.criarConta("bia", "Diretoria");
  navegador = app.navegador(); await navegador.entrar("ana");
});
after(() => app.encerrar());

function exemplo(extra = {}) {
  return {
    secoes: ["tudo", "demandas", "agenda", "esteira", "vendas", "anuncios"].map((chave) => ({ chave })),
    perfil: "marketing", preferencias: { prioridade: "auto", uso: [] },
    demandas: { n_quadros: 1, recentes: [], atrasadas: 0, vencem_logo: 0 },
    visao: { hoje_agenda: [], proximos: [], projetos_ativos: 1 },
    trabalho: { n_abertos: 0, n_atrasados: 0, atencao: [] }, avisos: [], ligada: { vendas: false, anuncios: false },
    agora: new Date("2026-10-22T15:00:00Z"), ...extra,
  };
}

test("a frequencia recente muda a ordem; um prazo vencido e a preferencia explicita tem prioridade", () => {
  const preferencias = { prioridade: "auto", uso: [{ secao: "agenda", acessos: 8, ultimo_em: "2026-10-22 13:00:00.000000" }] };
  let resultado = organizarVisao(exemplo({ preferencias }));
  assert.equal(resultado.atalhos[0].chave, "agenda");
  assert.match(resultado.atalhos[0].motivo, /mais usa/);
  assert.equal(resultado.frentes.esteira.mostrar, false);
  const demandas = { n_quadros: 1, recentes: [], atrasadas: 1, vencem_logo: 0 };
  resultado = organizarVisao(exemplo({ preferencias, demandas }));
  assert.equal(resultado.atalhos[0].chave, "demandas");
  resultado = organizarVisao(exemplo({ preferencias: { ...preferencias, prioridade: "agenda" }, demandas }));
  assert.equal(resultado.atalhos[0].chave, "agenda");
  // Uso antigo nao prende o painel na rotina de meses atras.
  resultado = organizarVisao(exemplo({ preferencias: { prioridade: "auto", uso: [{ ...preferencias.uso[0], acessos: 100, ultimo_em: "2026-08-01 13:00:00.000000" }] } }));
  assert.equal(resultado.atalhos[0].chave, "demandas");
});

test("contadores sao agregados por conta e limitados a uma visita por meia hora", async () => {
  const agora = new Date("2026-10-22T12:00:00Z");
  await registrarUso(app.banco, ana, "agenda", agora);
  await registrarUso(app.banco, ana, "agenda", new Date("2026-10-22T12:05:00Z"));
  await registrarUso(app.banco, ana, "agenda", new Date("2026-10-22T12:31:00Z"));
  await registrarUso(app.banco, bia, "agenda", agora);
  await registrarUso(app.banco, ana, "<script>", agora);
  assert.equal((await preferenciasDaVisao(app.banco, ana)).uso.find((u) => u.secao === "agenda").acessos, 2);
  assert.equal((await preferenciasDaVisao(app.banco, bia)).uso[0].acessos, 1);
  assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_usosecao")).n, 2);
  await registrarUso(app.banco, bia, "agenda", new Date("2026-10-23T12:00:00Z"));
  assert.equal((await preferenciasDaVisao(app.banco, bia)).uso[0].acessos, 2);
  await registrarUso(app.banco, bia, "agenda", new Date("2026-11-24T12:00:00Z"));
  assert.equal((await preferenciasDaVisao(app.banco, bia)).uso[0].acessos, 1, "uma area abandonada por um mes recomeça a contagem");
});

test("navegacao registra uso; blocos vivos, erros, anonimos e a propria inicial nao inflam o contador", async () => {
  await app.banco.executar("DELETE FROM core_usosecao WHERE usuario_id = ?", [ana]);
  await navegador.get("/demandas/?parcial=principal");
  await navegador.get("/demandas/999999/");
  await navegador.get("/");
  await app.navegador().get("/demandas/");
  assert.deepEqual((await preferenciasDaVisao(app.banco, ana)).uso, []);
  await navegador.get("/demandas/");
  await navegador.get("/demandas/");
  const uso = (await preferenciasDaVisao(app.banco, ana)).uso;
  assert.equal(uso.length, 1);
  assert.equal(uso[0].secao, "demandas");
  assert.equal(uso[0].acessos, 1);
});

test("personalizacao exige login e CSRF, valida a area liberada e so altera a propria conta", async () => {
  assert.equal((await navegador.post("/visao/preferencia/", { prioridade: "agenda" }, { comCsrf: false })).status, 403);
  assert.equal((await navegador.post("/visao/preferencia/", { prioridade: "chat" })).status, 400);
  assert.equal((await navegador.post("/visao/preferencia/", { prioridade: "tudo" })).status, 400);
  const r = await navegador.post("/visao/preferencia/", { prioridade: "agenda", usuario_id: bia });
  assert.equal(r.status, 303);
  assert.equal((await preferenciasDaVisao(app.banco, ana)).prioridade, "agenda");
  assert.equal((await preferenciasDaVisao(app.banco, bia)).prioridade, "auto");
  const inicio = (await navegador.get("/meu-dia/")).texto;
  assert.match(inicio,/value="agenda" selected/);assert.match(inicio,/data-home-unificado/);
  const pagina = (await navegador.get("/?legado=1")).texto;
  assert.match(pagina, /value="agenda" selected/);
  assert.match(pagina, /data-fonte="tudo agenda" data-ordem="0"/);
  const ordemNoHtml = [...pagina.matchAll(/<section class="metricas-secao" data-fonte="[^"]+" data-ordem="(\d)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(ordemNoHtml, [...ordemNoHtml].sort((a, b) => a - b), "a ordem de tabulacao acompanha a prioridade visual");
  assert.match(pagina, /data-fonte="demandas"/);
  assert.match(pagina, /Seu próximo passo começa aqui/);
  await navegador.post("/visao/preferencia/", { prioridade: "auto" });
  assert.equal((await preferenciasDaVisao(app.banco, ana)).prioridade, "auto");
});

test("cards do Início: a ordem arrastada fica na conta, aceita cards novos e volta ao automático", async () => {
  const cards = (html) => [...html.matchAll(/data-card-inicio="([a-z0-9-]+)"/g)].map((m) => m[1]);
  const antes = cards((await navegador.get("/meu-dia/")).texto);
  assert.ok(antes.length >= 2, "o Início tem cards para arrumar");
  assert.ok(antes.includes("comunicacao"));
  assert.match((await navegador.get("/meu-dia/")).texto, /data-ordenar-inicio="\/inicio\/ordem\/"/);
  // Sem CSRF, nada muda; chave inválida é recusada.
  assert.equal((await navegador.post("/inicio/ordem/", { ordem: "comunicacao" }, { comCsrf: false })).status, 403);
  assert.equal((await navegador.post("/inicio/ordem/", { ordem: "<script>" }, { cabecalhos: { "X-Requested-With": "fetch" } })).status, 400);
  // O último card vai para o topo; quem não foi citado segue na ordem de sempre, depois.
  const ultimo = antes.at(-1);
  assert.equal((await navegador.post("/inicio/ordem/", { ordem: ultimo + ",card-que-nao-existe-mais" }, { cabecalhos: { "X-Requested-With": "fetch" } })).status, 204);
  const depois = cards((await navegador.get("/meu-dia/")).texto);
  assert.deepEqual(depois, [ultimo, ...antes.filter((c) => c !== ultimo)]);
  assert.equal((await preferenciasDaVisao(app.banco, bia)).ordemInicio.length, 0, "a ordem é só da própria conta");
  assert.match((await navegador.get("/meu-dia/")).texto, /Voltar à ordem automática dos cards/);
  // Vazio volta ao automático (o formulário comum redireciona para o Início).
  const r = await navegador.post("/inicio/ordem/", { ordem: "" });
  assert.equal(r.status, 303); assert.equal(r.local, "/meu-dia/");
  assert.deepEqual(cards((await navegador.get("/meu-dia/")).texto), antes);
  assert.doesNotMatch((await navegador.get("/meu-dia/")).texto, /Voltar à ordem automática dos cards/);
});
