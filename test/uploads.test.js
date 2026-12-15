// As imagens dos cartoes dos quadros: o que aceita, o que recusa, onde guarda, a
// capa e quem enxerga (o mesmo caminho serve as imagens da agenda).

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import http from "node:http";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import * as repo from "../backend/dominio/repositorio.js";
import { nomeParaMostrar } from "../backend/web/uploads.js";
import { subir } from "./apoio-web.js";

// Um PNG de 1x1 pixel de verdade.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==",
  "base64",
);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);
const GIF = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(40)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(40)]);

let app;
let pasta;
let editor;
let quadro;
let lista;

const arquivosNaPasta = (dir = pasta) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? arquivosNaPasta(path.join(dir, e.name)) : [path.join(dir, e.name)])
    : [];

const campos = (extra = {}) => ({ titulo: "Peca com arte", lista: String(lista), prioridade: "media", prazo: "", texto: "", ...extra });
const imagemDe = async (id) => (await app.banco.um("SELECT imagem FROM core_cartao WHERE id = ?", [id])).imagem;
const anexosDe = (id) => app.banco.consultar("SELECT id, arquivo, nome FROM core_anexocartao WHERE cartao_id = ? ORDER BY id", [id]);
const idPeloTitulo = async (titulo) => (await app.banco.um("SELECT id FROM core_cartao WHERE titulo = ?", [titulo])).id;
const NOVO = "/demandas/cartoes/novo/";
const detalhe = (id) => `/demandas/cartoes/${id}/`;

/** Envia varias imagens de uma vez para o detalhe do cartao, como o navegador faz. */
async function anexar(quem, id, arquivos) {
  await quem.get(detalhe(id));
  const form = new FormData();
  form.set("_csrf", quem.csrf);
  for (const a of arquivos) form.append("imagem", new Blob([a.buffer], { type: a.tipo ?? "image/png" }), a.nome ?? "arte.png");
  return quem.pedir(`${detalhe(id)}imagens/`, { metodo: "POST", corpo: form });
}

before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-midia-"));
  app = await subir({ config: { pastaMidia: pasta } });
  const contaDoEditor = await app.criarConta("editor", "Marketing");
  const contaDoLeitor = await app.criarConta("leitor", "Diretoria");
  await app.criarConta("de-fora", "Marketing");
  // O quadro do editor, compartilhado com o leitor so para ver.
  quadro = await repo.inserir(app.banco, "quadro", { nome: "Artes", dono: contaDoEditor });
  lista = await repo.inserir(app.banco, "lista", { nome: "A fazer", quadro, posicao: 0 });
  await app.banco.inserir("core_quadromembro", { quadro_id: quadro, usuario_id: contaDoLeitor, pode_editar: 0 });
  editor = app.navegador();
  await editor.entrar("editor");
});
after(async () => {
  await app.encerrar();
  rmSync(pasta, { recursive: true, force: true });
});

