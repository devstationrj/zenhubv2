// Administracao de pessoas e contas, e troca de senha.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import * as contas from "../backend/dominio/contas.js";
import { conferirSenha } from "../backend/dominio/senhas.js";
import { SENHA, subir } from "./apoio-web.js";

let app;
let admin;
let dono;
let donoId;

const html = (t) => t.replace(/\s+/g, " ");
const pessoa = (nome) => app.banco.um("SELECT * FROM core_responsavel WHERE nome = ?", [nome]);
const conta = (login) => app.banco.um("SELECT * FROM auth_user WHERE username = ?", [login]);
const gruposDe = async (login) =>
  (await app.banco.consultar(
    "SELECT g.name FROM auth_group g JOIN auth_user_groups ug ON ug.group_id = g.id JOIN auth_user u ON u.id = ug.user_id WHERE u.username = ?",
    [login],
  )).map((g) => g.name);

before(async () => {
  app = await subir({ equipeAutomatica: false });
  await app.criarConta("admin", "Administracao", { pessoa: "Admin da Silva" });
  donoId = await app.criarConta("dono", null, { superusuario: true, pessoa: "Dono do Painel" });
  admin = app.navegador();
  await admin.entrar("admin");
  dono = app.navegador();
  await dono.entrar("dono");
});
after(() => app.encerrar());

