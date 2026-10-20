// Exportar e importar a Equipe (backend/banco/equipe.js): a pasta que vai no git leva
// pessoas, fotos, lider e biografia de um servidor para outro.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { exportarEquipe, importarEquipe } from "../backend/banco/equipe.js";
import { BancoSqlite } from "../backend/banco/sqlite.js";
import { migrar } from "../backend/banco/migracoes.js";
import * as contas from "../backend/dominio/contas.js";
import * as repositorio from "../backend/dominio/repositorio.js";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005fe02fea7b2de8c0000000049454e44ae426082", "hex");

describe("equipe exportada", () => {
  let raiz;
  before(() => { raiz = mkdtempSync(path.join(os.tmpdir(), "equipe-")); });
  after(() => rmSync(raiz, { recursive: true, force: true }));

  async function bancoNovo() {
    const banco = new BancoSqlite(":memory:");
    await migrar(banco);
    return banco;
  }

  test("o que sai de um banco entra no outro: pessoa, foto, lider, bio e conta pelo nome de usuario", async () => {
    const origem = await bancoNovo();
    const midiaOrigem = path.join(raiz, "media-origem");
    const pasta = path.join(raiz, "pasta");
    const idAna = await contas.criarUsuario(origem, { username: "ana", email: "", senha: "senha-bem-grande-123", superusuario: false });
    await mkdir(path.join(midiaOrigem, "equipe"), { recursive: true });
    await writeFile(path.join(midiaOrigem, "equipe", "a.png"), PNG);
    await repositorio.inserir(origem, "responsavel", { nome: "Ana Lúcia", area: "Design", ativo: true, lider: true, bio: "Faz as artes.", foto: "equipe/a.png", usuario: idAna });
    await repositorio.inserir(origem, "responsavel", { nome: "Bruno", area: "Vídeo", ativo: true, lider: false, bio: "", foto: "", usuario: null });

    const exportadas = await exportarEquipe(origem, { pastaMidia: midiaOrigem }, pasta);
    assert.equal(exportadas.length, 2);
    assert.equal(exportadas[0].foto, "ana-lucia.png");
    assert.equal(exportadas[0].usuario, "ana");
    assert.ok(existsSync(path.join(pasta, "fotos", "ana-lucia.png")));
    assert.ok(existsSync(path.join(pasta, "equipe.json")));

    // No destino, a conta "ana" existe, "Bruno" ja esta cadastrado (sem foto) e ha outro lider marcado.
    const destino = await bancoNovo();
    const midiaDestino = path.join(raiz, "media-destino");
    const idAnaLa = await contas.criarUsuario(destino, { username: "ana", email: "", senha: "senha-bem-grande-123", superusuario: false });
    await repositorio.inserir(destino, "responsavel", { nome: "Bruno", area: "", ativo: true, lider: true, bio: "", foto: "", usuario: null });

    const resumo = await importarEquipe(destino, { pastaMidia: midiaDestino }, pasta);
    assert.deepEqual(resumo, { criadas: 1, atualizadas: 1 });

    const ana = await destino.um("SELECT * FROM core_responsavel WHERE nome = ?", ["Ana Lúcia"]);
    assert.equal(ana.area, "Design");
    assert.equal(ana.lider, 1);
    assert.equal(ana.bio, "Faz as artes.");
    assert.equal(ana.usuario_id, idAnaLa);
    assert.match(ana.foto, /^equipe\/\d{4}\/\d{2}\/[0-9a-f-]+\.png$/);
    assert.ok(existsSync(path.join(midiaDestino, ana.foto)));

    const bruno = await destino.um("SELECT * FROM core_responsavel WHERE nome = ?", ["Bruno"]);
    assert.equal(bruno.area, "Vídeo");
    assert.equal(bruno.lider, 0, "so a lider da lista fica marcada");

    // Rodar de novo nao duplica nada nem grava a foto outra vez.
    const deNovo = await importarEquipe(destino, { pastaMidia: midiaDestino }, pasta);
    assert.deepEqual(deNovo, { criadas: 0, atualizadas: 2 });
    assert.equal((await destino.consultar("SELECT id FROM core_responsavel")).length, 2);
    assert.equal(readdirSync(path.dirname(path.join(midiaDestino, ana.foto))).length, 1);

    await origem.fechar();
    await destino.fechar();
  });

  test("a pasta do projeto esta coerente: cada foto do equipe.json existe", async () => {
    const pasta = path.join(import.meta.dirname, "..", "backend", "banco", "equipe");
    const lista = JSON.parse(await readFile(path.join(pasta, "equipe.json"), "utf8"));
    assert.ok(lista.length > 0);
    for (const p of lista) if (p.foto) assert.ok(existsSync(path.join(pasta, "fotos", p.foto)), `falta a foto ${p.foto}`);
    assert.equal(lista.filter((p) => p.lider).length, 1, "um lider so");
  });
});
