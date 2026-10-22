import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { subir } from "./apoio-web.js";
import { confirmarImportacao, prepararImportacao } from "../backend/dominio/importacao-trello.js";
import { importarUmaMidia, prepararMidiasAntigas } from "../backend/dominio/midias-trello.js";
import { criarGravacoesDosQuadros, detalheDoCartao } from "../backend/dominio/quadros.js";
import { baixarArquivo } from "../backend/integracoes/http.js";
import { destinoDoTrello } from "../backend/integracoes/trello-arquivos.js";

const fetchReal = globalThis.fetch;
const key = "a".repeat(32), token = "b".repeat(64), card = "a".repeat(24), foto = "b".repeat(24), video = "c".repeat(24);
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jU1sAAAAASUVORK5CYII=", "base64");
let app, dono, leitor, fora, admin, n, pasta, q, anexos, chamadas;
function origem() {
  return { id: "trello-fotos", name: "OUTUBRO POSTS", lists: [{ id: "l1", name: "Outubro" }], cards: [{
    id: card, idList: "l1", name: "17.10", url: "https://trello.com/c/abc", cover: { idAttachment: foto }, attachments: [
      { id: foto, name: "Arte aprovada.png", fileName: "original.png", isUpload: true, url: `https://trello.com/1/cards/${card}/attachments/${foto}/download/original.png` },
      { id: video, name: "Vídeo.mp4", fileName: "video.mp4", isUpload: true, url: `https://trello.com/1/cards/${card}/attachments/${video}/download/video.mp4` },
      { id: "d".repeat(24), name: "Referência no Drive", isUpload: false, url: "https://drive.google.com/file/d/exemplo" },
    ],
  }] };
}
function rede(respostas) {
  chamadas = [];
  globalThis.fetch = async (url, opcoes) => {
    chamadas.push({ url: String(url), opcoes });
    const resposta = respostas.shift();
    assert.ok(resposta, "download inesperado");
    return typeof resposta === "function" ? resposta() : resposta;
  };
}
const imagem = () => new Response(png, { headers: { "content-type": "image/png" } });
const opcoes = () => ({ pastaMidia: pasta, key, token });
const baixar = (id = anexos[0].id) => importarUmaMidia(app.banco, app.hub, dono, q, id, opcoes());
async function arquivos() { return (await readdir(pasta, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => f.name); }

beforeEach(async () => {
  pasta = await mkdtemp(path.join(os.tmpdir(), "central-trello-test-"));
  app = await subir({ env: { TRELLO_KEY: key, TRELLO_TOKEN: token }, config: { pastaMidia: pasta } });
  dono = await app.criarConta("dono", "Marketing"); leitor = await app.criarConta("leitor", "Marketing"); fora = await app.criarConta("fora", "Marketing"); admin = await app.criarConta("admin", null, { superusuario: true });
  n = app.navegador(); await n.entrar("dono"); await n.get("/demandas/");
  const p = await prepararImportacao(app.banco, dono, JSON.stringify(origem()));
  q = (await confirmarImportacao(app.banco, app.hub, dono, p.token)).quadroId;
  anexos = await app.banco.consultar("SELECT * FROM core_cartaolink ORDER BY id");
});
afterEach(async () => { globalThis.fetch = fetchReal; await app?.encerrar(); await rm(pasta, { recursive: true, force: true }); });

test("JSON registra uploads, nome original e capa; links externos não entram na fila", async () => {
  assert.deepEqual(anexos.map((a) => a.estado), ["pendente", "pendente", "link"]);
  assert.equal(anexos[0].nome_download, "original.png"); assert.equal(Number(anexos[0].capa), 1);
  assert.equal(Number(anexos[1].capa), 0);
  const pagina = await n.get(`/demandas/${q}/trello-midias/`);
  assert.equal(pagina.status, 200); assert.match(pagina.texto, /Fotos, capas e mídias/);
  assert.doesNotMatch(pagina.texto, /Usar a conexão Trello/);
});

test("foto é copiada byte a byte e vira galeria/capa no kanban; repetir não duplica", async () => {
  rede([imagem()]);
  assert.equal((await baixar()).ok, true);
  const l = await app.banco.um("SELECT * FROM core_cartaolink WHERE id = ?", [anexos[0].id]);
  assert.equal(l.estado, "pronto"); assert.equal(l.tipo, "imagem"); assert.equal(l.tamanho, png.length);
  assert.deepEqual(await readFile(path.join(pasta, l.arquivo)), png);
  assert.equal((await app.banco.um("SELECT imagem FROM core_cartao WHERE id = ?", [l.cartao_id])).imagem, l.arquivo);
  assert.equal((await baixar()).ok, true); assert.equal(chamadas.length, 1);
  assert.equal((await app.banco.consultar("SELECT * FROM core_anexocartao")).length, 1);
  const pagina = (await n.get(`/demandas/${q}/`)).texto;
  assert.ok(pagina.includes(`/media/${l.arquivo}`));
  assert.ok(chamadas[0].url.endsWith("/download/original.png"));
  assert.equal(new URL(chamadas[0].url).search, "");
  assert.equal(chamadas[0].opcoes.headers.Authorization, `OAuth oauth_consumer_key="${key}", oauth_token="${token}"`);
});

test("baixar imagem sem capa não substitui a escolha do Trello nem a capa editada na Central", async () => {
  const b = origem(); b.id = "sem-capa"; b.cards[0].cover = { idAttachment: null };
  const p = await prepararImportacao(app.banco, dono, JSON.stringify(b)); const outro = await confirmarImportacao(app.banco, app.hub, dono, p.token);
  const a = await app.banco.um("SELECT a.* FROM core_cartaolink a JOIN core_cartao c ON c.id = a.cartao_id JOIN core_lista l ON l.id = c.lista_id WHERE l.quadro_id = ? ORDER BY a.id LIMIT 1", [outro.quadroId]);
  rede([imagem(), imagem()]);
  assert.equal((await importarUmaMidia(app.banco, app.hub, dono, outro.quadroId, a.id, opcoes())).ok, true);
  assert.equal((await app.banco.um("SELECT imagem FROM core_cartao WHERE id = ?", [a.cartao_id])).imagem, "");
  await app.banco.executar("UPDATE core_cartao SET imagem = 'quadros/capa-atual.png' WHERE id = ?", [anexos[0].cartao_id]);
  await baixar();
  assert.equal((await app.banco.um("SELECT imagem FROM core_cartao WHERE id = ?", [anexos[0].cartao_id])).imagem, "quadros/capa-atual.png");
});

test("vídeo é local, aparece com player e conta nos anexos sem virar imagem", async () => {
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom00000000")]);
  rede([new Response(mp4, { headers: { "content-type": "video/mp4" } })]);
  assert.equal((await baixar(anexos[1].id)).ok, true);
  const l = await app.banco.um("SELECT * FROM core_cartaolink WHERE id = ?", [anexos[1].id]);
  const pagina = (await n.get(`/demandas/cartoes/${l.cartao_id}/`)).texto;
  assert.ok(pagina.includes(`<video src="/media/${l.arquivo}" controls preload="metadata" playsinline>`));
  assert.equal((await app.banco.consultar("SELECT * FROM core_anexocartao")).length, 0);
  assert.equal(Number((await detalheDoCartao(app.banco, l.cartao_id, "2026-10-22")).anexos), 1);
  const r = await n.get(`/media/${l.arquivo}`); assert.equal(r.status, 200);
});

test("downloads privados conferem acesso ao cartão e suportam Range; superusuário alheio não entra", async () => {
  rede([imagem()]); await baixar();
  const l = await app.banco.um("SELECT arquivo FROM core_cartaolink WHERE id = ?", [anexos[0].id]);
  const g = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub }); await g.definirMembro(q, leitor, false);
  for (const [nome, permitido] of [["leitor", true], ["fora", false], ["admin", false]]) {
    const nav = app.navegador(); await nav.entrar(nome);
    assert.equal((await nav.get(`/media/${l.arquivo}`)).status, permitido ? 200 : 404);
  }
  const parcial = await n.pedir(`/media/${l.arquivo}`, { cabecalhos: { Range: "bytes=0-7" } });
  assert.equal(parcial.status, 206);
});

