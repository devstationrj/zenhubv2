// As demandas no sino, os avisos no celular (Web Push) e as demandas com prazo
// na agenda (26/10/2026).
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { liberarAba } from "../backend/dominio/configuracao.js";
import * as quadros from "../backend/dominio/quadros.js";
import { diferencaDias, hojeNoFuso, inicioDaSemana, somarDias } from "../backend/dominio/tempo.js";
import { gerarChaves } from "../backend/integracoes/push.js";
import { subir } from "./apoio-web.js";

let app, ana, bia, caio, contas, quadro, aFazer, hoje;
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };
const sino = (conta, tipo = "demanda") => app.banco.consultar("SELECT * FROM core_notificacao WHERE usuario_id = ? AND tipo = ? ORDER BY id", [conta, tipo]);
const entregas = [];

async function novoCartao(quem, campos) {
  await quem.get(`/demandas/cartoes/novo/?lista=${aFazer}&tipo=demanda`);
  const r = await quem.post("/demandas/cartoes/novo/?tipo=demanda", { lista: String(aFazer), prioridade: "media", ...campos });
  assert.equal(r.status, 302, JSON.stringify(campos));
  return (await app.banco.um("SELECT id FROM core_cartao WHERE titulo = ? ORDER BY id DESC", [campos.titulo])).id;
}

before(async () => {
  const chaves = gerarChaves();
  app = await subir({ env: { VAPID_PUBLIC_KEY: chaves.publicKey, VAPID_PRIVATE_KEY: chaves.privateKey, VAPID_SUBJECT: "mailto:teste@exemplo.com" } });
  hoje = hojeNoFuso(app.config.fuso);
  await liberarAba(app.banco, "chat", true);
  // O transporte de verdade falaria com o Google/Apple; aqui so anota o que mandaria.
  app.central.push.transportar = async (inscricao, corpo) => {
    if (inscricao.endpoint.endsWith("/cancelado")) { const e = new Error("Gone"); e.statusCode = 410; throw e; }
    entregas.push({ endpoint: inscricao.endpoint, ...JSON.parse(corpo) });
  };
  contas = {};
  for (const [login, pessoa] of [["ana", "Ana Lima"], ["bia", "Bia Costa"], ["caio", "Caio Reis"]]) contas[login] = await app.criarConta(login, "Marketing", { pessoa });
  // Cada navegador abre uma pagina antes de postar: o token de CSRF vem dela.
  [ana, bia, caio] = await Promise.all(["ana", "bia", "caio"].map(async (u) => { const n = app.navegador(); await n.entrar(u); await n.get("/"); return n; }));
  const gravar = quadros.criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  quadro = await gravar.criarQuadro({ id: contas.ana, username: "ana" }, "Campanhas");
  aFazer = (await app.banco.um("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao LIMIT 1", [quadro])).id;
  await gravar.definirMembro(quadro, contas.bia, true);
  await gravar.definirMembro(quadro, contas.caio, true);
});
after(() => app.encerrar());

describe("as demandas no sino", () => {
  let cartao;
  test("criar, comentar, concluir e mudar o prazo avisam o dono (nunca quem fez); as outras edicoes nao", async () => {
    cartao = await novoCartao(bia, { titulo: "Arte do carrossel", prazo: somarDias(hoje, 3) });
    assert.match((await sino(contas.ana)).at(-1).texto, /Bia Costa criou a demanda “Arte do carrossel”/);
    assert.equal((await sino(contas.bia)).length, 0, "quem criou nao e avisado");
    assert.equal((await sino(contas.caio)).length, 0, "quem so esta no quadro nao e avisado");

    assert.equal((await caio.post(`/demandas/cartoes/${cartao}/comentarios/`, { texto: "Ficou ótima!" }, fundo)).status, 204);
    assert.match((await sino(contas.ana)).at(-1).texto, /Caio Reis comentou em “Arte do carrossel”: Ficou ótima!/);
    assert.equal((await sino(contas.ana)).at(-1).link, `/demandas/cartoes/${cartao}/`);

    // Agora o Caio acompanha (comentou): a conclusao da Ana avisa Bia nao, Caio sim.
    assert.equal((await ana.post(`/demandas/cartoes/${cartao}/concluir/`, {}, fundo)).status, 204);
    assert.match((await sino(contas.caio)).at(-1).texto, /Ana Lima concluiu “Arte do carrossel”/);
    assert.equal((await sino(contas.bia)).length, 0);

    // Editar sem mexer no prazo nao avisa; mudar o prazo avisa.
    const antes = (await sino(contas.caio)).length;
    const c = await app.banco.um("SELECT * FROM core_cartao WHERE id = ?", [cartao]);
    await ana.get(`/demandas/cartoes/${cartao}/editar/`);
    assert.equal((await ana.post(`/demandas/cartoes/${cartao}/editar/`, { lista: String(aFazer), titulo: c.titulo, texto: "detalhe novo", prioridade: "alta", prazo: c.prazo, versao: c.atualizado_em })).status, 302);
    assert.equal((await sino(contas.caio)).length, antes, "mudar texto e prioridade nao avisa");
    const c2 = await app.banco.um("SELECT * FROM core_cartao WHERE id = ?", [cartao]);
    await ana.get(`/demandas/cartoes/${cartao}/editar/`);
    assert.equal((await ana.post(`/demandas/cartoes/${cartao}/editar/`, { lista: String(aFazer), titulo: c.titulo, texto: "detalhe novo", prioridade: "alta", prazo: somarDias(hoje, 10), versao: c2.atualizado_em })).status, 302);
    assert.match((await sino(contas.caio)).at(-1).texto, /Ana Lima mudou o prazo de “Arte do carrossel” para \d\d\/\d\d\/\d{4}/);
  });

  test("atribuir avisa so o novo responsavel; o sino lista, conta e abre a notificacao de demanda", async () => {
    assert.equal((await ana.post(`/demandas/cartoes/${cartao}/responsavel/`, { conta: String(contas.bia) }, fundo)).status, 204);
    const daBia = await sino(contas.bia);
    assert.equal(daBia.length, 1);
    assert.match(daBia[0].texto, /Ana Lima atribuiu “Arte do carrossel” a você/);
    const gaveta = (await bia.get("/notificacoes/?parcial=sino")).texto;
    assert.match(gaveta, /data-contador-valor="1"/);
    assert.match(gaveta, /tipo-demanda[\s\S]*class="notif-icone"[^>]*>[\s\S]*<svg[\s\S]*atribuiu “Arte do carrossel” a você/);
    assert.match(gaveta, /data-push [^>]*data-push-chave="\/push\/chave\/"[^>]*data-push-ativo="1"/, "o botao do celular, ligado no servidor");
    assert.equal((await bia.get(`/notificacoes/${daBia[0].id}/abrir/`)).local, `/demandas/cartoes/${cartao}/`);
    assert.match((await bia.get("/notificacoes/?parcial=sino")).texto, /data-contador-valor="0"/);
  });

});

