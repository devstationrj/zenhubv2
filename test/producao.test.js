// O modo producao (DEBUG=False): o que muda, e o que impede de subir errado.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import path from "node:path";
import {randomBytes} from "node:crypto";
import {request} from "node:http";

import { montarConfig } from "../backend/config.js";
import { SENHA, subir } from "./apoio-web.js";

const CHAVE_BOA = "k".repeat(24) + "-uma-chave-de-producao-de-verdade-9x";

describe("configuracao", () => {
  test("em producao, chave ausente, curta ou de exemplo impede de subir", () => {
    for (const chave of [undefined, "", "curta", "troque-esta-chave-antes-de-subir", "chave-insegura-so-para-desenvolvimento-mesmo-comprida-x", "changeme".repeat(6)]) {
      assert.throws(() => montarConfig({ DEBUG: "False", SECRET_KEY: chave }), /SECRET_KEY/, String(chave));
    }
    assert.throws(() => montarConfig({}), /SECRET_KEY/, "sem DEBUG conta como producao: o padrao e o seguro");
    assert.doesNotThrow(() => montarConfig({ DEBUG: "False", SECRET_KEY: CHAVE_BOA }));
  });

  test("09.9: produção rejeita host universal e reutilização de chaves", () => {
    const a=randomBytes(32).toString("base64url"),b=randomBytes(32).toString("base64url"),c=randomBytes(32).toString("base64url");
    const env={DEBUG:"False",SECRET_KEY:a,ALLOWED_HOSTS:"portal.zen.test"};
    const google={GOOGLE_AGENDA_ENABLED:"1",GOOGLE_AGENDA_CLIENT_ID:"cliente123456.apps.googleusercontent.com",GOOGLE_AGENDA_CLIENT_SECRET:"fixture",GOOGLE_AGENDA_REDIRECT_URI:"https://portal.zen.test/contas/perfil/google-agenda/callback/"};
    assert.throws(()=>montarConfig({...env,ALLOWED_HOSTS:"portal.zen.test,*"}),/ALLOWED_HOSTS/);
    assert.throws(()=>montarConfig({...env,MFA_KEY:a}),/independentes/);
    assert.throws(()=>montarConfig({...env,...google,GOOGLE_AGENDA_TOKEN_KEY:a}),/independentes/);
    assert.throws(()=>montarConfig({...env,...google,MFA_KEY:b,GOOGLE_AGENDA_TOKEN_KEY:b}),/independentes/);
    assert.throws(()=>montarConfig({...env,...google,GOOGLE_AGENDA_TOKEN_KEY:b,MEET_FILE_KEYS_JSON:JSON.stringify({v1:b}),MEET_FILE_ACTIVE_KEY:"v1"}),/independentes/);
    assert.doesNotThrow(()=>montarConfig({...env,...google,MFA_KEY:b,GOOGLE_AGENDA_TOKEN_KEY:c}));
    assert.doesNotThrow(()=>montarConfig({DEBUG:"True",ALLOWED_HOSTS:"*"}));
  });

  test("MEDIA_ROOT troca a pasta das artes; vazio cai em media/ do projeto", () => {
    assert.match(montarConfig({ DEBUG: "True" }).pastaMidia, /[\\/]media$/);
    assert.match(montarConfig({ DEBUG: "True", MEDIA_ROOT: "" }).pastaMidia, /[\\/]media$/);
    assert.equal(montarConfig({ DEBUG: "True", MEDIA_ROOT: "/var/data/media" }).pastaMidia, path.resolve("/var/data/media"));
  });

  test("em desenvolvimento a chave e opcional (ha uma so para desenvolvimento)", () => {
    const c = montarConfig({ DEBUG: "True" });
    assert.equal(c.producao, false);
    assert.ok(c.segredo.length > 0);
  });

  // O Blueprint chegou a preencher ALLOWED_HOSTS com o nome da rede privada do Render,
  // sem .onrender.com, e o painel recusou todo acesso. O endereco publico vem pronto em
  // RENDER_EXTERNAL_HOSTNAME e entra sozinho, somado ao que estiver em ALLOWED_HOSTS.
  test("aceita sozinho o endereco publico que o Render define", () => {
    const so = montarConfig({ DEBUG: "True", RENDER_EXTERNAL_HOSTNAME: "Central-1xxk.onrender.com" });
    assert.ok(so.hostsPermitidos.includes("central-1xxk.onrender.com"));

    const comDominio = montarConfig({
      DEBUG: "True", ALLOWED_HOSTS: "central.exemplo.com.br", RENDER_EXTERNAL_HOSTNAME: "central-1xxk.onrender.com",
    });
    assert.deepEqual(comDominio.hostsPermitidos, ["central.exemplo.com.br", "central-1xxk.onrender.com"]);

    const repetido = montarConfig({
      DEBUG: "True", ALLOWED_HOSTS: "central-1xxk.onrender.com", RENDER_EXTERNAL_HOSTNAME: "central-1xxk.onrender.com",
    });
    assert.deepEqual(repetido.hostsPermitidos, ["central-1xxk.onrender.com"]);
  });

  test("le DEBUG, ALLOWED_HOSTS e PORT como o .env de antes escrevia", () => {
    assert.equal(montarConfig({ DEBUG: "true" }).debug, true);
    assert.equal(montarConfig({ DEBUG: "1" }).debug, true);
    assert.equal(montarConfig({ DEBUG: "False", SECRET_KEY: CHAVE_BOA }).debug, false);
    assert.deepEqual(montarConfig({ DEBUG: "True", ALLOWED_HOSTS: "a.com, B.com ,,c.com" }).hostsPermitidos, ["a.com", "b.com", "c.com"]);
    assert.deepEqual(montarConfig({ DEBUG: "True" }).hostsPermitidos, ["127.0.0.1", "localhost"]);
    // ALLOWED_HOSTS vazio (campo do painel do Render sem valor) vale o padrao, nao "nenhum".
    assert.deepEqual(montarConfig({ DEBUG: "True", ALLOWED_HOSTS: "" }).hostsPermitidos, ["127.0.0.1", "localhost"]);
    assert.equal(montarConfig({ DEBUG: "True" }).porta, 8000);
    assert.equal(montarConfig({ DEBUG: "True", PORT: "0" }).porta, 0);
    assert.equal(montarConfig({ DEBUG: "True", PORT: "9000" }).porta, 9000);
  });
});

