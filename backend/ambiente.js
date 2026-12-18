// Identidade operacional independente do DEBUG (segurança HTTP).
// Verificações antes de conexão e de qualquer migração, sem imprimir segredos.
import path from "node:path";
const local=new Set(["localhost","127.0.0.1","[::1]","::1"]);
const role=env=>String(env.ZEN_AMBIENTE||"").trim().toLowerCase();
const demo=/^(?:demo(?:[._-]|$)|hml(?:[._-]|$)|test(?:[._-]|$)|zen_hml_)/i;
const demoDb=/demo|homolog|(?:^|[_-])hml(?:[_-]|$)|(?:^|[_-])test(?:e)?(?:[_-]|$)/i;
function postgres(raw){
 let u;
 try{u=new URL(raw);}catch{throw Error("DATABASE_URL deve identificar um PostgreSQL válido.");}
 if(!["postgres:","postgresql:"].includes(u.protocol)||!u.hostname||!u.username||!u.password||!/^\/[^/]+$/.test(u.pathname)||u.hash)throw Error("DATABASE_URL deve identificar um PostgreSQL com banco e usuário explícitos.");
 let banco,usuario;
 try{banco=decodeURIComponent(u.pathname.slice(1));usuario=decodeURIComponent(u.username);}catch{throw Error("DATABASE_URL inválida.");}
 if(!/^[A-Za-z0-9_-]+$/.test(banco)||! /^[A-Za-z0-9_-]+$/.test(usuario))throw Error("DATABASE_URL tem identificadores não permitidos.");
 // Evita parâmetros que substituem host, usuário ou banco na configuração do driver.
 for(const k of u.searchParams.keys())if(!["sslmode","sslrootcert","sslcert","sslkey","application_name","connect_timeout"].includes(k))throw Error("DATABASE_URL contém parâmetro não permitido.");
 return {host:u.hostname.toLowerCase(),porta:u.port||"5432",banco,usuario};
}
export function validarAmbiente(env,config,{entrada="servidor",comando=null}={}){
 const declarado=role(env);
 if(declarado&&!["dev","hml","prod"].includes(declarado))throw Error("ZEN_AMBIENTE deve ser dev, hml ou prod.");
 // Esta branch é uma release limpa: os entrypoints de demonstração não podem iniciar.
 // (A homologação de verdade, ZEN_AMBIENTE=hml com npm start, é outra coisa: ver validarHomologacao.)
 if(entrada==="hml")throw Error("Entrada de homologação demonstrativa bloqueada na release limpa. Use npm start com o ambiente aprovado.");
 if(entrada==="demo")throw Error("Demonstração DEV bloqueada na release limpa.");
 if(comando==="popular-inicial")throw Error("Carga inicial de exemplo proibida na release limpa.");
 const ambiente=declarado||(config.debug?"dev":"");
 if(!ambiente)throw Error("Defina ZEN_AMBIENTE explicitamente (dev, hml ou prod).");
 if(env.ZEN_HOMOLOGACAO==="1"||env.ZEN_HOMOLOGACAO_MIDIA==="1")throw Error("Marcador de homologação incompatível com esta entrada.");
 if(ambiente==="hml")return validarHomologacao(env,config);
 if(ambiente==="dev"){
  if(!config.debug||env.RENDER||env.NODE_ENV==="production")throw Error("DEV exige DEBUG=True e execução local.");
  if(!local.has(config.host))throw Error("DEV deve escutar somente no endereço local.");
  if(config.bancoUrl&&!config.bancoUrl.startsWith("sqlite:")&&config.bancoUrl!==":memory:"){
   const db=postgres(config.bancoUrl);
   if(!local.has(db.host)||!/(?:^|[_-])(?:dev|test|teste)(?:[_-]|$)/i.test(db.banco))throw Error("DEV permite PostgreSQL local identificado como dev/teste.");
  }
  return ambiente;
 }
 if(config.debug)throw Error("PROD exige DEBUG=False.");
 if(!config.publicOrigin)throw Error("PROD exige ZEN_PUBLIC_ORIGIN aprovada.");
 if(!config.mfaKey||!config.mfaPiloto||new Set(config.mfaKey).size<8)throw Error("PROD exige MFA_KEY independente e MFA_PILOTO=1 em PostgreSQL.");
 const oficial=new URL(config.publicOrigin).hostname;
 if(oficial==="central-zen-ux-ui.onrender.com"||oficial.endsWith(".localhost")||/(?:^|[.-])(?:hml|demo|dev|teste|test)(?:[.-]|$)/i.test(oficial))throw Error("Origem de homologação/desenvolvimento proibida em PROD.");
 if(config.hostsPermitidos.some(h=>h!==oficial&&h!==String(env.RENDER_EXTERNAL_HOSTNAME||"").trim().toLowerCase()))throw Error("PROD permite apenas host oficial e hostname exato do Render, sem aliases ou curingas.");
 if(env.DEMO_PASSWORD||env.DEMO_ADMIN_PASSWORD)throw Error("PROD não aceita credenciais de demonstração.");
 const db=postgres(config.bancoUrl);
 if(demoDb.test(db.banco)||demoDb.test(db.usuario)||/^dpg-dc4q81tg1s2s73fds6m0-a(?:\.|$)/.test(db.host))throw Error("Banco de demonstração/teste proibido em PROD.");
 const esperado={host:String(env.ZEN_PROD_DB_HOST||"").trim().toLowerCase(),porta:String(env.ZEN_PROD_DB_PORT||"5432"),banco:String(env.ZEN_PROD_DB_NAME||"").trim(),usuario:String(env.ZEN_PROD_DB_USER||"").trim()};
 if(!esperado.host||!esperado.banco||!esperado.usuario||Object.keys(esperado).some(k=>esperado[k]!==db[k]))throw Error("Destino PostgreSQL não confere com a identidade PROD aprovada (ZEN_PROD_DB_HOST/PORT/NAME/USER).");
 const media=String(env.MEDIA_ROOT||"").trim();
 if(!media||!path.isAbsolute(media)||path.relative(config.raiz,config.pastaMidia)===""||!path.relative(config.raiz,config.pastaMidia).startsWith(".."+path.sep)||/demo|homolog|(?:^|[\\/])hml(?:[\\/]|$)/i.test(config.pastaMidia))throw Error("PROD exige MEDIA_ROOT absoluto, separado do checkout e da homologação.");
 if(env.RENDER_EXTERNAL_HOSTNAME==="central-zen-ux-ui.onrender.com")throw Error("Host pessoal de HML proibido em PROD.");
 if(config.hostsPermitidos.includes("central-zen-ux-ui.onrender.com"))throw Error("Host pessoal de HML proibido em PROD.");
 return ambiente;
}
/* HML (18/12/2026): a homologação no mesmo servidor da produção, num subdomínio com "hml"
   (ex.: https://hml.central.suaempresa.com.br). Roda como a produção (DEBUG=False, PostgreSQL,
   HTTPS), mas nada dela pode apontar para a produção: endereço, banco e pasta de arquivos
   próprios, todos marcados com "hml". A produção, por sua vez, recusa tudo que tem "hml". */