test("erros de autorização não vazam token, preservam referência e permitem nova tentativa", async () => {
  rede([new Response(`segredo ${token}`, { status: 401 }), imagem()]);
  const r = await baixar(); assert.equal(r.ok, false); assert.equal(r.autorizacao, true); assert.ok(!r.erro.includes(token));
  let l = await app.banco.um("SELECT * FROM core_cartaolink WHERE id = ?", [anexos[0].id]);
  assert.equal(l.estado, "erro"); assert.equal(l.url, anexos[0].url); assert.deepEqual(await arquivos(), []);
  assert.equal((await baixar()).ok, true);
  l = await app.banco.um("SELECT * FROM core_cartaolink WHERE id = ?", [anexos[0].id]); assert.equal(l.erro, "");
});

test("links de terceiros não são baixados e HTML de login não é aceito como mídia", async () => {
  rede([new Response("<html>login</html>", { headers: { "content-type": "text/html" } })]);
  assert.equal((await baixar(anexos[2].id)).estado, "link"); assert.equal(chamadas.length, 0);
  assert.equal((await baixar()).ok, false); assert.deepEqual(await arquivos(), []);
  assert.equal((await app.banco.consultar("SELECT * FROM core_anexocartao")).length, 0);
});

test("redirect para CDN não recebe credenciais; destinos externos e locais são recusados", async () => {
  rede([new Response(null, { status: 302, headers: { location: "https://trello-attachments.s3.amazonaws.com/arquivo.png?assinatura=secreta" } }), imagem()]);
  assert.equal((await baixar()).ok, true); assert.deepEqual(chamadas[1].opcoes.headers, {});
  for (const destino of ["http://api.trello.com/", "https://127.0.0.1/", "https://169.254.169.254/", "https://api.trello.com.evil.example/", "https://api.trello.com:8443/", "https://user:pass@trello.com/"]) assert.equal(destinoDoTrello(new URL(destino)), false, destino);
  await app.banco.executar("UPDATE core_cartaolink SET estado = 'pendente' WHERE id = ?", [anexos[1].id]);
  rede([new Response(null, { status: 302, headers: { location: "https://evil.example/roubar" } })]);
  assert.equal((await baixar(anexos[1].id)).ok, false); assert.equal(chamadas.length, 1);
});

