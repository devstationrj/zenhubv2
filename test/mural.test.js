// O Mural (22/10/2026; portal do g1 em 03/11/2026): os avisos da empresa inteira, num
// enquadramento so. E a aba da empresa inteira: toda conta a ve, seja qual for o nivel
// ou a configuracao das equipes, e nao se escolhe equipe ao publicar. Publica quem faz
// parte do Corporativo (ve essa aba) ou administra; mexe num aviso o autor ou quem
// administra. O enquadramento se divide sozinho: o fixado (ou o mais novo) e o
// destaque, os tres seguintes sao os importantes, e a esteira em cima passa todos.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { abasDaConta, abasLiberadas, acessosDaEquipe, liberarAba, salvarAbasDaEquipe, veAba } from "../backend/dominio/configuracao.js";
import * as equipes from "../backend/dominio/equipes.js";
import { agoraParaBanco } from "../backend/dominio/tempo.js";
import { subir } from "./apoio-web.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==", "base64");

let app;
let pasta;
let ana;    // Marketing; ve o Corporativo pelo padrao -> publica
let caio;   // Marketing, na equipe "Fora", que bloqueia todas as abas -> nao publica, mas ve o Mural
let admin;  // Administracao -> publica e mexe em tudo
let leitor; // Diretoria, ve o Corporativo -> publica (o nivel de leitura nao entra)
let fora;

const porTitulo = (titulo) => app.banco.um("SELECT * FROM core_aviso WHERE titulo = ?", [titulo]);
const html = (t) => t.replace(/\s+/g, " ");
const destaque = (t) => /class="portal-principal[^"]*" href="\/mural\/(\d+)\/"/.exec(t)?.[1];
const importantes = (t) => [...t.matchAll(/class="portal-importante entrou" href="\/mural\/(\d+)\/"/g)].map((m) => m[1]);
const naEsteira = (t) => [...t.matchAll(/class="esteira-cartao" href="\/mural\/(\d+)\/"/g)].map((m) => m[1]);

async function escrever(quem, dados, capa = null) {
  await quem.get("/mural/novo/");
  const form = new FormData();
  form.set("_csrf", quem.csrf);
  for (const [k, v] of Object.entries({ titulo: "", texto: "", ...dados })) form.set(k, v);
  if (capa) form.set("capa", new Blob([capa], { type: "image/png" }), "capa.png");
  return quem.pedir("/mural/novo/", { metodo: "POST", corpo: form });
}

before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-mural-"));
  app = await subir({ config: { pastaMidia: pasta }, equipeAutomatica: false });
  await liberarAba(app.banco, "perfis", true);
  await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" });
  await app.criarConta("caio", "Marketing", { pessoa: "Caio Reis" });
  await app.criarConta("admin", "Administracao", { pessoa: "Admin Geral" });
  await app.criarConta("leitor", "Diretoria", { pessoa: "Leitor Atento" });
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  fora = await equipes.salvarEquipe(app.banco, { nome: "Fora", cor: "azul", descricao: "", lider: await pessoa("Caio Reis"), membros: [] });
  // Conta sem equipe nao ve aba nenhuma (05/11/2026): os outros ficam numa equipe comum.
  await app.equipeDeTeste("Marketing", ["ana", "leitor"]);
  const estado = await acessosDaEquipe(app.banco, fora.id);
  assert.equal((await salvarAbasDaEquipe(app.banco, fora.id, [], estado.versao)).ok, true);
  [ana, caio, admin, leitor] = await Promise.all(["ana", "caio", "admin", "leitor"].map(async (u) => {
    const n = app.navegador();
    await n.entrar(u);
    return n;
  }));
});
after(async () => {
  await app.encerrar();
  rmSync(pasta, { recursive: true, force: true });
});

