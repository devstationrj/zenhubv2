import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

import { BancoSqlite } from "../backend/banco/sqlite.js";
import { migrar } from "../backend/banco/migracoes.js";
import { montarConfig } from "../backend/config.js";
import * as contas from "../backend/dominio/contas.js";
import {
  nivelDe, podeAdministrar, podeEditar, podeMexerNaConta,
} from "../backend/dominio/permissoes.js";
import { conferirSenha, hashSenha, SEM_SENHA, validarSenha } from "../backend/dominio/senhas.js";

const config = montarConfig({ DEBUG: "True", SECRET_KEY: "segredo-de-teste-com-mais-de-32-caracteres" });

async function bancoNovo() {
  const banco = new BancoSqlite(":memory:");
  await migrar(banco);
  return banco;
}

describe("senhas", () => {
  test("hash novo confere, e nao confere com outra senha", async () => {
    const h = await hashSenha("Uma-senha-boa-2026");
    assert.match(h, /^\$argon2id\$v=19\$/);
    assert.ok(await conferirSenha("Uma-senha-boa-2026", h));
    assert.ok(!(await conferirSenha("uma-senha-boa-2026", h)));
    assert.notEqual(h, await hashSenha("Uma-senha-boa-2026"), "cada hash tem o seu sal");
  });

  // Vetor gerado pelo proprio Django (make_password com pbkdf2_sha256): as contas
  // criadas antes da mudanca continuam entrando.
  test("confere o hash PBKDF2 que o Django gravava", async () => {
    const django = "pbkdf2_sha256$1000000$saltDoDjango01$9nPTDlXwe1sV5MgHsAUT8tcdAttJXXrRvsodCWtiZs4=";
    assert.ok(await conferirSenha("Senha-teste-123", django));
    assert.ok(!(await conferirSenha("senha-teste-123", django)));
  });

  test("formato desconhecido, vazio ou sem senha nunca confere", async () => {
    for (const guardado of ["", SEM_SENHA, "md5$abc$def", "scrypt$1$2", null, undefined]) {
      assert.equal(await conferirSenha("qualquer", guardado), false, String(guardado));
    }
    assert.equal(await conferirSenha(null, "scrypt$16384$8$1$sal$hash"), false);
  });

  test("validacao: curta, comum, numerica e parecida com o usuario", () => {
    assert.deepEqual(validarSenha("Forte-e-longa-2026", { usuario: "thais" }), []);
    assert.equal(validarSenha("abc").length, 1);
    assert.match(validarSenha("abc")[0], /muito curta/);
    assert.ok(validarSenha("12345678").some((m) => /numérica/.test(m)));
    assert.ok(validarSenha("12345678").some((m) => /comum/.test(m)));
    assert.ok(validarSenha("password").some((m) => /comum/.test(m)));
    assert.ok(validarSenha("thais2026xyz", { usuario: "thais" }).some((m) => /parecida/.test(m)));
    assert.ok(validarSenha("Erick-Lima-99", { nome: "Erick Lima" }).some((m) => /parecida/.test(m)));
    assert.deepEqual(validarSenha("Forte-e-longa-2026", { usuario: "ab" }), []);
  });
});

describe("permissoes", () => {
  const u = (grupos, extra = {}) => ({ grupos, is_superuser: false, ...extra });

  test("tres niveis e o superusuario", () => {
    const admin = u(["Administracao"]);
    const editor = u(["Marketing"]);
    const leitor = u(["Diretoria"]);
    const dono = u([], { is_superuser: true });

    assert.deepEqual([admin, editor, leitor, dono].map(podeEditar), [true, true, false, true]);
    assert.deepEqual([admin, editor, leitor, dono].map(podeAdministrar), [true, false, false, true]);
    assert.deepEqual([admin, editor, leitor, dono, u([])].map(nivelDe), [
      "Administrador", "Editor", "Leitura", "Superusuário", "sem nível",
    ]);
    assert.equal(podeEditar(null), false);
    assert.equal(nivelDe(null), "sem acesso");
  });

  test("so superusuario mexe na conta de superusuario", () => {
    const admin = u(["Administracao"]);
    const dono = u([], { is_superuser: true });
    assert.equal(podeMexerNaConta(admin, u(["Marketing"])), true);
    assert.equal(podeMexerNaConta(admin, dono), false);
    assert.equal(podeMexerNaConta(dono, dono), true);
    assert.equal(podeMexerNaConta(u(["Marketing"]), u(["Diretoria"])), false);
  });
});