describe("servidor em producao (atras do nginx)", () => {
  let app;
  before(async () => {
    const config = montarConfig({
      DEBUG: "False", SECRET_KEY: CHAVE_BOA, PORT: "0", HOST: "127.0.0.1", ALLOWED_HOSTS: "127.0.0.1,painel.zen.com.br",
    });
    app = await subir({ config });
    await app.criarConta("editor", "Marketing");
  });
  after(() => app.encerrar());

  const HTTPS = { "x-forwarded-proto": "https" };

  test("o health check da hospedagem responde por HTTP, com qualquer Host, sem redirecionar", async () => {
    const r = await app.navegador().get("/saude/", { cabecalhos: { host: "10.0.0.7:10000" } });
    assert.equal(r.status, 200);
    assert.equal(r.texto, "ok");
    assert.equal(r.cabecalhos.get("cache-control"), "no-store");
  });

  test("quem chega por HTTP e mandado para HTTPS", async () => {
    const r = await app.navegador().get("/contas/entrar/");
    assert.equal(r.status, 301);
    assert.match(r.local, /^https:\/\//);
  });

  test("por HTTPS (o nginx avisa) abre, com HSTS e demais cabecalhos", async () => {
    const r = await app.navegador().get("/contas/entrar/", { cabecalhos: HTTPS });
    assert.equal(r.status, 200);
    assert.match(r.cabecalhos.get("strict-transport-security"), /max-age=31536000; includeSubDomains/);
    assert.ok(!/preload/.test(r.cabecalhos.get("strict-transport-security")), "preload e compromisso de anos: nao entra sozinho");
    assert.match(r.cabecalhos.get("content-security-policy"), /script-src 'self'/);
  });

  test("o cookie de sessao e __Host-, Secure, HttpOnly e SameSite", async () => {
    const n = app.navegador();
    const r = await n.get("/contas/entrar/", { cabecalhos: HTTPS });
    const cookie = r.cabecalhos.getSetCookie().find((c) => c.startsWith("__Host-sessao="));
    assert.ok(cookie, "o nome com __Host-");
    assert.match(cookie, /; Secure/);
    assert.match(cookie, /; HttpOnly/);
    assert.match(cookie, /; SameSite=Lax/);
    assert.match(cookie, /; Path=\//);
    assert.ok(!/Domain=/i.test(cookie), "__Host- proibe Domain");
  });

  test("entrar e usar o painel funciona por HTTPS", async () => {
    const n = app.navegador();
    await n.get("/contas/entrar/", { cabecalhos: HTTPS });
    const r = await n.post("/contas/entrar/", { username: "editor", password: SENHA }, { cabecalhos: HTTPS });
    assert.equal(r.status, 302);
    assert.equal((await n.get("/", { cabecalhos: HTTPS })).status, 200);
  });

  test("erro inesperado mostra mensagem calma, sem trilha de erro nem caminho de arquivo", async () => {
    const n = app.navegador();
    await n.get("/contas/entrar/", { cabecalhos: HTTPS });
    await n.post("/contas/entrar/", { username: "editor", password: SENHA }, { cabecalhos: HTTPS });
    await n.get("/", { cabecalhos: HTTPS });
    const original = app.banco.consultar.bind(app.banco);
    app.banco.consultar = async (sql, ...resto) => {
      if (sql.includes("core_projeto")) throw new Error("falha interna com /caminho/secreto/no/servidor");
      return original(sql, ...resto);
    };
    try {
      const r = await n.get("/projetos/", { cabecalhos: HTTPS });
      assert.equal(r.status, 500);
      assert.match(r.texto, /Algo deu errado/);
      assert.ok(!r.texto.includes("caminho/secreto"), "o detalhe fica no log, nao na tela");
      assert.ok(!/at .*\.js/.test(r.texto), "sem stack trace");
      const bloco = await n.get("/projetos/?parcial=principal", { cabecalhos: HTTPS });
      assert.equal(bloco.status, 500);
      assert.deepEqual(JSON.parse(bloco.texto), { ok: false, erro: "Erro interno." });
    } finally {
      app.banco.consultar = original;
    }
  });
});


test("10.04: configuração de origem fixa e integrações restritas ao domínio oficial",()=>{
 const base={DEBUG:"False",SECRET_KEY:CHAVE_BOA,ALLOWED_HOSTS:"portal.zen.test",ZEN_PUBLIC_ORIGIN:"https://portal.zen.test"};
 assert.equal(montarConfig(base).publicOrigin,"https://portal.zen.test");
 assert.equal(montarConfig(base).appleAgendaOrigem,"https://portal.zen.test");
 for(const origem of ["http://portal.zen.test","https://portal.zen.test:444","https://portal.zen.test:443","https://portal.zen.test/a","https://portal.zen.test?x=1","https://portal.zen.test/#x","https://user:pass@portal.zen.test","https://fora.zen.test","https://portal.zen.test."])assert.throws(()=>montarConfig({...base,ZEN_PUBLIC_ORIGIN:origem}),/ZEN_PUBLIC_ORIGIN/);
 assert.throws(()=>montarConfig({...base,DEBUG:"True"}),/DEBUG/);
 assert.throws(()=>montarConfig({...base,APPLE_AGENDA_ORIGIN:"https://hml.zen.test",ALLOWED_HOSTS:"portal.zen.test,hml.zen.test"}),/Apple Agenda/);
 assert.equal(montarConfig({...base,APPLE_AGENDA_ENABLED:"0"}).appleAgendaOrigem,null);
 const g={GOOGLE_AGENDA_ENABLED:"1",GOOGLE_AGENDA_CLIENT_ID:"cliente123456.apps.googleusercontent.com",GOOGLE_AGENDA_CLIENT_SECRET:"fixture",GOOGLE_AGENDA_TOKEN_KEY:randomBytes(32).toString("base64url")};
 assert.throws(()=>montarConfig({...base,...g}),/Google Agenda/);
 assert.throws(()=>montarConfig({...base,...g,GOOGLE_AGENDA_REDIRECT_URI:"https://hml.zen.test/contas/perfil/google-agenda/callback/"}),/Google Agenda/);
 assert.ok(montarConfig({...base,...g,GOOGLE_AGENDA_REDIRECT_URI:"https://portal.zen.test/contas/perfil/google-agenda/callback/"}).googleAgenda);
});
// fetch/Undici pode sobrescrever Host pelo host de conexão. Para testar a
// fronteira HTTP, usar node:http e manter o destino físico em loopback.
function pedidoComHost(base,caminho,{metodo="GET",headers={},corpo=""}={}){
 return new Promise((resolve,reject)=>{
  const req=request(new URL(base),{path:caminho,method:metodo,headers:{...headers,...(corpo?{"content-type":"application/x-www-form-urlencoded","content-length":Buffer.byteLength(corpo)}:{})}},res=>{
   const partes=[];res.on("data",chunk=>partes.push(chunk));res.on("error",reject);
   res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,texto:Buffer.concat(partes).toString("utf8")}));
  });
  req.setTimeout(10000,()=>req.destroy(Error("Timeout de teste HTTP")));
  req.on("error",reject);req.end(corpo);
 });
}
test("10.04: origem oficial, alias, forwarded host, HTTPS e cookie isolado",async t=>{
 const config=montarConfig({DEBUG:"False",SECRET_KEY:CHAVE_BOA,PORT:"0",HOST:"127.0.0.1",ALLOWED_HOSTS:"portal.zen.test,alias.zen.test",ZEN_PUBLIC_ORIGIN:"https://portal.zen.test"});
 const s=await subir({config});t.after(()=>s.encerrar());
 const oficial={host:"portal.zen.test"},https={...oficial,"x-forwarded-proto":"https"};
 const pedir=(caminho,headers,extra={})=>pedidoComHost(s.base,caminho,{headers,...extra});
 const http=await pedir("/contas/entrar/?next=%2F",oficial);
 assert.equal(http.status,301,http.texto);assert.equal(http.headers.location,"https://portal.zen.test/contas/entrar/?next=%2F");
 const login=await pedir("/contas/entrar/",https);
 assert.equal(login.status,200);assert.match(login.headers["strict-transport-security"],/max-age=31536000/);
 assert.ok(login.headers["set-cookie"].some(c=>c.startsWith("__Host-sessao=")&&c.includes("Secure")&&!/Domain=/i.test(c)));
 for(const headers of [{...https,host:"alias.zen.test"},{...https,host:"portal.zen.test:444"},{...https,"x-forwarded-host":"alias.zen.test"},{...https,"x-forwarded-host":"portal.zen.test,evil.test"}]){
  const r=await pedir("/contas/entrar/",headers);assert.equal(r.status,421,r.texto);assert.equal(r.headers.location,undefined);assert.equal(r.headers["set-cookie"],undefined);
 }
 assert.equal((await pedir("/contas/entrar/",{...https,host:"evil.test"})).status,400);
 const post=await pedir("/contas/entrar/",oficial,{metodo:"POST",corpo:"username=fixture&password=fixture"});
 assert.equal(post.status,400);assert.equal(post.headers.location,undefined);assert.equal(post.headers["set-cookie"],undefined);
 assert.equal((await pedir("/saude/",{host:"10.0.0.7:10000"})).status,200);
 const porta=await pedir("/contas/entrar/",{...https,host:"portal.zen.test:443","x-forwarded-host":"portal.zen.test"});
 assert.equal(porta.status,200);
 const hostHttp=await pedir("/contas/entrar/",{host:"portal.zen.test:80"});
 assert.equal(hostHttp.status,301);assert.equal(hostHttp.headers.location,"https://portal.zen.test/contas/entrar/");
 const caminhoDuplo=await pedir("//evil.test/",oficial);
 assert.equal(caminhoDuplo.status,400);assert.equal(caminhoDuplo.headers.location,undefined);
});