describe("os avisos no celular (Web Push)", () => {
  test("a chave publica, inscrever este aparelho e o service worker na raiz", async () => {
    const chave = JSON.parse((await bia.get("/push/chave/", fundo)).texto);
    assert.equal(chave.ativo, true);
    assert.ok(chave.chave.length > 60);
    assert.equal((await bia.post("/push/inscrever/", { endpoint: "https://fcm.googleapis.com/fcm/send/bia-celular", p256dh: "p256", auth: "auth" }, fundo)).status, 200);
    assert.equal((await bia.post("/push/inscrever/", { endpoint: "http://inseguro", p256dh: "p", auth: "a" }, fundo)).status, 422);
    // So os servicos de push dos navegadores: nada de endereco interno ou de terceiros.
    for (const endpoint of ["https://169.254.169.254/latest/meta-data/x", "https://intranet.zen.local/hook/abc", "https://fcm.googleapis.com.evil.com/x/y", "https://fcm.googleapis.com:8443/fcm/send/x"]) {
      assert.equal((await bia.post("/push/inscrever/", { endpoint, p256dh: "p", auth: "a" }, fundo)).status, 422, endpoint);
    }
    assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_pushinscricao WHERE usuario_id = ?", [contas.bia])).n, 1);
    const manifesto = await bia.get("/manifest.webmanifest");
    assert.equal(manifesto.status, 200);
    assert.match(manifesto.cabecalhos.get("content-type"), /manifest\+json/);
    assert.equal(JSON.parse(manifesto.texto).display, "standalone");
    assert.match((await bia.get("/")).texto, /<link rel="manifest" href="\/manifest\.webmanifest">[\s\S]*apple-mobile-web-app-capable/);
    const sw = await bia.get("/sw.js");
    assert.equal(sw.status, 200);
    assert.match(sw.cabecalhos.get("content-type"), /javascript/);
    assert.match(sw.texto, /showNotification/);
  });

  test("uma notificacao de demanda e uma mensagem no chat chegam ao aparelho; o cancelado e apagado; sair tira", async () => {
    await caio.post("/push/inscrever/", { endpoint: "https://fcm.googleapis.com/fcm/send/cancelado", p256dh: "p256", auth: "auth" }, fundo);
    entregas.length = 0;
    const cartao = await novoCartao(ana, { titulo: "Roteiro do reel", prazo: somarDias(hoje, 1) });
    await ana.post(`/demandas/cartoes/${cartao}/responsavel/`, { conta: String(contas.bia) }, fundo);
    await new Promise((r) => setTimeout(r, 50));
    const daDemanda = entregas.find((e) => e.endpoint.endsWith("/bia-celular") && /Roteiro do reel/.test(e.texto));
    assert.ok(daDemanda, JSON.stringify(entregas));
    assert.equal(daDemanda.titulo, "Demandas");
    assert.equal(daDemanda.link, `/demandas/cartoes/${cartao}/`);

    await ana.get("/chat/1/");
    const direta = Number(/\/chat\/(\d+)\//.exec((await ana.post(`/chat/com/${contas.bia}/`)).local)[1]);
    await ana.post(`/chat/${direta}/enviar/`, { texto: "viu o reel?" }, fundo);
    await new Promise((r) => setTimeout(r, 50));
    const doChat = entregas.find((e) => e.texto === "viu o reel?");
    assert.ok(doChat);
    assert.equal(doChat.titulo, "Ana Lima");
    assert.equal(doChat.link, `/chat/${direta}/`);
    assert.ok(!entregas.some((e) => e.endpoint.endsWith("/cancelado") ), "o transporte recusou o cancelado");

    // O endereco cancelado (410) saiu do banco: a Ana atribuiu ao Caio, o transporte recusou, e a inscricao foi apagada.
    await ana.post(`/demandas/cartoes/${cartao}/responsavel/`, { conta: String(contas.caio) }, fundo);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_pushinscricao WHERE usuario_id = ?", [contas.caio])).n, 0, "410 apaga a inscricao");

    assert.equal((await bia.post("/push/sair/", { endpoint: "https://fcm.googleapis.com/fcm/send/bia-celular" }, fundo)).status, 204);
    assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_pushinscricao WHERE usuario_id = ?", [contas.bia])).n, 0);
  });

  test("sem chaves VAPID o push fica desligado e nada quebra", async () => {
    const outro = await subir();
    try {
      assert.equal(outro.central.push.ativo, false);
      const conta = await outro.criarConta("dani", "Marketing", { pessoa: "Dani" });
      const n = outro.navegador(); await n.entrar("dani"); await n.get("/");
      assert.deepEqual(JSON.parse((await n.get("/push/chave/", fundo)).texto), { ativo: false, chave: "" });
      assert.equal((await n.post("/push/inscrever/", { endpoint: "https://fcm.googleapis.com/fcm/send/x", p256dh: "p", auth: "a" }, fundo)).status, 503);
      assert.match((await n.get("/notificacoes/?parcial=sino")).texto, /data-push-ativo="0"/);
      assert.equal(await outro.central.push.enviar([conta], { titulo: "x", texto: "y" }), 0);
    } finally { await outro.encerrar(); }
  });
});

describe("as demandas com prazo na agenda", () => {
  test("aparecem no mes, na semana e na lista de quem esta no quadro, abrindo o cartao; nao para estranhos; nao no modo equipe", async () => {
    const prazo = somarDias(hoje, 2);
    const cartao = await novoCartao(ana, { titulo: "Post do Dia das Mães", prazo });
    // Na sexta e no sabado o prazo cai na semana seguinte (a semana comeca no domingo): abre a semana certa.
    const semanaDoPrazo = Math.floor(diferencaDias(inicioDaSemana(hoje), prazo) / 7);
    for (const ver of ["mes", "semana", "lista"]) {
      const pagina = (await bia.get(`/agenda/?ver=${ver}${ver === "semana" ? `&semana=${semanaDoPrazo}` : ""}`)).texto;
      assert.match(pagina, new RegExp(`href="/demandas/cartoes/${cartao}/"[^>]*>[\\s\\S]{0,400}?Post do Dia das Mães|Post do Dia das Mães`), `a demanda na visao ${ver}`);
      assert.ok(pagina.includes(`/demandas/cartoes/${cartao}/`), `o link abre o cartao (${ver})`);
      assert.ok(!new RegExp(`data-cartao="demanda-${cartao}"[^>]*data-arrastar`).test(pagina), "a demanda nao se arrasta na agenda");
    }
    const dani = await app.criarConta("dani2", "Marketing", { pessoa: "Dani Dois" });
    const n = app.navegador(); await n.entrar("dani2"); await n.get("/");
    assert.ok(!(await n.get("/agenda/?ver=lista")).texto.includes("Post do Dia das Mães"), "quem nao esta no quadro nao ve");
    assert.ok(dani);
    // Concluida: some da agenda.
    await ana.post(`/demandas/cartoes/${cartao}/concluir/`, {}, fundo);
    assert.ok(!(await bia.get("/agenda/?ver=lista")).texto.includes("Post do Dia das Mães"), "concluida sai da agenda");
  });
});

test("09.14: modo silencioso não envia novos Web Push para a conta, sem afetar outra",async()=>{
 await bia.get("/notificacoes/");
 await app.central.push.inscrever(contas.bia,{endpoint:"https://fcm.googleapis.com/fcm/send/bia-silencio",p256dh:"p",auth:"a"});
 await app.central.push.inscrever(contas.caio,{endpoint:"https://fcm.googleapis.com/fcm/send/caio-silencio",p256dh:"p",auth:"a"});
 assert.equal((await bia.post("/notificacoes/preferencias/",{minutos:"30"},fundo)).status,204);
 const antes=entregas.length;
 await app.central.push.enviar([contas.bia,contas.caio],{titulo:"Teste silencioso",texto:"09.14",link:"/"});
 const novas=entregas.slice(antes);assert.ok(novas.some(x=>x.endpoint.endsWith("/caio-silencio")));assert.ok(!novas.some(x=>x.endpoint.endsWith("/bia-silencio")));
 await bia.post("/notificacoes/preferencias/",{minutos:"0"},fundo);
 assert.ok(await app.central.push.enviar([contas.bia],{titulo:"Teste reativado",texto:"09.14",link:"/"}));
});