describe("mural", () => {
  test("o Mural e de todo mundo: nenhuma regra de aba o esconde", async () => {
    const usuarioCaio = { ...(await app.banco.um("SELECT * FROM auth_user WHERE username = 'caio'")), is_superuser: 0 };
    const efetivas = await abasDaConta(app.banco, usuarioCaio, await abasLiberadas(app.banco));
    assert.equal(efetivas.mural, true, "a equipe bloqueou tudo, menos o que nao se bloqueia");
    assert.equal(efetivas.perfis, false);
    assert.equal(veAba(usuarioCaio, "mural", { mural: false }), true, "nem uma regra explicita esconde");
    await liberarAba(app.banco, "mural", false); // chave antiga: ignorada, nao quebra
    assert.equal((await caio.get("/mural/")).status, 200);
    assert.equal((await leitor.get("/mural/")).status, 200);
    assert.match((await leitor.get("/mural/")).texto, /Nenhum aviso por aqui ainda\. Escreva o primeiro: ele vira o destaque\./);
    const abas = (await acessosDaEquipe(app.banco, fora.id)).abas.find((a) => a.aba === "mural");
    assert.equal(abas.liberada, true);
    assert.equal(abas.de_todos, true);
  });

  test("todo aviso e da empresa inteira: nao se escolhe equipe; todo mundo ve; publica quem esta no Corporativo", async () => {
    const form = (await ana.get("/mural/novo/")).texto;
    assert.ok(!form.includes('name="equipe"'), "o formulario nao oferece equipe");
    assert.match(form, /name="capa"/);
    assert.equal((await escrever(ana, { titulo: "Reunião geral na sexta", texto: "Às 10h, na sala grande.\n\nLevem as pautas.", equipe: String(fora.id) })).status, 302);
    const a = await porTitulo("Reunião geral na sexta");
    assert.equal(a.equipe_id, null, "um campo equipe enviado por fora e ignorado");
    assert.equal(a.capa, "");
    assert.equal(a.criado_por_id, (await app.banco.um("SELECT id FROM auth_user WHERE username = 'ana'")).id);

    for (const quem of [ana, caio, admin, leitor]) {
      const t = (await quem.get("/mural/")).texto;
      assert.match(t, /Reunião geral na sexta/);
      assert.equal(destaque(t), String(a.id), "o unico aviso e o destaque");
    }
    const folha = (await leitor.get(`/mural/${a.id}/`)).texto;
    assert.match(folha, /<p>Às 10h, na sala grande\.<\/p>/);
    assert.match(folha, /Toda a empresa/);

    // Um aviso antigo de equipe (da versao anterior) tambem e de todos agora.
    const agora = agoraParaBanco();
    const antigo = await app.banco.inserir("core_aviso", { titulo: "Aviso antigo do time", texto: "era só da equipe", equipe_id: fora.id, fixado: 0, capa: "", criado_por_id: null, criado_em: agora, atualizado_em: agora });
    assert.match((await leitor.get("/mural/")).texto, /Aviso antigo do time/);
    assert.equal((await leitor.get(`/mural/${antigo}/`)).status, 200);
    await app.banco.executar("DELETE FROM core_aviso WHERE id = ?", [antigo]);

    // A Diretoria que esta no Corporativo publica; o Marketing que nao esta, nao.
    assert.match((await leitor.get("/mural/")).texto, /\/mural\/novo\//);
    assert.equal((await leitor.get("/mural/novo/")).status, 200);
    assert.ok(!(await caio.get("/mural/")).texto.includes("/mural/novo/"), "Caio nao esta no Corporativo");
    assert.equal((await caio.get("/mural/novo/")).status, 403);
    assert.equal((await escrever(caio, { titulo: "Intruso", texto: "x" })).status, 403);
    assert.equal(await porTitulo("Intruso"), undefined);

    // Mexer: o autor ou quem administra; as acoes ficam na folha do aviso.
    assert.ok(!(await leitor.get(`/mural/${a.id}/`)).texto.includes(`/mural/${a.id}/editar/`), "o leitor nao e o autor");
    assert.equal((await leitor.get(`/mural/${a.id}/editar/`)).status, 404);
    assert.equal((await leitor.get(`/mural/${a.id}/excluir/`)).status, 404);
    assert.equal((await caio.get(`/mural/${a.id}/editar/`)).status, 403);
    assert.match((await ana.get(`/mural/${a.id}/`)).texto, new RegExp(`/mural/${a.id}/editar/`));
    assert.equal((await ana.get(`/mural/${a.id}/editar/`)).status, 200);
    assert.equal((await admin.get(`/mural/${a.id}/editar/`)).status, 200);
  });

  test("o enquadramento se divide sozinho: destaque, tres importantes e a esteira; o fixado vira o destaque", async () => {
    const reuniao = await porTitulo("Reunião geral na sexta");
    assert.equal((await escrever(ana, { titulo: "Festa de fim de ano", texto: "Dia 19, no salão.\nTraga a família." }, PNG)).status, 302);
    const festa = await porTitulo("Festa de fim de ano");
    assert.match(festa.capa, /^mural\/.+\.png$/);
    assert.ok(existsSync(path.join(pasta, festa.capa)), "a capa foi para o disco");
    for (const titulo of ["Metas do trimestre", "Novo template de stories", "Gravação do podcast", "Vaga aberta no comercial"]) {
      assert.equal((await escrever(admin, { titulo, texto: `Sobre ${titulo.toLowerCase()}.` })).status, 302);
    }
    const metas = await porTitulo("Metas do trimestre");
    const stories = await porTitulo("Novo template de stories");
    const podcast = await porTitulo("Gravação do podcast");
    const vaga = await porTitulo("Vaga aberta no comercial");

    // Seis avisos, nenhum fixado: o mais novo e o destaque, os tres seguintes importantes; a esteira passa todos.
    let t = html((await caio.get("/mural/")).texto);
    assert.equal(destaque(t), String(vaga.id));
    assert.deepEqual(importantes(t), [podcast.id, stories.id, metas.id].map(String));
    assert.deepEqual(naEsteira(t), [vaga.id, podcast.id, stories.id, metas.id, festa.id, reuniao.id].map(String));
    assert.match(t, new RegExp(`class="esteira-cartao" href="/mural/${festa.id}/">\\s*<img class="esteira-foto" src="/media/${festa.capa}"`), "a capa aparece na esteira");
    assert.match(t, /class="esteira-foto sem-capa" aria-hidden="true"><b>R<\/b>/, "sem capa, a inicial");
    assert.match(t, /class="portal-principal entrou"/, "destaque sem capa");
    assert.match(t, /<span class="portal-selo ">Destaque<\/span>/);
    assert.match(t, /<ul class="portal-chamadas"><li>Sobre vaga aberta no comercial\.<\/li><\/ul>/, "as chamadas sao as linhas do texto");
    assert.equal((await caio.get(`/media/${festa.capa}`)).status, 200, "quem ve o Mural abre a capa");
    // Os dados da ilha React vao escapados no atributo, sem script inline.
    assert.match(t, /data-mural-react data-mural-dados="\{&quot;principal&quot;:\{&quot;id&quot;:/);
    assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(t), "nenhum script inline");
    assert.match(t, /<script src="\/static\/js\/mural-react\.js[^"]*" defer><\/script>/);

    // Fixar a festa: ela vira o destaque (com a capa), e a fila anda.
    assert.ok(!(await ana.get("/mural/novo/")).texto.includes('name="fixado"'), "so quem administra fixa");
    await ana.get(`/mural/${festa.id}/`);
    assert.equal((await ana.post(`/mural/${festa.id}/fixar/`)).status, 403);
    await admin.get(`/mural/${festa.id}/`);
    const fixou = await admin.post(`/mural/${festa.id}/fixar/`);
    assert.equal(fixou.status, 302);
    assert.equal(fixou.local, `/mural/${festa.id}/`, "fixar volta para a folha do aviso");
    assert.equal((await porTitulo("Festa de fim de ano")).fixado, 1);
    t = html((await ana.get("/mural/")).texto);
    assert.equal(destaque(t), String(festa.id));
    assert.match(t, new RegExp(`class="portal-principal com-capa entrou" href="/mural/${festa.id}/">\\s*<img class="portal-capa" src="/media/${festa.capa}"`));
    assert.match(t, /<span class="portal-selo fixado"><i class="portal-pulso" aria-hidden="true"><\/i>Fixado<\/span>/);
    assert.deepEqual(importantes(t), [vaga.id, podcast.id, stories.id].map(String));
    assert.deepEqual(naEsteira(t), [festa.id, vaga.id, podcast.id, stories.id, metas.id, reuniao.id].map(String));
    assert.equal((await admin.post("/mural/999999/fixar/")).status, 404);

    // A Visao geral mostra os ultimos avisos (o Caio nem tem Visao geral: a equipe dele
    // bloqueou tudo, e a raiz o leva ao Mural, a primeira aba que sobra).
    const visao = html((await leitor.get("/")).texto);
    assert.match(visao, /data-fonte="tudo mural"[\s\S]*Festa de fim de ano/);
    const raiz = await caio.get("/");
    assert.equal(raiz.status, 302);
    assert.match(raiz.texto, /\/mural\//);

    // Excluir leva a capa do disco e some para todo mundo.
    await ana.get(`/mural/${festa.id}/excluir/`);
    assert.equal((await ana.post(`/mural/${festa.id}/excluir/`)).status, 302);
    assert.equal(await porTitulo("Festa de fim de ano"), undefined);
    assert.ok(!existsSync(path.join(pasta, festa.capa)), "excluir apaga a capa");
    assert.equal((await ana.get(`/mural/${festa.id}/`)).status, 404);
    t = html((await caio.get("/mural/")).texto);
    assert.equal(destaque(t), String(vaga.id));
    assert.deepEqual(naEsteira(t), [vaga.id, podcast.id, stories.id, metas.id, reuniao.id].map(String));
  });
});
