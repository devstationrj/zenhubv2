// O chat rico (22/10/2026): figurinhas, anexos (foto, video, arquivo — em fluxo
// para o disco), demandas e trabalhos compartilhados, reacoes e apagar.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { liberarAba } from "../backend/dominio/configuracao.js";
import * as repo from "../backend/dominio/repositorio.js";
import { subir } from "./apoio-web.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==", "base64");
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom", "latin1"), Buffer.alloc(64)]);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\n%%EOF\n");

let app;
let pasta;
let ana;
let caio;
let admin;
let contas;
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };

const ultimas = (conversa = 1) => app.banco.consultar("SELECT * FROM core_mensagem WHERE conversa_id = ? ORDER BY id", [conversa]);
const arquivosEm = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? arquivosEm(path.join(dir, e.name)) : [path.join(dir, e.name)])).sort()
    : [];
const arquivosDoChat = () => arquivosEm(path.join(pasta, "chat"));
/** Espera (ate 3 s) uma condicao que depende de limpeza feita depois de a resposta sair. */
async function ate(condicao) {
  for (let i = 0; i < 150 && !condicao(); i++) await new Promise((r) => setTimeout(r, 20));
}

async function anexar(quem, conversa, arquivos, texto = "") {
  await quem.get(`/chat/${conversa}/`);
  const form = new FormData();
  form.set("_csrf", quem.csrf);
  form.set("texto", texto);
  for (const [nome, corpo, tipo] of arquivos) form.append("arquivo", new Blob([corpo], { type: tipo }), nome);
  return quem.pedir(`/chat/${conversa}/anexar/`, { metodo: "POST", corpo: form, cabecalhos: { "X-Requested-With": "fetch" } });
}

before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-chat-"));
  app = await subir({ config: { pastaMidia: pasta } });
  await liberarAba(app.banco, "chat", true);
  await liberarAba(app.banco, "esteira", true);
  contas = {
    ana: await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" }),
    caio: await app.criarConta("caio", "Marketing", { pessoa: "Caio Reis" }),
    admin: await app.criarConta("admin", "Administracao", { pessoa: "Admin Geral" }),
  };
  [ana, caio, admin] = await Promise.all(["ana", "caio", "admin"].map(async (u) => {
    const n = app.navegador();
    await n.entrar(u);
    return n;
  }));
});
after(async () => {
  await app.encerrar();
  rmSync(pasta, { recursive: true, force: true });
});

describe("figurinhas e reacoes", () => {
  test("uma figurinha e um emoji so; texto comum como figurinha nao vai", async () => {
    await ana.get("/chat/1/");
    assert.equal((await ana.post("/chat/1/enviar/", { texto: "🎉", tipo: "figurinha" }, fundo)).status, 204);
    assert.equal((await ana.post("/chat/1/enviar/", { texto: "oi", tipo: "figurinha" }, fundo)).status, 422);
    const [m] = await ultimas();
    assert.equal(m.tipo, "figurinha");
    assert.match((await caio.get("/chat/1/")).texto, /class="msg-figurinha"[^>]*>🎉</);
  });

  test("reagir e tirar a reacao; emoji invalido nao entra; a tela mostra a contagem e quem reagiu", async () => {
    const [m] = await ultimas();
    await caio.get("/chat/1/");
    assert.equal((await caio.post(`/chat/mensagens/${m.id}/reagir/`, { emoji: "👍" }, fundo)).status, 204);
    assert.equal((await ana.post(`/chat/mensagens/${m.id}/reagir/`, { emoji: "👍" }, fundo)).status, 204);
    assert.equal((await ana.post(`/chat/mensagens/${m.id}/reagir/`, { emoji: "abc" }, fundo)).status, 422);
    assert.equal((await ana.post("/chat/mensagens/999999/reagir/", { emoji: "👍" }, fundo)).status, 404);
    let t = (await ana.get("/chat/1/")).texto.replace(/\s+/g, " ");
    assert.match(t, /class="reacao minha"[^>]*value="👍"[^>]*>👍 <b>2<\/b>/);
    assert.equal((await ana.post(`/chat/mensagens/${m.id}/reagir/`, { emoji: "👍" }, fundo)).status, 204, "de novo tira");
    t = (await ana.get("/chat/1/")).texto.replace(/\s+/g, " ");
    assert.match(t, /class="reacao "[^>]*value="👍"[^>]*>👍 <b>1<\/b>/);
  });
});

