import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";

import * as repo from "../backend/dominio/repositorio.js";
import { TAMANHO_MAXIMO_DO_VIDEO } from "../backend/web/uploads.js";
import { subir } from "./apoio-web.js";

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(64)]);
const MOV = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypqt  "), Buffer.alloc(64)]);
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from("webm"), Buffer.alloc(64)]);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==", "base64");
let app, dono, leitor, externo, lista, id;
const detalhe = () => `/demandas/cartoes/${id}/`;
const anexos = () => app.banco.consultar("SELECT * FROM core_anexocartao WHERE cartao_id = ? ORDER BY id", [id]);
const noDisco = (pasta) => existsSync(pasta) ? readdirSync(pasta, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? noDisco(path.join(pasta, e.name)) : [path.join(pasta, e.name)]) : [];

async function enviar(quem, caminho, arquivos, csrf = true) {
  await quem.get("/agenda/");
  const corpo = new FormData();
  if (csrf) corpo.append("_csrf", quem.csrf);
  for (const [nome, buffer] of arquivos) corpo.append("imagem", new Blob([buffer], { type: "application/octet-stream" }), nome);
  return quem.pedir(caminho, { metodo: "POST", corpo });
}

before(async () => {
  app = await subir();
  const uid = await app.criarConta("video-dono", "Marketing");
  const lid = await app.criarConta("video-leitor", "Diretoria");
  await app.criarConta("video-externo", "Marketing");
  const quadro = await repo.inserir(app.banco, "quadro", { nome: "Produções", dono: uid });
  lista = await repo.inserir(app.banco, "lista", { nome: "A fazer", quadro });
  await app.banco.inserir("core_quadromembro", { quadro_id: quadro, usuario_id: lid, pode_editar: 0 });
  id = await repo.inserir(app.banco, "cartao", { titulo: "Vídeos da campanha", tipo: "demanda", lista });
  [dono, leitor, externo] = await Promise.all(["video-dono", "video-leitor", "video-externo"].map(async (nome) => {
    const n = app.navegador(); await n.entrar(nome); return n;
  }));
});
after(async () => { await app.encerrar(); });

test("MP4, MOV e WebM entram pelo conteúdo, têm player e download, e nunca viram capa", async () => {
  const r = await enviar(dono, `${detalhe()}imagens/`, [["x.exe", MP4], ["bastidores.mov", MOV], ["ensaio.webm", WEBM]]);
  assert.equal(r.status, 302);
  const arquivos = await anexos();
  assert.deepEqual(arquivos.map((a) => path.extname(a.arquivo)), [".mp4", ".mov", ".webm"]);
  assert.equal((await repo.obter(app.banco, "cartao", id)).imagem, "");
  const tela = (await dono.get(detalhe())).texto;
  for (const a of arquivos) {
    assert.ok(existsSync(path.join(app.config.pastaMidia, a.arquivo)));
    assert.ok(tela.includes(`<video class="anexo-video" src="/media/${a.arquivo}"`));
    assert.ok(tela.includes(`download="${a.nome}"`));
  }
  assert.equal((await dono.post(`${detalhe()}imagens/${arquivos[0].id}/capa/`, { acao: "por" })).status, 404);
});

test("envio misto escolhe a primeira imagem de capa e conta também os vídeos", async () => {
  const r = await enviar(dono, `${detalhe()}imagens/`, [["take.mp4", MP4], ["capa.png", PNG]]);
  assert.equal(r.status, 302);
  const arquivos = await anexos();
  assert.equal((await repo.obter(app.banco, "cartao", id)).imagem, arquivos.at(-1).arquivo);
  assert.equal(arquivos.length, 5);
});

test("leitor reproduz com Range; conta externa e visitante não abrem o endereço direto", async () => {
  const [video] = await anexos();
  const endereco = `/media/${video.arquivo}`;
  const r = await leitor.get(endereco, { cabecalhos: { Range: "bytes=0-15" } });
  assert.equal(r.status, 206);
  assert.match(r.cabecalhos.get("content-type"), /video\/mp4/);
  assert.match(r.cabecalhos.get("cache-control"), /no-store/);
  assert.equal((await externo.get(endereco)).status, 404);
  assert.equal((await app.navegador().get(endereco)).status, 302);
});