test("dois pedidos simultâneos não criam dois arquivos para o mesmo anexo", async () => {
  let liberar, iniciou;
  const inicio = new Promise((r) => { iniciou = r; });
  rede([() => new Promise((r) => { liberar = () => r(imagem()); iniciou(); })]);
  const primeiro = baixar(); await inicio;
  assert.equal((await baixar()).ocupado, true);
  liberar(); assert.equal((await primeiro).ok, true);
  assert.equal((await arquivos()).length, 1);
});

test("cartão excluído durante download não deixa arquivo órfão", async () => {
  let liberar, iniciou; const inicio = new Promise((r) => { iniciou = r; });
  rede([() => new Promise((r) => { liberar = () => r(imagem()); iniciou(); })]);
  const pedido = baixar(); await inicio;
  await criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub }).excluirCartao(anexos[0].cartao_id);
  liberar(); assert.equal((await pedido).inexistente, true); assert.deepEqual(await arquivos(), []);
});

test("remoção de imagem na Central não a baixa de novo; excluir quadro inclui mídias na limpeza", async () => {
  rede([imagem(), new Response(Buffer.from("%PDF-1.4 arquivo"), { headers: { "content-type": "application/pdf" } })]);
  await baixar();
  const imagemId = (await app.banco.um("SELECT id FROM core_anexocartao")).id;
  // Usa a rota normal de remoção de imagens, incluindo exclusão no disco.
  assert.equal((await n.post(`/demandas/cartoes/${anexos[0].cartao_id}/imagens/${imagemId}/excluir/`, {})).status, 302);
  assert.equal((await baixar()).estado, "removido"); assert.equal(chamadas.length, 1);
  await app.banco.executar("UPDATE core_cartaolink SET nome_download = 'documento.pdf' WHERE id = ?", [anexos[1].id]);
  await baixar(anexos[1].id);
  const l = await app.banco.um("SELECT arquivo FROM core_cartaolink WHERE id = ?", [anexos[1].id]);
  const r = await n.get(`/media/${l.arquivo}`); assert.equal(r.status, 200); assert.match(r.cabecalhos.get("content-disposition"), /^attachment;/);
  const limpar = await criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub }).excluirQuadro(q);
  assert.ok(limpar.includes(l.arquivo));
});

test("quadros importados antes recuperam anexos e capa pelo JSON original sem sobrescrever cartões", async () => {
  await app.banco.executar("UPDATE core_cartaolink SET origem_cartao = '', origem_anexo = '', nome_download = '', capa = 0, estado = 'link'");
  await app.banco.executar("UPDATE core_cartao SET titulo = 'Editado na Central'");
  await prepararMidiasAntigas(app.banco, q, dono);
  const l = await app.banco.um("SELECT * FROM core_cartaolink WHERE id = ?", [anexos[0].id]);
  assert.equal(l.estado, "pendente"); assert.equal(l.origem_anexo, foto); assert.equal(Number(l.capa), 1);
  assert.equal((await app.banco.um("SELECT titulo FROM core_cartao")).titulo, "Editado na Central");
  const p = await prepararImportacao(app.banco, dono, JSON.stringify(origem())); await confirmarImportacao(app.banco, app.hub, dono, p.token);
  assert.equal((await app.banco.consultar("SELECT * FROM core_cartao")).length, 1);
});