const rotuloHml=/(?:^|[.-])hml(?:[.-]|$)/i;
function validarHomologacao(env,config){
 if(config.debug)throw Error("HML exige DEBUG=False, como a produção.");
 if(!config.publicOrigin)throw Error("HML exige ZEN_PUBLIC_ORIGIN com hml no endereço (ex.: https://hml.central.suaempresa.com.br).");
 const endereco=new URL(config.publicOrigin).hostname;
 if(!rotuloHml.test(endereco))throw Error("HML exige hml no endereço (ex.: https://hml.central.suaempresa.com.br).");
 const render=String(env.RENDER_EXTERNAL_HOSTNAME||"").trim().toLowerCase();
 if(config.hostsPermitidos.some(h=>h!==endereco&&h!==render))throw Error("HML permite apenas o próprio endereço de homologação em ALLOWED_HOSTS.");
 if(env.DEMO_PASSWORD||env.DEMO_ADMIN_PASSWORD)throw Error("HML não aceita credenciais de demonstração.");
 // O .env da produção copiado por engano: a identidade do banco de PROD não entra aqui.
 if(env.ZEN_PROD_DB_HOST||env.ZEN_PROD_DB_NAME||env.ZEN_PROD_DB_USER)throw Error("HML não aceita a identidade do banco de PROD (ZEN_PROD_DB_*): use um .env próprio da homologação.");
 const db=postgres(config.bancoUrl);
 if(!/(?:^|[_-])hml(?:[_-]|$)/i.test(db.banco)||!/(?:^|[_-])hml(?:[_-]|$)/i.test(db.usuario))throw Error("HML exige banco e usuário PostgreSQL próprios, com hml no nome (ex.: central_hml).");
 const media=String(env.MEDIA_ROOT||"").trim();
 const relativa=path.relative(config.raiz,config.pastaMidia);
 if(!media||!path.isAbsolute(media)||relativa===""||!relativa.startsWith(".."+path.sep)||!config.pastaMidia.split(/[\\/]/).some(p=>/(?:^|[-_.])hml(?:[-_.]|$)/i.test(p)))throw Error("HML exige MEDIA_ROOT absoluto, fora do checkout e com hml no caminho (ex.: /var/lib/central-hml/media).");
 return "hml";
}

// Inspeciona apenas catálogos/tabelas existentes, antes de migrar. Não limpa nem
// converte banco suspeito. Banco sem dados de demo não é prova de origem legítima.
export async function verificarBancoProducao(banco){
 if(banco.dialeto!=="postgres")throw Error("PROD exige PostgreSQL.");
 await verificarBancoSemDemo(banco);
}
export async function verificarBancoSemDemo(banco){
 let tabelas;
 if(banco.dialeto==="postgres"){
  tabelas=await banco.um("SELECT to_regclass('auth_user') AS contas,to_regclass('core_configuracao') AS configuracao");
 }else if(banco.dialeto==="sqlite"){
  const existentes=await banco.consultar("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('auth_user','core_configuracao')");
  tabelas={contas:existentes.some(t=>t.name==="auth_user"),configuracao:existentes.some(t=>t.name==="core_configuracao")};
 }else throw Error("Banco não reconhecido para release limpa.");

 if(tabelas?.configuracao){
  const marca=await banco.um("SELECT chave FROM core_configuracao WHERE chave IN ('demo_render_seed_v1','demo_organograma_v1') LIMIT 1");
  if(marca)throw Error("Banco contém marcador de demonstração. Release limpa bloqueada.");
 }
 if(tabelas?.contas){
  const contas=await banco.consultar("SELECT username,email FROM auth_user");
  if(contas.some(c=>demo.test(c.username||"")||/@example\.invalid$/i.test(c.email||"")))throw Error("Banco contém contas reservadas de demonstração/teste. Release limpa bloqueada.");
 }
}