test("formato falso, contêiner de imagem e vídeo acima de 40 MB recusam o envio inteiro", async () => {
  const quantidade = (await anexos()).length;
  const antes = noDisco(app.config.pastaMidia).length;
  const falso = Buffer.from("<script>video renomeado</script>");
  const avif = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypavif"), Buffer.alloc(64)]);
  for (const buffer of [falso, avif]) {
    const r = await enviar(dono, `${detalhe()}imagens/`, [["valido.mp4", MP4], ["falso.mp4", buffer]]);
    assert.match(r.local, /imagens=formato/);
  }
  const grande = Buffer.alloc(TAMANHO_MAXIMO_DO_VIDEO + 1);
  MP4.copy(grande);
  const r = await enviar(dono, `${detalhe()}imagens/`, [["grande.mp4", grande]]);
  assert.match(r.local, /imagens=grande/);
  assert.equal((await anexos()).length, quantidade);
  assert.equal(noDisco(app.config.pastaMidia).length, antes);
});

test("sem CSRF, leitor e externo não gravam vídeo nem deixam temporários", async () => {
  const antes = noDisco(app.config.pastaMidia).sort();
  const registros = await anexos();
  assert.equal((await enviar(dono, `${detalhe()}imagens/`, [["take.mp4", MP4]], false)).status, 403);
  assert.equal((await enviar(leitor, `${detalhe()}imagens/`, [["take.mp4", MP4]])).status, 403);
  assert.equal((await enviar(externo, `${detalhe()}imagens/`, [["take.mp4", MP4]])).status, 404);
  // unlink é assíncrono no evento finish; setImmediate não garante a conclusão no filesystem.
  const fim = Date.now() + 2000;
  while (noDisco(app.config.pastaMidia).length !== antes.length && Date.now() < fim) await new Promise(ok => setTimeout(ok, 20));
  assert.deepEqual(noDisco(app.config.pastaMidia).sort(), antes, "Nenhum arquivo órfão ou arquivo anterior perdido");
  assert.deepEqual(await anexos(), registros, "Nenhum registro criado ou modificado por envio recusado");
});

test("remover vídeo e excluir cartão recolhem o banco e os arquivos", async () => {
  const [video] = await anexos();
  await dono.get(detalhe());
  assert.equal((await dono.post(`${detalhe()}imagens/${video.id}/excluir/`)).status, 302);
  assert.equal(existsSync(path.join(app.config.pastaMidia, video.arquivo)), false);
  const restantes = await anexos();
  assert.equal((await dono.post(`${detalhe()}excluir/`)).status, 302);
  assert.equal((await anexos()).length, 0);
  for (const a of restantes) assert.equal(existsSync(path.join(app.config.pastaMidia, a.arquivo)), false);
});

test("agenda pessoal recebe vídeo, preserva privacidade e oferece remoção", async () => {
  await dono.get("/agenda/nova/");
  assert.equal((await dono.post("/agenda/nova/", { titulo: "Evento filmado", data: "2026-11-15", tipo: "reuniao", visibilidade: "pessoal" })).status, 302);
  const item = await app.banco.um("SELECT id, imagem FROM core_itemagenda WHERE titulo = 'Evento filmado'");
  const caminho = `/agenda/${item.id}/`;
  assert.equal((await enviar(dono, `${caminho}imagens/`, [["evento.mp4", MP4]])).status, 302);
  const anexo = await app.banco.um("SELECT * FROM core_anexoagenda WHERE item_id = ?", [item.id]);
  assert.ok(anexo);
  assert.match((await dono.get(caminho)).texto, /anexo-video/);
  assert.equal((await externo.get(`/media/${anexo.arquivo}`)).status, 404);
  assert.equal((await dono.get(`/media/${anexo.arquivo}`)).status, 200);
  assert.equal((await dono.post(`${caminho}imagens/${anexo.id}/excluir/`)).status, 302);
  assert.equal(existsSync(path.join(app.config.pastaMidia, anexo.arquivo)), false);
});