describe("criar pessoa (com ou sem acesso)", () => {
  test("pessoa com conta: cria as duas coisas, poe no nivel, e ela ja consegue entrar", async () => {
    await admin.get("/administracao/nova/");
    const r = await admin.post("/administracao/nova/", {
      nome: "Thais Souza", area: "Design", usuario: "thais", email: "thais@zen.com", senha: "Uma-Senha-Boa-99", nivel: "Marketing", ativo: "on",
    });
    assert.equal(r.status, 302);
    assert.equal(r.local, "/administracao/");

    const p = await pessoa("Thais Souza");
    const c = await conta("thais");
    assert.equal(p.usuario_id, c.id);
    assert.equal(c.is_staff, 0);
    assert.equal(c.is_superuser, 0);
    assert.deepEqual(await gruposDe("thais"), ["Marketing"]);
    assert.ok(await conferirSenha("Uma-Senha-Boa-99", c.password));

    const dela = app.navegador();
    assert.equal((await dela.entrar("thais", "Uma-Senha-Boa-99")).status, 302);
    assert.equal((await dela.get("/contas/perfil/")).local, "/contas/senha/");
    await dela.get("/contas/senha/");
    assert.equal((await dela.post("/contas/senha/", { atual: "Uma-Senha-Boa-99", nova: "Chave-Privada-Boa-2026!", repetir: "Chave-Privada-Boa-2026!" })).status, 303);
    // Conta sem equipe nao ve aba nenhuma (05/11/2026): a raiz cai no perfil.
    assert.equal((await dela.get("/agenda/nova/")).status, 404, "sem equipe ainda: nada abre");
    assert.ok((await dela.get("/contas/perfil/")).texto.includes("ainda não está em uma equipe"));
    assert.equal((await dela.get("/administracao/")).status, 403);
  });

  test("freelancer: pessoa sem conta e sem nivel", async () => {
    await admin.get("/administracao/nova/");
    await admin.post("/administracao/nova/", { nome: "Freela", area: "Video", ativo: "on" });
    const p = await pessoa("Freela");
    assert.equal(p.usuario_id, null);
    assert.equal(p.ativo, 1);
  });

  test("REGRESSAO: dar acesso depois a quem ja estava na equipe pede a senha inicial, e ela entra", async () => {
    await admin.get("/administracao/nova/");
    await admin.post("/administracao/nova/", { nome: "Freela Dois", area: "Video", ativo: "on" });
    const p = await pessoa("Freela Dois");
    assert.match((await admin.get(`/administracao/${p.id}/editar/`)).texto, /name="senha"/);
    const semSenha = await admin.post(`/administracao/${p.id}/editar/`, { nome: "Freela Dois", area: "Video", usuario: "freela", nivel: "Marketing", ativo: "on" });
    assert.match(html(semSenha.texto), /Defina uma senha inicial/);
    assert.ok(!(await conta("freela")), "sem senha, a conta nao nasce");

    const r = await admin.post(`/administracao/${p.id}/editar/`, {
      nome: "Freela Dois", area: "Video", usuario: "freela", senha: "Outra-Senha-Boa-77", nivel: "Marketing", ativo: "on",
    });
    assert.equal(r.status, 302);
    const dela = app.navegador();
    assert.equal((await dela.entrar("freela", "Outra-Senha-Boa-77")).status, 302);
  });

  test("as regras do formulario, cada uma com a sua mensagem", async () => {
    await admin.get("/administracao/nova/");
    const enviar = async (dados) => html((await admin.post("/administracao/nova/", { ativo: "on", ...dados })).texto);

    assert.match(await enviar({ nome: "Novo Nome", usuario: "novo", nivel: "Marketing" }), /Defina uma senha inicial/);
    assert.match(await enviar({ nome: "Novo Nome", usuario: "novo", senha: "Senha-Boa-2026", nivel: "" }), /Escolha o que esta pessoa pode fazer/);
    assert.match(await enviar({ nome: "Novo Nome", usuario: "", nivel: "Marketing" }), /precisa de um usuário/);
    assert.match(await enviar({ nome: "Novo Nome", usuario: "novo", senha: "curta", nivel: "Marketing" }), /muito curta/);
    assert.match(await enviar({ nome: "Novo Nome", usuario: "novo", senha: "12345678", nivel: "Marketing" }), /numérica/);
    assert.match(await enviar({ nome: "Novo Nome", usuario: "novo", senha: "novo-novo-2026", nivel: "Marketing" }), /parecida/);
    assert.match(await enviar({ nome: "Novo Nome", usuario: "THAIS", senha: "Senha-Boa-2026", nivel: "Marketing" }), /Já existe uma conta com este usuário/);
    assert.match(await enviar({ nome: "Novo Nome", usuario: "x", email: "sem-arroba", senha: "Senha-Boa-2026", nivel: "Marketing" }), /endereço de email válido/);
    assert.match(await enviar({ nome: "Novo Nome", usuario: "x", senha: "Senha-Boa-2026", nivel: "Chefe" }), /Faça uma escolha válida/);
    assert.ok(!(await pessoa("Novo Nome")), "nenhuma das tentativas criou nada");
  });

  // REGRESSAO: nome repetido estourava um erro 500 (a restricao unica do banco),
  // porque o formulario de pessoa nao validava.
  test("REGRESSAO: nome de pessoa repetido e um aviso no campo, nao um erro 500", async () => {
    await admin.get("/administracao/nova/");
    const r = await admin.post("/administracao/nova/", { nome: "Thais Souza", ativo: "on", usuario: "outra", senha: "Senha-Boa-2026", nivel: "Diretoria" });
    assert.equal(r.status, 200);
    assert.match(r.texto, /Já existe uma pessoa na equipe com este nome\./);
    assert.ok(!(await conta("outra")), "e nao deixou uma conta orfa para tras");
  });
});