test("tela e POST são exclusivos do dono, exigem CSRF e não emprestam credenciais do servidor", async () => {
  rede([]);
  const g = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub }); await g.definirMembro(q, leitor, true);
  const nav = app.navegador(); await nav.entrar("leitor"); await nav.get("/demandas/");
  assert.equal((await nav.get(`/demandas/${q}/trello-midias/`)).status, 404);
  assert.equal((await nav.post(`/demandas/${q}/trello-midias/${anexos[0].id}/`, { key, token })).status, 404);
  assert.equal((await n.post(`/demandas/${q}/trello-midias/${anexos[0].id}/`, { key, token }, { comCsrf: false })).status, 403);
  const r = await n.post(`/demandas/${q}/trello-midias/${anexos[0].id}/`, { servidor: "1" });
  assert.equal(r.status, 200); assert.equal(JSON.parse(r.texto).autorizacao, true); assert.equal(chamadas.length, 0);
  const estado = await n.get(`/demandas/${q}/trello-midias/?formato=json`);
  assert.doesNotMatch(estado.texto, new RegExp(token)); assert.equal(estado.cabecalhos.get("cache-control"), "no-store");
});

test("transporte corta arquivo grande com ou sem Content-Length, apaga parcial e respeita timeout", async () => {
  for (const headers of [{ "content-length": "50" }, {}]) {
    rede([new Response(Buffer.alloc(50), { headers })]);
    await assert.rejects(baixarArquivo("https://api.trello.com/arquivo", { destino: path.join(pasta, "arquivo.parte"), limite: 10, aceitarDestino: destinoDoTrello }), /tamanho permitido/);
    assert.deepEqual(await arquivos(), []);
  }
  rede([new Response(new ReadableStream({ start() {} }))]);
  await assert.rejects(baixarArquivo("https://api.trello.com/arquivo", { destino: path.join(pasta, "arquivo.parte"), limite: 10, aceitarDestino: destinoDoTrello, tempoMs: 30 }), /demorou/);
  assert.deepEqual(await arquivos(), []);
});

test("vídeo/documento pode ser removido por editor, com CSRF e escopo do cartão", async () => {
  rede([new Response(Buffer.from("%PDF-1.4 arquivo"), { headers: { "content-type": "application/pdf" } })]);
  await baixar(anexos[1].id);
  const g = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  await g.definirMembro(q, leitor, false);
  const nav = app.navegador(); await nav.entrar("leitor"); await nav.get("/demandas/");
  const url = `/demandas/cartoes/${anexos[1].cartao_id}/arquivos-trello/${anexos[1].id}/excluir/`;
  assert.equal((await nav.post(url)).status, 403);
  assert.equal((await n.post(url, {}, { comCsrf: false })).status, 403);
  assert.equal((await n.post(`/demandas/cartoes/${anexos[1].cartao_id}/arquivos-trello/${anexos[0].id}/excluir/`)).status, 404);
  assert.equal((await n.post(url)).status, 302);
  assert.deepEqual(await arquivos(), []);
  assert.equal((await baixar(anexos[1].id)).estado, "removido");
});

test("confirmação na tela encaminha para as mídias e reimportação não duplica anexos", async () => {
  const b = origem(); b.id = "via-tela-midias"; b.cards[0].name = "# Vídeo"; b.cards[0].desc = "";
  b.cards[0].attachments.push(b.cards[0].attachments[0]);
  const p = await prepararImportacao(app.banco, dono, JSON.stringify(b));
  const r = await n.post("/demandas/importar/trello/", { confirmar: "1", token: p.token });
  assert.equal(r.status, 302); assert.match(r.local, /\/demandas\/\d+\/trello-midias\/$/);
  const c = await app.banco.um("SELECT id, tipo FROM core_cartao WHERE titulo = '# Vídeo'");
  assert.equal(c.tipo, "demanda");
  assert.equal((await app.banco.consultar("SELECT * FROM core_cartaolink WHERE cartao_id = ?", [c.id])).length, 3);
});
