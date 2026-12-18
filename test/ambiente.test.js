import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import { BancoSqlite } from "../backend/banco/sqlite.js";
import { montarConfig } from "../backend/config.js";
import { validarAmbiente, verificarBancoProducao, verificarBancoSemDemo } from "../backend/ambiente.js";
const prod={MFA_KEY:randomBytes(32).toString("base64url"),MFA_PILOTO:"1",ZEN_AMBIENTE:"prod",DEBUG:"False",SECRET_KEY:"s".repeat(48),DATABASE_URL:"postgres://corporativo_user:fixture@pg-corporativo/central",ZEN_PROD_DB_HOST:"pg-corporativo",ZEN_PROD_DB_NAME:"central",ZEN_PROD_DB_USER:"corporativo_user",MEDIA_ROOT:"/var/data/media",ZEN_PUBLIC_ORIGIN:"https://portal.zen.example",ALLOWED_HOSTS:"portal.zen.example"};
const validar=(env,op)=>validarAmbiente(env,montarConfig(env),op);
test("10.01: DEV/HML/PROD independentes de DEBUG e entradas incompatíveis",()=>{
 assert.equal(validar({DEBUG:"True"}),"dev");
 assert.equal(validar({ZEN_AMBIENTE:"dev",DEBUG:"True",DATABASE_URL:"postgres://dev_user:fixture@localhost/central_dev"}),"dev");
 assert.throws(()=>validar({DEBUG:"True",DATABASE_URL:prod.DATABASE_URL}),/DEV/);
 assert.throws(()=>validar({DEBUG:"True",HOST:"0.0.0.0"}),/DEV/);
 assert.throws(()=>validar({DEBUG:"True",RENDER:"true"}),/DEV/);
 assert.equal(validar(prod),"prod");
 assert.throws(()=>validar({...prod,ZEN_AMBIENTE:""}),/ZEN_AMBIENTE/);
 assert.throws(()=>validar({...prod,DEBUG:"True"}),/ZEN_PUBLIC_ORIGIN exige DEBUG=False/);
 assert.throws(()=>validar({...prod,DEBUG:"True",ZEN_PUBLIC_ORIGIN:""}),/PROD exige DEBUG=False/);
 assert.throws(()=>validar({...prod,ZEN_AMBIENTE:"hml"}),/HML/);
 assert.throws(()=>validar({...prod,ZEN_AMBIENTE:"errado"}),/ZEN_AMBIENTE/);
 assert.throws(()=>validar({...prod,ZEN_HOMOLOGACAO:"1"}),/homologação/);
 assert.throws(()=>validarAmbiente({RENDER:"true",ZEN_HOMOLOGACAO:"1"},null,{entrada:"hml"}),/release limpa/);
 assert.throws(()=>validarAmbiente({RENDER:"true",ZEN_HOMOLOGACAO:"1",ZEN_AMBIENTE:"prod"},null,{entrada:"hml"}),/homologação/);
 assert.throws(()=>validarAmbiente({},null,{entrada:"demo"}),/release limpa/);
 assert.throws(()=>validar({DEBUG:"True"},{entrada:"cli",comando:"popular-inicial"}),/Carga inicial/);
 assert.throws(()=>validarAmbiente({ZEN_AMBIENTE:"prod"},null,{entrada:"demo"}),/DEV/);
});
test("10.01: PROD falha antes de conexão se destino, mídia ou credenciais divergem",()=>{
 for(const patch of [
  {DATABASE_URL:""},{DATABASE_URL:"sqlite:///demo-render.sqlite3"},
  {DATABASE_URL:"postgres://corporativo_user:fixture@outro/central"},
  {DATABASE_URL:"postgres://corporativo_user:fixture@pg-corporativo:5433/central"},
  {DATABASE_URL:prod.DATABASE_URL+"?host=outro"},
  {DATABASE_URL:"postgres://central_zen_demo_db_user:fixture@dpg-dc4q81tg1s2s73fds6m0-a/central_zen_demo_db",ZEN_PROD_DB_HOST:"dpg-dc4q81tg1s2s73fds6m0-a",ZEN_PROD_DB_NAME:"central_zen_demo_db",ZEN_PROD_DB_USER:"central_zen_demo_db_user"},
  {ZEN_PROD_DB_HOST:""},{MEDIA_ROOT:""},{MEDIA_ROOT:"media"},{MEDIA_ROOT:"/var/data/media-demo-render"},
  {DEMO_PASSWORD:"fixture"},{RENDER_EXTERNAL_HOSTNAME:"central-zen-ux-ui.onrender.com"}
 ])assert.throws(()=>validar({...prod,...patch}));
 assert.throws(()=>validar(prod,{entrada:"cli",comando:"popular-inicial"}),/Carga inicial/);
 assert.equal(validar(prod,{entrada:"cli",comando:"migrar"}),"prod");
});
test("10.01: verificação somente leitura bloqueia marcas e contas demo antes de migrar",async()=>{
 const fake=(marca,contas)=>({dialeto:"postgres",um:async(sql)=>sql.startsWith("SELECT to_regclass")?{contas:"auth_user",configuracao:"core_configuracao"}:marca,consultar:async()=>contas});
 await assert.rejects(verificarBancoProducao(fake({chave:"demo_render_seed_v1"},[])),/marcador/);
 await assert.rejects(verificarBancoProducao(fake(null,[{username:"demo.admin",email:""}])),/contas/);
 await assert.rejects(verificarBancoProducao(fake(null,[{username:"pessoa",email:"pessoa@example.invalid"}])),/contas/);
 await verificarBancoProducao(fake(null,[{username:"colaborador",email:""}]));
 await verificarBancoProducao({dialeto:"postgres",um:async()=>({contas:null,configuracao:null})});
 await assert.rejects(verificarBancoProducao({dialeto:"sqlite"}),/PostgreSQL/);
});