describe("editar pessoa e acesso", () => {
  test("renomear, trocar de nivel (substitui o anterior) e o login", async () => {
    const p = await pessoa("Thais Souza");
    const t = (await admin.get(`/administracao/${p.id}/editar/`)).texto;
    assert.match(t, /value="thais"/);
    assert.ok(!t.includes('name="senha"'), "senha nao aparece na edicao: tem tela propria");

    await admin.post(`/administracao/${p.id}/editar/`, {
      nome: "Thais S. Souza", area: "Design", usuario: "thais.souza", email: "t@zen.com", nivel: "Diretoria", ativo: "on",
    });
    assert.equal((await pessoa("Thais S. Souza")).id, p.id);
    assert.deepEqual(await gruposDe("thais.souza"), ["Diretoria"]);
    assert.equal((await conta("thais.souza")).email, "t@zen.com");
  });

  test("tirar o usuario e recusado para impedir que outra conta herde dados pessoais", async () => {
    const dela = app.navegador();
    await dela.entrar("thais.souza", "Chave-Privada-Boa-2026!");
    assert.equal((await dela.get("/contas/perfil/")).status, 200);

    const p = await pessoa("Thais S. Souza");
    await admin.get(`/administracao/${p.id}/editar/`);
    const r = await admin.post(`/administracao/${p.id}/editar/`, { nome: "Thais S. Souza", area: "Design", usuario: "", nivel: "", ativo: "on" });

    assert.match(r.texto, /Não é permitido remover o vínculo/);
    assert.equal((await pessoa("Thais S. Souza")).usuario_id, p.usuario_id);
    assert.equal((await conta("thais.souza")).is_active, 1);
    assert.equal((await dela.get("/contas/perfil/")).status, 200);
  });

  test("ninguem tira o proprio acesso sem querer", async () => {
    const eu = await pessoa("Admin da Silva");
    await admin.get(`/administracao/${eu.id}/editar/`);
    const r = await admin.post(`/administracao/${eu.id}/editar/`, { nome: "Admin da Silva", usuario: "", nivel: "", ativo: "on" });
    assert.equal(r.status, 200);
    assert.match(r.texto, /Você não pode remover o próprio acesso/);
    assert.equal((await conta("admin")).is_active, 1);
  });
});