describe("anexos", () => {
  test("foto, video e PDF vao para media/chat/, cada um vira uma mensagem do seu tipo, a legenda vai com o primeiro", async () => {
    const r = await anexar(ana, 1, [["arte.png", PNG, "image/png"], ["bastidores.mp4", MP4, "video/mp4"], ["roteiro.pdf", PDF, "application/pdf"]], "olha isso");
    assert.equal(r.status, 204, r.texto);
    const msgs = (await ultimas()).slice(-3);
    assert.deepEqual(msgs.map((m) => m.tipo), ["imagem", "video", "arquivo"]);
    assert.deepEqual(msgs.map((m) => m.texto), ["olha isso", "", ""]);
    assert.match(msgs[0].arquivo, /^chat\/\d{4}\/\d{2}\/[0-9a-f-]+\.png$/);
    assert.match(msgs[1].arquivo, /\.mp4$/);
    assert.match(msgs[2].arquivo, /\.pdf$/);
    for (const m of msgs) assert.ok(existsSync(path.join(pasta, m.arquivo)), m.arquivo);
    assert.equal(msgs[2].nome_arquivo, "roteiro.pdf");
    assert.equal(msgs[2].tamanho, PDF.length);

    const t = (await caio.get("/chat/1/")).texto;
    assert.match(t, new RegExp(`<img src="/media/${msgs[0].arquivo}"`));
    assert.match(t, new RegExp(`<video class="msg-video" src="/media/${msgs[1].arquivo}"`));
    assert.match(t, /roteiro\.pdf/);
    assert.equal((await caio.get(`/media/${msgs[0].arquivo}`)).status, 200, "quem esta logado abre o anexo");
  });

  test("tipo que nao entra (script) e arquivo grande demais recusam o envio inteiro, sem deixar nada no disco", async () => {
    const antes = (await ultimas()).length;
    const ruim = await anexar(ana, 1, [["arte.png", PNG, "image/png"], ["x.js", Buffer.from("alert(1)"), "text/javascript"]]);
    assert.equal(ruim.status, 422);
    assert.match(ruim.texto, /Esse tipo de arquivo não entra/);
    const grande = await anexar(ana, 1, [["g.png", Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024 + 1)]), "image/png"]]);
    assert.equal(grande.status, 422);
    assert.match(grande.texto, /passa de 8 MB/);
    assert.equal((await ultimas()).length, antes);
    assert.equal((await anexar(ana, 1, [])).status, 422);
  });

  test("quem nao entra na conversa nao anexa; sem o token nada e gravado", async () => {
    const [conversa] = await app.banco.consultar("SELECT id FROM core_conversa WHERE tipo = 'geral'");
    await ana.get("/chat/1/");
    const r = await ana.post(`/chat/com/${contas.caio}/`);
    const direta = Number(/\/chat\/(\d+)\//.exec(r.local)[1]);
    assert.equal((await anexar(admin, direta, [["a.png", PNG, "image/png"]])).status, 404);
    const form = new FormData();
    form.append("arquivo", new Blob([PNG], { type: "image/png" }), "a.png");
    const semToken = await ana.pedir(`/chat/${conversa.id}/anexar/`, { metodo: "POST", corpo: form, cabecalhos: { "X-Requested-With": "fetch" } });
    assert.equal(semToken.status, 403);
  });

  // O arquivo vai para o disco antes de a rota saber se a conversa existe e e da conta.
  test("envio recusado pela rota nao deixa arquivo no disco: conversa alheia, inexistente ou legenda longa demais", async () => {
    await ana.get("/chat/1/");
    const r = await ana.post(`/chat/com/${contas.caio}/`);
    const direta = Number(/\/chat\/(\d+)\//.exec(r.local)[1]);
    const antes = arquivosDoChat();
    assert.equal((await anexar(admin, direta, [["a.png", PNG, "image/png"]])).status, 404);
    assert.equal((await anexar(ana, 999999, [["a.png", PNG, "image/png"], ["b.pdf", PDF, "application/pdf"]])).status, 404);
    const mensagens = (await ultimas()).length;
    assert.equal((await anexar(ana, 1, [["a.png", PNG, "image/png"]], "x".repeat(20000))).status, 422, "nada foi enviado");
    assert.equal((await ultimas()).length, mensagens);
    await ate(() => arquivosDoChat().length === antes.length);
    assert.deepEqual(arquivosDoChat(), antes);
  });

  test("envio interrompido no meio do arquivo nao deixa pedaco no disco nem mensagem", async () => {
    await ana.get("/chat/1/");
    const antes = arquivosDoChat();
    const mensagens = (await ultimas()).length;
    const limite = "----zenplusteste";
    const inicio = Buffer.concat([
      Buffer.from(`--${limite}\r\nContent-Disposition: form-data; name="_csrf"\r\n\r\n${ana.csrf}\r\n`),
      Buffer.from(`--${limite}\r\nContent-Disposition: form-data; name="arquivo"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`),
      PNG, Buffer.alloc(64 * 1024),
    ]);
    await new Promise((resolver, rejeitar) => {
      const req = http.request(`${app.base}/chat/1/anexar/`, { method: "POST", headers: {
        cookie: [...ana.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        "content-type": `multipart/form-data; boundary=${limite}`,
        "content-length": inicio.length + 1024 * 1024, // promete mais do que manda
      } });
      req.on("error", () => resolver());
      req.on("response", () => rejeitar(new Error("o servidor respondeu a um envio incompleto")));
      req.write(inicio, async () => {
        // O pedaco precisa chegar ao disco antes de a conexao cair.
        await ate(() => arquivosDoChat().some((a) => a.endsWith(".parte")));
        req.destroy();
      });
    });
    await ate(() => arquivosDoChat().length === antes.length);
    assert.deepEqual(arquivosDoChat(), antes);
    assert.equal((await ultimas()).length, mensagens);
  });
});

describe("compartilhar e apagar", () => {
  test("uma demanda dos meus quadros e um trabalho da esteira viram cartoes na conversa; demanda alheia nao vai", async () => {
    const quadro = await repo.inserir(app.banco, "quadro", { nome: "Quadro da Ana", dono: contas.ana });
    const lista = await repo.inserir(app.banco, "lista", { nome: "A fazer", quadro, posicao: 0 });
    const cartao = await repo.inserir(app.banco, "cartao", { titulo: "Carrossel do mês", tipo: "demanda", lista, prioridade: "alta", posicao: 0, criado_por: contas.ana, prazo: "2026-12-01" });
    // O trabalho e de um projeto, e o projeto e de uma equipe com todo mundo (05/11/2026).
    const equipe = await app.equipeDeTeste("Marketing", ["ana", "caio", "admin"]);
    const projeto = await repo.inserir(app.banco, "projeto", { nome: "Institucional", status: "andamento", equipe });
    const etapa = (await app.banco.um("SELECT id FROM core_etapa WHERE projeto_id = ? ORDER BY posicao", [projeto])).id;
    const trabalho = await repo.inserir(app.banco, "trabalho", { titulo: "Vídeo institucional", tipo: "video", etapa, projeto });

    await ana.get("/chat/1/");
    const lista1 = JSON.parse((await ana.get("/chat/compartilhaveis/?q=carrossel")).texto);
    assert.deepEqual(lista1.cartoes.map((c) => c.titulo), ["Carrossel do mês"]);
    const lista2 = JSON.parse((await caio.get("/chat/compartilhaveis/")).texto);
    assert.equal(lista2.cartoes.length, 0, "Caio nao esta no quadro da Ana");
    assert.deepEqual(lista2.trabalhos.map((t) => t.titulo), ["Vídeo institucional"]);

    assert.equal((await ana.post("/chat/1/compartilhar/", { tipo: "cartao", ref: cartao, texto: "vê essa" }, fundo)).status, 204);
    assert.equal((await caio.post("/chat/1/compartilhar/", { tipo: "cartao", ref: cartao }, fundo)).status, 404, "nao e do quadro dele");
    assert.equal((await caio.post("/chat/1/compartilhar/", { tipo: "trabalho", ref: trabalho }, fundo)).status, 204);
    assert.equal((await caio.post("/chat/1/compartilhar/", { tipo: "trabalho", ref: 999999 }, fundo)).status, 404);

    const t = (await caio.get("/chat/1/")).texto.replace(/\s+/g, " ");
    assert.doesNotMatch(t, /Carrossel do mês|Quadro da Ana/, "um link na geral nao revela o cartao privado");
    assert.match(t, new RegExp(`href="/esteira/${trabalho}/"[^>]*> <span class="msg-cartao-rotulo">Trabalho · <span class="pill pill-eq">Pedido</span></span> <b>#${trabalho} Vídeo institucional</b>`));
    assert.match(t, /<p>vê essa<\/p>/);
  });

  test("apagar: so o autor apaga (o anexo sai do disco), inclusive contra administradores", async () => {
    const msgs = await ultimas();
    const foto = msgs.find((m) => m.tipo === "imagem");
    const deAna = msgs.find((m) => m.tipo === "figurinha");
    await caio.get("/chat/1/");
    assert.equal((await caio.post(`/chat/mensagens/${deAna.id}/apagar/`, {}, fundo)).status, 403);
    assert.equal((await ana.post(`/chat/mensagens/${foto.id}/apagar/`, {}, fundo)).status, 204);
    assert.ok(!existsSync(path.join(pasta, foto.arquivo)), "o arquivo saiu do disco");
    await admin.get("/chat/1/");
    assert.equal((await admin.post(`/chat/mensagens/${deAna.id}/apagar/`, {}, fundo)).status, 403);
    assert.ok(await app.banco.um("SELECT id FROM core_mensagem WHERE id = ?", [deAna.id]));
    assert.equal((await ana.post(`/chat/mensagens/${deAna.id}/apagar/`, {}, fundo)).status, 204);
    assert.equal((await admin.post("/chat/mensagens/999999/apagar/", {}, fundo)).status, 404);
  });
});