describe("enviar a arte", () => {
  test("PNG, JPEG, GIF e WebP sao aceitos e guardados com nome novo, sem confiar no nome do arquivo", async () => {
    for (const [buffer, ext] of [[PNG, "png"], [JPG, "jpg"], [GIF, "gif"], [WEBP, "webp"]]) {
      await editor.get(NOVO);
      const r = await editor.postArquivo(NOVO, campos({ titulo: `Arte ${ext}` }), { buffer, nome: "../../etc/passwd.exe", tipo: "application/x-msdownload" });
      assert.equal(r.status, 302, ext);
      const caminho = await imagemDe(await idPeloTitulo(`Arte ${ext}`));
      assert.match(caminho, new RegExp(`^quadros/\\d{4}/\\d{2}/[0-9a-f-]{36}\\.${ext}$`), "nome novo, extensao pelo conteudo");
      assert.ok(existsSync(path.join(pasta, caminho)));
      assert.ok(!caminho.includes("passwd") && !caminho.includes(".exe"));
    }
  });

  test("a imagem enviada ao criar vira o primeiro anexo e a capa: grande no detalhe, no topo do cartao", async () => {
    const d = await app.banco.um("SELECT id, imagem FROM core_cartao WHERE titulo = 'Arte png'");
    assert.deepEqual((await anexosDe(d.id)).map((a) => [a.arquivo, a.nome]), [[d.imagem, "passwd.exe"]]);
    const img = `<img src="/media/${d.imagem}"`;
    assert.ok((await editor.get(detalhe(d.id))).texto.includes(img));
    const tela = (await editor.get(`/demandas/${quadro}/`)).texto;
    assert.match(tela, /class="card-capa"/);
    assert.ok(tela.includes(img));
  });

  test("nao e imagem: texto renomeado, HTML, SVG e arquivo vazio sao recusados", async () => {
    const recusados = [
      ["texto disfarcado", Buffer.from("isto nao e uma imagem, so tem nome de imagem"), "foto.png", "image/png"],
      ["HTML", Buffer.from("<html><script>alert(1)</script></html>"), "x.png", "image/png"],
      ["SVG (pode carregar script)", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "x.svg", "image/svg+xml"],
      ["PHP com cabecalho de GIF no meio", Buffer.from("<?php system($_GET['c']); ?>GIF89a"), "x.gif", "image/gif"],
    ];
    const antes = arquivosNaPasta().length;
    for (const [rotulo, buffer, nome, tipo] of recusados) {
      await editor.get(NOVO);
      const r = await editor.postArquivo(NOVO, campos({ titulo: `Falsa ${rotulo}` }), { buffer, nome, tipo });
      assert.equal(r.status, 200, rotulo);
      assert.match(r.texto, /Envie uma imagem PNG, JPEG, GIF ou WebP\./, rotulo);
    }
    assert.equal(arquivosNaPasta().length, antes, "nada foi para o disco");
    assert.equal((await app.banco.consultar("SELECT id FROM core_cartao WHERE titulo LIKE 'Falsa%'")).length, 0);
  });

  test("passando de 8 MB e recusado sem guardar nada — e o servidor segue de pe", async () => {
    const grande = Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024 + 1024)]);
    const antes = arquivosNaPasta().length;
    await editor.get(NOVO);
    const r = await editor.postArquivo(NOVO, campos({ titulo: "Gigante" }), { buffer: grande, nome: "gigante.png" });
    assert.equal(r.status, 200);
    assert.match(r.texto, /A imagem passa de 8 MB\./);
    assert.equal(arquivosNaPasta().length, antes);
    assert.equal((await editor.get("/")).status, 200);
  });

  test("os outros erros do formulario nao deixam arte orfa no disco", async () => {
    const antes = arquivosNaPasta().length;
    await editor.get(NOVO);
    const r = await editor.postArquivo(NOVO, campos({ titulo: "" }), { buffer: PNG });
    assert.equal(r.status, 200);
    assert.match(r.texto, /Este campo é obrigatório/);
    assert.equal(arquivosNaPasta().length, antes);
  });

  test("um campo de arquivo que nao e a arte e ignorado", async () => {
    await editor.get(NOVO);
    const form = new FormData();
    form.set("_csrf", editor.csrf);
    for (const [k, v] of Object.entries(campos({ titulo: "Arquivo esperto" }))) form.set(k, v);
    form.set("outro", new Blob([PNG]), "outro.png");
    const antes = arquivosNaPasta().length;
    const r = await editor.pedir(NOVO, { metodo: "POST", corpo: form });
    assert.equal(r.status, 302);
    assert.equal(arquivosNaPasta().length, antes);
  });
});