describe("contas", () => {
  let banco;
  beforeEach(async () => {
    banco = await bancoNovo();
  });

  test("cria a conta com nivel e carrega tudo junto", async () => {
    const id = await contas.criarUsuario(banco, { username: "thais", email: "t@zen.com", senha: "Senha-forte-2026", grupo: "Marketing" });
    await banco.inserir("core_responsavel", { nome: "Thais", area: "", ativo: 1, atualizado_em: "2026-01-01 00:00:00.000000", usuario_id: id });

    const usuario = await contas.carregarUsuario(banco, id);
    assert.equal(usuario.username, "thais");
    assert.deepEqual(usuario.grupos, ["Marketing"]);
    assert.deepEqual(usuario.responsavel, { id: 1, nome: "Thais", foto: "", bio: "", area: "" });
    assert.equal(usuario.is_superuser, false);
    assert.equal(usuario.is_active, true);
    assert.ok(await conferirSenha("Senha-forte-2026", (await contas.buscarPorUsername(banco, "thais")).password));
  });

  test("trocar de nivel substitui o anterior", async () => {
    const id = await contas.criarUsuario(banco, { username: "erick", senha: "Senha-forte-2026", grupo: "Marketing" });
    await contas.definirGrupo(banco, id, "Diretoria");
    assert.deepEqual((await contas.carregarUsuario(banco, id)).grupos, ["Diretoria"]);
    await contas.definirGrupo(banco, id, null);
    assert.deepEqual((await contas.carregarUsuario(banco, id)).grupos, []);
    await assert.rejects(contas.definirGrupo(banco, id, "Inventado"), /grupo inexistente/);
  });

  test("login em uso ignora maiuscula, e pode ignorar a propria conta", async () => {
    const id = await contas.criarUsuario(banco, { username: "Matsui", senha: "Senha-forte-2026" });
    assert.equal(await contas.loginEmUso(banco, "matsui"), true);
    assert.equal(await contas.loginEmUso(banco, "matsui", id), false);
    assert.equal(await contas.loginEmUso(banco, "outro"), false);
  });

  test("sessao: cookie assinado, expira, renova e se destroi", async () => {
    const id = await contas.criarUsuario(banco, { username: "guilherme", senha: "Senha-forte-2026" });
    const sessao = await contas.criarSessao(banco, config, id);

    const achada = await contas.localizarSessao(banco, config, sessao.cookie);
    assert.equal(achada.usuarioId, id);
    assert.equal(achada.csrf, sessao.csrf);

    // o banco guarda o hash, nao o identificador
    const linha = await banco.um("SELECT id_hash FROM sessoes");
    assert.notEqual(linha.id_hash, sessao.id);
    assert.equal(linha.id_hash.length, 64);

    // cookie adulterado, de outra chave ou sem assinatura nao vale
    assert.equal(await contas.localizarSessao(banco, config, sessao.cookie + "x"), null);
    assert.equal(await contas.localizarSessao(banco, config, `${sessao.id}.assinatura-falsa`), null);
    assert.equal(await contas.localizarSessao(banco, config, sessao.id), null);
    const outra = montarConfig({ DEBUG: "True", SECRET_KEY: "outra-chave-secreta-tambem-com-32-caracteres" });
    assert.equal(await contas.localizarSessao(banco, outra, sessao.cookie), null);

    await contas.destruirSessao(banco, achada.idHash);
    assert.equal(await contas.localizarSessao(banco, config, sessao.cookie), null);
  });

  test("sessao vencida some ao ser consultada, e a limpeza tira as vencidas", async () => {
    const id = await contas.criarUsuario(banco, { username: "a", senha: "Senha-forte-2026" });
    const s = await contas.criarSessao(banco, config, id);
    await banco.executar("UPDATE sessoes SET expira_em = '2000-01-01 00:00:00.000000'");
    assert.equal(await contas.localizarSessao(banco, config, s.cookie), null);
    assert.equal((await banco.consultar("SELECT * FROM sessoes")).length, 0);

    await contas.criarSessao(banco, config, id);
    await contas.criarSessao(banco, config, null);
    await banco.executar("UPDATE sessoes SET expira_em = '2000-01-01 00:00:00.000000' WHERE usuario_id IS NULL");
    assert.equal(await contas.limparSessoesExpiradas(banco), 1);
  });

  test("a sessao so e renovada depois de uma hora, para nao gravar a cada clique", async () => {
    const id = await contas.criarUsuario(banco, { username: "b", senha: "Senha-forte-2026" });
    const s = await contas.criarSessao(banco, config, id);
    const antes = (await contas.localizarSessao(banco, config, s.cookie)).expiraEm;

    await contas.renovarSessao(banco, config, await contas.localizarSessao(banco, config, s.cookie));
    assert.equal((await contas.localizarSessao(banco, config, s.cookie)).expiraEm, antes, "recem criada: nao mexe");

    const velha = "2099-01-01 00:00:00.000000";
    await banco.executar("UPDATE sessoes SET expira_em = ?", [instanteHa(2)]);
    await contas.renovarSessao(banco, config, await contas.localizarSessao(banco, config, s.cookie));
    assert.ok((await contas.localizarSessao(banco, config, s.cookie)).expiraEm > velha === false);
    assert.ok((await contas.localizarSessao(banco, config, s.cookie)).expiraEm > instanteHa(2));
  });

  test("derrubar as sessoes de uma conta preserva a excecao", async () => {
    const id = await contas.criarUsuario(banco, { username: "c", senha: "Senha-forte-2026" });
    const uma = await contas.criarSessao(banco, config, id);
    await contas.criarSessao(banco, config, id);
    const outra = await contas.criarSessao(banco, config, null);

    const manter = (await contas.localizarSessao(banco, config, uma.cookie)).idHash;
    await contas.destruirSessoesDoUsuario(banco, id, manter);
    const restam = (await banco.consultar("SELECT usuario_id FROM sessoes")).map((s) => s.usuario_id);
    assert.equal(restam.length, 2); // a mantida e a anonima
    assert.ok(restam.includes(id) && restam.includes(null));
    assert.ok(outra);
  });
});

function instanteHa(dias) {
  return new Date(Date.now() + dias * 86_400_000).toISOString().replace("T", " ").replace("Z", "000");
}