describe("trocar senha e bloquear", () => {
  before(async () => {
    await admin.get("/administracao/nova/");
    await admin.post("/administracao/nova/", { nome: "Erick Lima", usuario: "erick", senha: "Time-De-Marketing-2026", nivel: "Marketing", ativo: "on" });
    const erick = app.navegador();
    await erick.entrar("erick", "Time-De-Marketing-2026");
    await erick.get("/contas/senha/");
    assert.equal((await erick.post("/contas/senha/", { atual: "Time-De-Marketing-2026", nova: "Segredo-Definitivo-2026!", repetir: "Segredo-Definitivo-2026!" })).status, 303);
  });

  test("administrador redefine a senha alheia e derruba sessoes e passes anteriores", async () => {
    const erick = app.navegador();
    await erick.entrar("erick", "Segredo-Definitivo-2026!");
    const outro = app.navegador();
    await outro.entrar("erick", "Segredo-Definitivo-2026!");
    assert.equal((await erick.get("/contas/perfil/")).status, 200);

    const p = await pessoa("Erick Lima");
    const rota = `/administracao/${p.id}/senha/`;
    const antes = (await conta("erick")).password;
    const tela = await admin.get(rota);
    assert.equal(tela.status, 200);
    assert.match(tela.texto, /name="senha"/);
    assert.doesNotMatch(tela.texto, /name="atual"/);
    assert.equal((await conta("erick")).password, antes, "abrir o formulario nao altera a senha");

    for (const [senha, repetir, erro] of [
      ["123", "123", /muito curta/],
      ["Nova-Chave-Do-Time-2026", "Outra-Chave-Do-Time-2026", /As duas não conferem/],
      ["erick-erick-2026!", "erick-erick-2026!", /parecida/],
    ]) {
      const r = await admin.post(rota, { senha, repetir });
      assert.equal(r.status, 200);
      assert.match(r.texto, erro);
      assert.equal((await conta("erick")).password, antes);
    }
    const nova = "Nova-Chave-Do-Time-2026";
    assert.equal((await admin.post(rota, { senha: nova, repetir: nova }, { comCsrf: false })).status, 403);
    assert.equal((await conta("erick")).password, antes);

    // O corpo nao pode desviar a redefinicao para uma conta protegida.
    const donoAntes = (await conta("dono")).password;
    const r = await admin.post(rota, { senha: nova, repetir: nova, usuario_id: donoId, conta: donoId });
    assert.equal(r.status, 302);
    assert.equal(r.local, "/administracao/");
    assert.ok(await conferirSenha(nova, (await conta("erick")).password));
    assert.equal((await conta("erick")).senha_provisoria, 0);
    assert.equal((await conta("dono")).password, donoAntes);
    assert.equal((await erick.get("/contas/perfil/")).status, 302);
    assert.equal((await outro.get("/contas/perfil/")).status, 302);
    assert.equal((await admin.get("/administracao/")).status, 200, "a sessao do administrador continua");
    await erick.get("/contas/entrar/");
    assert.match((await erick.post("/contas/entrar/direto/", { conta: p.usuario_id })).local, /^\/contas\/entrar\//);
    assert.equal((await app.navegador().entrar("erick", "Segredo-Definitivo-2026!")).status, 200);
    const novaSessao = app.navegador();
    assert.equal((await novaSessao.entrar("erick", nova)).status, 302);
    assert.equal((await novaSessao.get("/contas/perfil/")).status, 200);
  });

  test("editor e leitor nao podem redefinir senhas por GET ou POST", async () => {
    const p = await pessoa("Erick Lima");
    const antes = (await conta("erick")).password;
    for (const [login, grupo] of [["editor-senha", "Marketing"], ["leitor-senha", "Diretoria"]]) {
      await app.criarConta(login, grupo);
      const nav = app.navegador();
      await nav.entrar(login);
      assert.equal((await nav.get(`/administracao/${p.id}/senha/`)).status, 403);
      assert.equal((await nav.post(`/administracao/${p.id}/senha/`, { senha: "Chave-Invalida-2026!", repetir: "Chave-Invalida-2026!" })).status, 403);
    }
    assert.equal((await conta("erick")).password, antes);
  });

  test("administrador redefine a senha de outro administrador, mas a propria exige senha atual", async () => {
    await app.criarConta("admin-colega", "Administracao", { pessoa: "Admin Colega" });
    const colega = await pessoa("Admin Colega");
    const nova = "Outra-Chave-Recuperada-2026!";
    await admin.get(`/administracao/${colega.id}/senha/`);
    assert.equal((await admin.post(`/administracao/${colega.id}/senha/`, { senha: nova, repetir: nova })).status, 302);
    assert.equal((await app.navegador().entrar("admin-colega", nova)).status, 302);

    const eu = await pessoa("Admin da Silva");
    const antes = (await conta("admin")).password;
    assert.equal((await admin.get(`/administracao/${eu.id}/senha/`)).local, "/contas/senha/");
    const propria = await admin.post(`/administracao/${eu.id}/senha/`, { senha: nova, repetir: nova });
    assert.equal(propria.status, 303);
    assert.equal(propria.local, "/contas/senha/");
    assert.equal((await conta("admin")).password, antes);
  });

  test("bloquear derruba na hora e liberar devolve o acesso", async () => {
    const p = await pessoa("Erick Lima");
    const erick = app.navegador();
    await erick.entrar("erick", "Nova-Chave-Do-Time-2026");
    assert.equal((await erick.get("/contas/perfil/")).status, 200);

    await admin.get("/administracao/");
    await admin.post(`/administracao/${p.id}/acesso/`);
    assert.equal((await conta("erick")).is_active, 0);
    assert.equal((await erick.get("/contas/perfil/")).status, 302, "bloqueada: cai na hora, sem esperar a sessao acabar");
    assert.match((await admin.get("/administracao/")).texto, /bloqueada/);

    await admin.post(`/administracao/${p.id}/acesso/`);
    assert.equal((await app.navegador().entrar("erick", "Nova-Chave-Do-Time-2026")).status, 302);
  });

  test("ninguem bloqueia a propria conta, e o botao nem aparece", async () => {
    const eu = await pessoa("Admin da Silva");
    const t = (await admin.get("/administracao/")).texto;
    assert.ok(!t.includes(`/administracao/${eu.id}/acesso/`), "sem botao de bloquear na propria linha");
    assert.equal((await admin.post(`/administracao/${eu.id}/acesso/`)).status, 403);
    assert.equal((await conta("admin")).is_active, 1);
  });

  test("pessoa sem conta: trocar senha e bloquear dao 404", async () => {
    const freela = await pessoa("Freela");
    assert.equal((await admin.get(`/administracao/${freela.id}/senha/`)).status, 404);
    assert.equal((await admin.post(`/administracao/${freela.id}/acesso/`)).status, 404);
  });
});

// REGRESSAO: um administrador comum trocava a senha do superusuario e assumia a
// conta de socorro (o painel antigo so barrava "bloquear a propria conta").
describe("REGRESSAO: so superusuario mexe na conta de superusuario", () => {
  test("administrador comum e barrado em todas as telas sobre a conta do superusuario", async () => {
    const p = await pessoa("Dono do Painel");
    const antes = (await conta("dono")).password;

    for (const caminho of [`/administracao/${p.id}/editar/`, `/administracao/${p.id}/senha/`]) {
      assert.equal((await admin.get(caminho)).status, 403, `GET ${caminho}`);
    }
    await admin.get("/administracao/");
    assert.equal(
      (await admin.post(`/administracao/${p.id}/senha/`, { senha: "Tomei-A-Conta-Do-Painel-2026", repetir: "Tomei-A-Conta-Do-Painel-2026" })).status, 403,
    );
    assert.equal((await admin.post(`/administracao/${p.id}/editar/`, { nome: "Dono do Painel", usuario: "dono", nivel: "Diretoria", ativo: "on" })).status, 403);
    assert.equal((await admin.post(`/administracao/${p.id}/acesso/`)).status, 403);

    const depois = await conta("dono");
    assert.equal(depois.password, antes, "a senha nao mudou");
    assert.equal(depois.is_active, 1);
    assert.equal(depois.is_superuser, 1);
    assert.deepEqual(await gruposDe("dono"), []);
    assert.equal((await app.navegador().entrar("dono", "Tomei-A-Conta-Do-Painel-2026")).status, 200, "e a senha nova nao entra");
  });

  test("na lista, a linha do superusuario nao oferece botoes para o administrador", async () => {
    const p = await pessoa("Dono do Painel");
    const t = (await admin.get("/administracao/")).texto;
    assert.ok(!t.includes(`/administracao/${p.id}/`));
    assert.match(t, /conta de socorro/);
  });

  test("o superusuario mexe normalmente, inclusive na propria — e continua superusuario", async () => {
    const p = await pessoa("Dono do Painel");
    assert.equal((await dono.get(`/administracao/${p.id}/editar/`)).status, 200);
    await dono.post(`/administracao/${p.id}/editar/`, { nome: "Dono do Painel", area: "Diretoria", usuario: "dono", nivel: "Administracao", ativo: "on" });
    const c = await conta("dono");
    assert.equal(c.is_superuser, 1, "editar nunca mexe em is_superuser");
    assert.equal((await pessoa("Dono do Painel")).area, "Diretoria");

    const erick = await pessoa("Erick Lima");
    assert.equal((await dono.post(`/administracao/${erick.id}/senha/`, { senha: "Chave-Trocada-Pelo-Dono-1", repetir: "Chave-Trocada-Pelo-Dono-1" })).status, 302);
    assert.equal((await dono.get(`/administracao/${p.id}/senha/`)).local, "/contas/senha/");
    void donoId;
  });

  test("superusuario redefine a senha de outro superusuario", async () => {
    await app.criarConta("socorro-dois", null, { superusuario: true, pessoa: "Socorro Dois" });
    const p = await pessoa("Socorro Dois");
    const rota = `/administracao/${p.id}/senha/`;
    assert.equal((await dono.get(rota)).status, 200);
    const nova = "Chave-Alternativa-Forte-2026!";
    assert.equal((await dono.post(rota, { senha: nova, repetir: nova })).status, 302);
    assert.equal((await conta("socorro-dois")).is_superuser, 1);
    assert.ok(await conferirSenha(nova, (await conta("socorro-dois")).password));
  });
});

describe("a propria senha", () => {
  test("pede a atual, recusa fraca, e derruba as OUTRAS sessoes (nao a que esta em uso)", async () => {
    await app.criarConta("maria", "Marketing");
    const a = app.navegador();
    const b = app.navegador();
    await a.entrar("maria");
    await b.entrar("maria");

    assert.equal((await a.get("/contas/sessoes/")).status, 200);
    const errada = await a.post("/contas/senha/", { atual: "nao-e-esta", nova: "Nova-Senha-2026-x", repetir: "Nova-Senha-2026-x" });
    assert.match(errada.texto, /A senha atual não confere/);
    const fraca = await a.post("/contas/senha/", { atual: SENHA, nova: "123", repetir: "123" });
    assert.match(html(fraca.texto), /muito curta/);
    const igual = await a.post("/contas/senha/", { atual: SENHA, nova: "maria-maria-9", repetir: "maria-maria-9" });
    assert.match(html(igual.texto), /parecida/);

    assert.equal((await a.post("/contas/senha/", { atual: SENHA, nova: "Nova-Senha-2026-x", repetir: "Nova-Senha-2026-x" })).status, 303);
    assert.equal((await a.get("/contas/perfil/")).status, 200, "a sessao em uso continua");
    assert.equal((await b.get("/contas/perfil/")).status, 302, "a outra aba/computador caiu");
    assert.equal((await app.navegador().entrar("maria", "Nova-Senha-2026-x")).status, 302);
  });

  test("precisa estar logado", async () => {
    assert.equal((await app.navegador().get("/contas/senha/")).status, 302);
  });
});

describe("o proprio nome de usuario", () => {
  test("troca so com a senha, recusa nome ocupado ou invalido, e a senha continua a mesma", async () => {
    await app.criarConta("renata", "Diretoria");
    const a = app.navegador();
    await a.entrar("renata");

    await a.get("/contas/usuario/");
    const errada = await a.post("/contas/usuario/", { novo: "renata.lima", atual: "nao-e-esta" });
    assert.match(errada.texto, /A senha não confere/);
    const ocupado = await a.post("/contas/usuario/", { novo: "ADMIN", atual: SENHA });
    assert.match(ocupado.texto, /Já existe uma conta com este usuário/);
    const espaco = await a.post("/contas/usuario/", { novo: "renata lima", atual: SENHA });
    assert.match(espaco.texto, /sem espaço/);
    assert.ok(await conta("renata"), "nada mudou enquanto havia erro");

    assert.equal((await a.post("/contas/usuario/", { novo: "renata.lima", atual: SENHA })).status, 302);
    assert.equal(await conta("renata"), undefined);
    assert.equal((await a.get("/contas/perfil/")).status, 200, "a sessao em uso continua");
    assert.equal((await app.navegador().entrar("renata.lima")).status, 302, "entra com o nome novo e a mesma senha");
    assert.equal((await app.navegador().entrar("renata")).status, 200, "o nome antigo nao entra mais");
  });

  test("precisa estar logado", async () => {
    assert.equal((await app.navegador().get("/contas/usuario/")).status, 302);
    assert.equal((await app.navegador().post("/contas/usuario/", { novo: "x-y-z", atual: SENHA }, { comCsrf: false })).status, 403);
  });
});

test("o hash e o dominio mexem juntos: criar conta sem senha nao deixa entrar", async () => {
  const id = await contas.criarUsuario(app.banco, { username: "sem-senha", grupo: "Marketing" });
  assert.ok(id);
  assert.equal((await app.navegador().entrar("sem-senha", "")).status, 200);
  assert.equal((await app.navegador().entrar("sem-senha", "!sem-senha")).status, 200);
});