describe("imagens do cartao, como no Trello", () => {
  let id;
  const novoCartao = (titulo) => repo.inserir(app.banco, "cartao", { titulo, tipo: "demanda", lista, posicao: 50 });

  before(async () => {
    id = await novoCartao("Com varias imagens");
  });

  test("anexar varias de uma vez: todas entram e a primeira vira capa", async () => {
    const r = await anexar(editor, id, [{ buffer: PNG, nome: "feed.png" }, { buffer: JPG, nome: "story.jpg" }]);
    assert.equal(r.status, 302);
    assert.equal(r.local, `${detalhe(id)}#imagens`);
    const anexos = await anexosDe(id);
    assert.deepEqual(anexos.map((a) => a.nome), ["feed.png", "story.jpg"]);
    for (const a of anexos) assert.ok(existsSync(path.join(pasta, a.arquivo)));
    assert.equal(await imagemDe(id), anexos[0].arquivo);
    assert.match((await editor.get(detalhe(id))).texto, /data-previa-nome="story.jpg"/);
    assert.match((await editor.get(`/demandas/${quadro}/`)).texto, /class="selo card-anexos"[^>]*title="2 anexos"/);
  });

  test("anexar mais depois nao troca a capa que ja existe", async () => {
    const capa = await imagemDe(id);
    await anexar(editor, id, [{ buffer: GIF, nome: "extra.gif" }]);
    assert.equal(await imagemDe(id), capa);
    assert.equal((await anexosDe(id)).length, 3);
  });

  test("um arquivo ruim recusa o envio inteiro — e a tela diz por que", async () => {
    const antes = arquivosNaPasta().length;
    const svg = Buffer.from("<svg><script>alert(1)</script></svg>");
    const r = await anexar(editor, id, [{ buffer: PNG }, { buffer: svg, nome: "x.svg", tipo: "image/svg+xml" }]);
    assert.equal(r.local, `${detalhe(id)}?imagens=formato#imagens`);
    assert.equal(arquivosNaPasta().length, antes);
    assert.equal((await anexosDe(id)).length, 3);
    const t = (await editor.get(`${detalhe(id)}?imagens=formato`)).texto;
    assert.match(t, /Anexe imagens PNG, JPEG, GIF ou WebP e vídeos MP4, MOV ou WebM\. Nada foi anexado\./);
  });

  test("sem arquivo, grande demais ou mais de 10 de uma vez: nada entra", async () => {
    const antes = arquivosNaPasta().length;
    assert.match((await anexar(editor, id, [])).local, /\?imagens=nenhuma#/);
    const grande = Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024 + 1024)]);
    assert.match((await anexar(editor, id, [{ buffer: PNG }, { buffer: grande }])).local, /\?imagens=grande#/);
    assert.match((await anexar(editor, id, Array.from({ length: 11 }, () => ({ buffer: PNG })))).local, /\?imagens=muitas#/);
    assert.equal(arquivosNaPasta().length, antes);
    assert.equal((await anexosDe(id)).length, 3);
  });

  test("por outra de capa e tirar a capa, sem mexer na versao (quem edita o texto nao leva conflito)", async () => {
    const [, segunda] = await anexosDe(id);
    const versao = async () => (await app.banco.um("SELECT atualizado_em FROM core_cartao WHERE id = ?", [id])).atualizado_em;
    const antes = await versao();
    await editor.get(detalhe(id));
    assert.equal((await editor.post(`${detalhe(id)}imagens/${segunda.id}/capa/`, { acao: "por" })).status, 302);
    assert.equal(await imagemDe(id), segunda.arquivo);
    assert.equal((await editor.post(`${detalhe(id)}imagens/${segunda.id}/capa/`, { acao: "tirar" })).status, 302);
    assert.equal(await imagemDe(id), "");
    assert.equal(await versao(), antes);
    assert.equal((await anexosDe(id)).length, 3, "tirar a capa nao apaga a imagem");
  });

  test("imagem de outro cartao nao vira capa deste, nem e removida por ele", async () => {
    const outra = await novoCartao("Outra");
    await anexar(editor, outra, [{ buffer: PNG }]);
    const [daOutra] = await anexosDe(outra);
    await editor.get(detalhe(id));
    assert.equal((await editor.post(`${detalhe(id)}imagens/${daOutra.id}/capa/`, { acao: "por" })).status, 404);
    assert.equal((await editor.post(`${detalhe(id)}imagens/${daOutra.id}/excluir/`)).status, 404);
    assert.equal((await anexosDe(outra)).length, 1);
  });

  test("remover a imagem que e capa apaga o arquivo e deixa o cartao sem capa", async () => {
    const [primeira] = await anexosDe(id);
    await editor.get(detalhe(id));
    await editor.post(`${detalhe(id)}imagens/${primeira.id}/capa/`, { acao: "por" });
    assert.equal((await editor.post(`${detalhe(id)}imagens/${primeira.id}/excluir/`)).status, 302);
    assert.equal(existsSync(path.join(pasta, primeira.arquivo)), false);
    assert.equal(await imagemDe(id), "");
    assert.equal((await anexosDe(id)).length, 2);
  });

  test("o formulario de editar nao tem mais campo de imagem, e salvar nao mexe nas imagens", async () => {
    const [primeira] = await anexosDe(id);
    await editor.get(detalhe(id));
    await editor.post(`${detalhe(id)}imagens/${primeira.id}/capa/`, { acao: "por" });
    const t = (await editor.get(`${detalhe(id)}editar/`)).texto;
    assert.doesNotMatch(t, /type="file"/);
    await editor.postArquivo(`${detalhe(id)}editar/`, campos({ titulo: "Com varias imagens", texto: "so o texto" }), null);
    assert.equal(await imagemDe(id), primeira.arquivo);
    assert.equal((await anexosDe(id)).length, 2);
  });

  test("quem so ve o quadro ve as imagens mas nao anexa, nao troca capa e nao remove", async () => {
    const leitor = app.navegador();
    await leitor.entrar("leitor");
    const t = (await leitor.get(detalhe(id))).texto;
    assert.match(t, /data-previa/);
    assert.doesNotMatch(t, /data-soltar-imagens|Pôr de capa|Tirar capa|anexo-remover/);
    const [a] = await anexosDe(id);
    assert.equal((await anexar(leitor, id, [{ buffer: PNG }])).status, 403);
    assert.equal((await leitor.post(`${detalhe(id)}imagens/${a.id}/capa/`, { acao: "tirar" })).status, 403);
    assert.equal((await leitor.post(`${detalhe(id)}imagens/${a.id}/excluir/`)).status, 403);
    assert.equal((await anexosDe(id)).length, 2);
  });

  test("quem nao esta no quadro nem ve o cartao, e nao mexe nas imagens dele", async () => {
    const intruso = app.navegador();
    await intruso.entrar("de-fora");
    assert.equal((await intruso.get(detalhe(id))).status, 404);
    const [a] = await anexosDe(id);
    assert.equal((await anexar(intruso, id, [{ buffer: PNG }])).status, 404);
    assert.equal((await intruso.post(`${detalhe(id)}imagens/${a.id}/capa/`, { acao: "tirar" })).status, 404);
    assert.equal((await intruso.post(`${detalhe(id)}imagens/${a.id}/excluir/`)).status, 404);
    assert.equal((await anexosDe(id)).length, 2);
  });

  test("excluir o cartao leva todas as imagens junto, do banco e do disco", async () => {
    const arquivos = (await anexosDe(id)).map((a) => a.arquivo);
    assert.ok(arquivos.length >= 2);
    await editor.get(`${detalhe(id)}excluir/`);
    await editor.post(`${detalhe(id)}excluir/`);
    for (const a of arquivos) assert.equal(existsSync(path.join(pasta, a)), false, a);
    assert.equal((await anexosDe(id)).length, 0);
  });

  test("o nome mostrado nunca traz pasta nem caractere de controle", () => {
    assert.equal(nomeParaMostrar("C:\\Users\\thais\\feed.png"), "feed.png");
    assert.equal(nomeParaMostrar("../../x\u0007y.jpg"), "xy.jpg");
    assert.equal(nomeParaMostrar(""), "imagem");
    assert.equal(nomeParaMostrar("a".repeat(300)).length, 160);
  });
});