test("10.04: PROD exige domínio oficial sem aliases e separado de HML",()=>{
 assert.throws(()=>validar({...prod,ZEN_PUBLIC_ORIGIN:""}),/ZEN_PUBLIC_ORIGIN/);
 assert.throws(()=>validar({...prod,ZEN_PUBLIC_ORIGIN:"https://hml.zen.example",ALLOWED_HOSTS:"hml.zen.example"}),/homologação/);
 assert.throws(()=>validar({...prod,ALLOWED_HOSTS:"portal.zen.example,.zen.example"}),/aliases/);
 assert.equal(validar({...prod,RENDER_EXTERNAL_HOSTNAME:"zenhub-prod.onrender.com"}),"prod");
});


test("10.06: PROD exige chave 2FA válida e cadastro habilitado",()=>{
 assert.throws(()=>validar({...prod,MFA_KEY:""}),/MFA_KEY/);
 assert.throws(()=>validar({...prod,MFA_PILOTO:"0"}),/MFA_PILOTO/);
 assert.throws(()=>validar({...prod,MFA_KEY:Buffer.alloc(32,1).toString("base64url")}),/MFA_KEY/);
 assert.equal(validar(prod),"prod");
});

test("Release limpa: inspeção SQLite preserva banco e impede conteúdo demo antes de migrar",async()=>{
 const b=new BancoSqlite(":memory:");
 try{
  await verificarBancoSemDemo(b);
  await b.executarDdl(["CREATE TABLE core_configuracao (chave TEXT PRIMARY KEY)","CREATE TABLE auth_user (username TEXT,email TEXT)"]);
  await b.executar("INSERT INTO auth_user VALUES (?,?)",["colaborador","colaborador@empresa.example"]);
  await verificarBancoSemDemo(b);
  await b.executar("INSERT INTO core_configuracao VALUES (?)",["demo_render_seed_v1"]);
  await assert.rejects(verificarBancoSemDemo(b),/marcador/);
  assert.equal((await b.um("SELECT COUNT(*) AS n FROM auth_user")).n,1);
  await b.executar("DELETE FROM core_configuracao");
  await b.executar("INSERT INTO auth_user VALUES (?,?)",["demo.admin",""]);
  await assert.rejects(verificarBancoSemDemo(b),/contas/);
  assert.equal((await b.um("SELECT COUNT(*) AS n FROM auth_user")).n,2);
 }finally{await b.fechar();}
});

// Homologação no mesmo servidor, num subdomínio com hml (18/12/2026; scripts/instalar-hml.sh).
test("HML: aceita só o que é dela (endereço, banco e pasta com hml) e nada da produção",()=>{
 const hml={ZEN_AMBIENTE:"hml",DEBUG:"False",SECRET_KEY:"h".repeat(48),ZEN_PUBLIC_ORIGIN:"https://hml.zen.example",ALLOWED_HOSTS:"hml.zen.example",DATABASE_URL:"postgres://central_hml:fixture@127.0.0.1:5432/central_hml",MEDIA_ROOT:"/var/lib/central-hml/media"};
 assert.equal(validar(hml),"hml");
 assert.equal(validar(hml,{entrada:"cli",comando:"migrar"}),"hml");
 assert.equal(validar({...hml,ZEN_PUBLIC_ORIGIN:"https://central-hml.zen.example",ALLOWED_HOSTS:"central-hml.zen.example"}),"hml");
 for(const [patch,erro] of [
  [{DEBUG:"True"},/DEBUG/],
  [{ZEN_PUBLIC_ORIGIN:"",ALLOWED_HOSTS:"hml.zen.example"},/ZEN_PUBLIC_ORIGIN/],
  [{ZEN_PUBLIC_ORIGIN:"https://central.zen.example",ALLOWED_HOSTS:"central.zen.example"},/hml no endereço/],
  [{ZEN_PUBLIC_ORIGIN:"https://html.zen.example",ALLOWED_HOSTS:"html.zen.example"},/hml no endereço/],
  [{ALLOWED_HOSTS:"hml.zen.example,central.zen.example"},/ALLOWED_HOSTS/],
  [{DATABASE_URL:"postgres://central:fixture@127.0.0.1:5432/central"},/hml no nome/],
  [{DATABASE_URL:"postgres://central:fixture@127.0.0.1:5432/central_hml"},/hml no nome/],
  [{DATABASE_URL:"sqlite:///hml.sqlite3"},/PostgreSQL/],
  [{ZEN_PROD_DB_HOST:"127.0.0.1",ZEN_PROD_DB_NAME:"central",ZEN_PROD_DB_USER:"central"},/PROD/],
  [{MEDIA_ROOT:""},/MEDIA_ROOT/],
  [{MEDIA_ROOT:"/var/data/media"},/MEDIA_ROOT/],
  [{MEDIA_ROOT:"media-hml"},/MEDIA_ROOT/],
  [{DEMO_PASSWORD:"fixture"},/demonstração/],
  [{ZEN_HOMOLOGACAO:"1"},/homologação/],
 ])assert.throws(()=>validar({...hml,...patch}),erro,JSON.stringify(patch));
 // A entrada antiga (servidor-homologacao.js, demonstração no Render) continua bloqueada.
 assert.throws(()=>validarAmbiente(hml,montarConfig(hml),{entrada:"hml"}),/release limpa/);
 // E a produção continua recusando o endereço da homologação.
 assert.throws(()=>validar({...prod,ZEN_PUBLIC_ORIGIN:"https://hml.zen.example",ALLOWED_HOSTS:"hml.zen.example"}),/homologação/);
});