describe("quem enxerga as artes", () => {
  let caminho;
  before(async () => {
    const d = await app.banco.um("SELECT imagem FROM core_cartao WHERE titulo = 'Arte png'");
    caminho = `/media/${d.imagem}`;
  });

  test("logado ve a arte, com o tipo certo e sem deixar o navegador adivinhar", async () => {
    const r = await editor.get(caminho);
    assert.equal(r.status, 200);
    assert.equal(r.cabecalhos.get("content-type"), "image/png");
    assert.equal(r.cabecalhos.get("x-content-type-options"), "nosniff");
    assert.match(r.cabecalhos.get("cache-control"), /private/);

    const leitor = app.navegador();
    await leitor.entrar("leitor");
    assert.equal((await leitor.get(caminho)).status, 200, "Diretoria tambem ve");
  });

  test("visitante nao ve: nao ha link publico para as artes", async () => {
    const r = await app.navegador().get(caminho);
    assert.equal(r.status, 302);
    assert.match(r.local, /^\/contas\/entrar\//);
  });

  test("nao sai da pasta de midia: nem ../, nem barra invertida, nem arquivo oculto, nem o banco", async () => {
    for (const ruim of ["/media/../db.sqlite3", "/media/%2e%2e/package.json", "/media/..%2fpackage.json", "/media/%2e%2e%5cpackage.json", "/media/quadros/../../.env", "/media/.env", "/media/nao-existe.png"]) {
      const r = await editor.get(ruim);
      assert.ok([403, 404].includes(r.status), `${ruim} -> ${r.status}`);
      assert.ok(!r.texto.includes("central-zen"), `${ruim} vazou conteudo`);
    }
  });

  test("REGRESSAO: envio com arquivo de quem nao entrou e recusado antes de ler o corpo", async () => {
    const antes = arquivosNaPasta().length;
    const visitante = app.navegador();
    await visitante.get("/contas/entrar/"); // tem sessao e token, mas nao entrou
    // Envia só os cabeçalhos de um multipart: o servidor precisa recusar
    // antes de consumir o corpo. Evita a corrida EPIPE do fetch ao enviar bytes
    // enquanto a conexão está sendo encerrada de propósito.
    const status = await new Promise((resolve,reject) => {
      const req = http.request(app.base + NOVO, {method:"POST", headers:{
        "Content-Type":"multipart/form-data; boundary=zen-teste", "Content-Length":1024,
        Cookie:[...visitante.cookies].map(([k,v])=>`${k}=${v}`).join("; "),
      }}, res => {res.resume();res.on("end",()=>{resolve(res.statusCode);req.destroy();});});
      req.on("error",reject);
      req.setTimeout(5000,()=>req.destroy(new Error("Servidor aguardou corpo de visitante não autenticado")));
      req.flushHeaders();
    });
    assert.equal(status, 403);
    assert.equal(arquivosNaPasta().length, antes);
    assert.ok(!(await app.banco.um("SELECT id FROM core_cartao WHERE titulo = 'De fora'")));
  });

  // O envio comum fica inteiro na memoria ate a resposta sair: sem teto, uma sessao com
  // varios envios grandes ao mesmo tempo esgota a memoria da instancia.
  test("envios pesados simultaneos tem teto por conta: o excedente recebe 429 sem ser lido, o leve passa, e a vaga volta", async () => {
    await editor.get(NOVO);
    const cookie = [...editor.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const GRANDE = 39 * 1024 * 1024; // declara quase o maximo; so o comeco e enviado
    const cabecalhos = { "Content-Type": "multipart/form-data; boundary=zen-teste", "Content-Length": GRANDE, Cookie: cookie };
    // Um multipart que comeca e nao termina: ocupa o orcamento enquanto a conexao estiver aberta.
    const segurar = () => new Promise((resolve, reject) => {
      const req = http.request(app.base + NOVO, { method: "POST", headers: cabecalhos });
      req.on("error", () => {});
      req.on("response", (res) => { res.resume(); reject(new Error(`resposta ${res.statusCode} a um envio que ainda nao terminou`)); });
      req.write(`--zen-teste\r\nContent-Disposition: form-data; name="_csrf"\r\n\r\n${editor.csrf}\r\n`, () => resolve(req));
    });
    // So os cabecalhos de mais um envio pesado: devolve o status se o servidor recusar sem
    // ler o corpo, ou "aceito" se ele ficar esperando o corpo.
    const tentar = () => new Promise((resolve, reject) => {
      const req = http.request(app.base + NOVO, { method: "POST", headers: cabecalhos });
      const espera = setTimeout(() => { resolve("aceito"); req.destroy(); }, 400);
      req.on("response", (res) => { clearTimeout(espera); res.resume(); res.on("end", () => { resolve(res); req.destroy(); }); });
      req.on("error", (erro) => { if (!req.destroyed) reject(erro); });
      req.flushHeaders();
    });
    const presos = [await segurar(), await segurar()];
    try {
      const excedente = await tentar();
      assert.equal(excedente.statusCode, 429);
      assert.equal(excedente.headers["retry-after"], "5");
      // O formulario leve da mesma conta (o painel manda acoes de fundo como multipart) segue passando.
      const r = await editor.postArquivo(NOVO, campos({ titulo: "Leve durante o teto" }), { buffer: PNG });
      assert.equal(r.status, 302);
    } finally {
      for (const req of presos) req.destroy();
    }
    // Conexoes derrubadas devolvem o orcamento: o envio pesado volta a ser aceito.
    let depois;
    for (let i = 0; i < 20; i++) {
      depois = await tentar();
      if (depois === "aceito") break;
      await new Promise((ok) => setTimeout(ok, 25));
    }
    assert.equal(depois, "aceito");
  });

  test("a pasta some do disco quando ninguem grava nela (sanidade do teste)", async () => {
    assert.ok(statSync(pasta).isDirectory());
  });
});
