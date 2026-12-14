// Configuracao do projeto — tudo que muda entre a sua maquina e o servidor vem
// do arquivo .env, nunca daqui. Assim o mesmo codigo roda nos dois lugares.
//
// Os nomes das variaveis sao os mesmos de antes (SECRET_KEY, DEBUG,
// ALLOWED_HOSTS, DATABASE_URL), para o .env existente continuar valendo.

import { configurarGoogleAgenda } from "./integracoes/google-agenda.js";
import { chaveMfa } from "./dominio/mfa.js";
import {configurarChavesMeet} from "./web/meet-crypto.js";
import {configurarTurn} from "./web/meet-turn.js";
import {configurarSfu} from "./web/meet-media.js";
import {configurarTetoSfu} from "./web/meet-capacity.js";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Le o .env da raiz para process.env. Nao sobrescreve o que ja existe. */
export function carregarEnv(arquivo = path.join(RAIZ, ".env")) {
  if (!existsSync(arquivo)) return;
  // Uma variavel que ja esta no ambiente, mas VAZIA, ganha o valor do .env. E o caso
  // do `node --watch`: o filho herda do pai o ambiente de quando o servidor subiu —
  // se a chave foi preenchida no .env depois, o pai tem "" e o filho ficaria sem ela
  // (process.loadEnvFile nunca sobrescreve o que ja existe). O que tem valor, fica.
  const doArquivo = parseEnv(readFileSync(arquivo, "utf8"));
  for (const [nome, valor] of Object.entries(doArquivo)) {
    if (process.env[nome] === undefined || process.env[nome] === "") process.env[nome] = valor;
  }
}

function booleano(valor, padrao) {
  if (valor === undefined || valor === "") return padrao;
  return ["1", "true", "sim", "yes", "on"].includes(String(valor).trim().toLowerCase());
}

const SEGREDO_DE_DESENVOLVIMENTO = "chave-insegura-so-para-desenvolvimento";
// Quem copia o .env.example sem trocar a chave nao pode subir em producao:
// com ela, qualquer pessoa que leia este repositorio forja um cookie.
const PARECE_EXEMPLO = /troque-esta-chave|insegura|changeme|exemplo/i;

/**
 * Monta a configuracao a partir de variaveis de ambiente.
 * Funcao pura (recebe o ambiente) para poder ser testada.
 */
export function configuracaoMeetGoogle(env={}){
  if(env.MEET_GOOGLE_PICKER_ENABLED!=="1")return null;
  const clientId=String(env.MEET_GOOGLE_CLIENT_ID||"").trim(),apiKey=String(env.MEET_GOOGLE_API_KEY||"").trim(),appId=String(env.MEET_GOOGLE_APP_ID||"").trim();
  if(!/^[A-Za-z0-9_-]{10,180}\.apps\.googleusercontent\.com$/.test(clientId)||!/^AIza[A-Za-z0-9_-]{30,80}$/.test(apiKey)||!/^\d{6,20}$/.test(appId))return null;
  return {clientId,apiKey,appId};
}
// Origem única e explícita: nenhuma URL fornecida pelo cliente define o destino.
function origemPublica(env,hosts){
 const raw=String(env.ZEN_PUBLIC_ORIGIN||"").trim();
 if(!raw)return null;
 let u;
 try{u=new URL(raw);}catch{throw Error("ZEN_PUBLIC_ORIGIN inválida.");}
 const dns=/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
 if(!dns.test(u.hostname)||u.protocol!=="https:"||u.port||u.username||u.password||u.pathname!=="/"||u.search||u.hash||![u.origin,u.origin+"/"].includes(raw)||!hosts.includes(u.hostname))throw Error("ZEN_PUBLIC_ORIGIN exige domínio HTTPS exato presente em ALLOWED_HOSTS, sem porta, caminho ou credenciais.");
 return u.origin;
}
export function montarConfig(env = process.env, raiz = RAIZ) {
  const debug = booleano(env.DEBUG, false);
  const producao = !debug;

  let segredo = env.SECRET_KEY || "";
  if (producao) {
    if (segredo.length < 32 || PARECE_EXEMPLO.test(segredo)) {
      throw new Error(
        "SECRET_KEY ausente, curta ou ainda igual a do exemplo. Em produção (DEBUG=False) " +
          "ela precisa ter 32 caracteres ou mais e ser unica deste servidor. " +
          "Gere uma com: node -e \"console.log(require('crypto').randomBytes(48).toString('base64url'))\"",
      );
    }
  } else if (!segredo) {
    segredo = SEGREDO_DE_DESENVOLVIMENTO;
  }

  const hostsPermitidos = (env.ALLOWED_HOSTS || "127.0.0.1,localhost")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  // O Render poe em todo servico web o endereco publico dele (central-xxxx.onrender.com)
  // em RENDER_EXTERNAL_HOSTNAME. Aceita-lo sozinho evita repetir esse nome no painel —
  // e evita o erro em que o render.yaml caiu: o `property: host` do Blueprint devolve o
  // nome do servico na REDE PRIVADA, sem .onrender.com, e o painel recusava todo acesso.
  const doRender = String(env.RENDER_EXTERNAL_HOSTNAME ?? "").trim().toLowerCase();
  if (doRender && !hostsPermitidos.includes(doRender)) hostsPermitidos.push(doRender);

  if(producao&&hostsPermitidos.includes("*"))throw Error("ALLOWED_HOSTS não pode aceitar qualquer host em produção.");
  const mfaKey=env.MFA_KEY?chaveMfa(env.MFA_KEY):null;
  if(env.MFA_KEY&&!mfaKey)throw Error("MFA_KEY inválida: use 32 bytes aleatórios em base64url.");
  const meetFileKeys=configurarChavesMeet(env);
  const googleAgenda=configurarGoogleAgenda(env);
  const publicOrigin=origemPublica(env,hostsPermitidos);
  const appleAgendaOrigem=origemAgendaApple(env,hostsPermitidos,publicOrigin);
  if(publicOrigin){
    if(!producao)throw Error("ZEN_PUBLIC_ORIGIN exige DEBUG=False.");
    if(env.GOOGLE_AGENDA_ENABLED==="1"&&(!googleAgenda||googleAgenda.redirect!==publicOrigin+"/contas/perfil/google-agenda/callback/"))throw Error("Google Agenda exige callback HTTPS na ZEN_PUBLIC_ORIGIN.");
    if(env.APPLE_AGENDA_ENABLED!=="0"&&appleAgendaOrigem!==publicOrigin)throw Error("Apple Agenda exige a mesma ZEN_PUBLIC_ORIGIN.");
  }
  if(producao){
    const usadas=new Set([segredo]);
    const adicionar=(chave)=>{
      if(!chave)return;
      const valor=chave.toString("base64url");
      if(usadas.has(valor))throw Error("Chaves de sessão, MFA, arquivos e Google Agenda devem ser independentes.");
      usadas.add(valor);
    };
    adicionar(mfaKey);
    for(const chave of meetFileKeys?.keys.values()??[])adicionar(chave);
    adicionar(googleAgenda?.key);
  }
  if(producao&&env.MEET_ORIGINAIS_ENABLED==="1"&&!meetFileKeys)throw Error("Originais em produção exigem chaves de criptografia independentes.");
  return {
    meetFileKeys,
    meetTurn:configurarTurn(env),
    meetSfu:configurarSfu(env),
    meetMaxSfuRoom:configurarTetoSfu(env),
    meetGooglePicker: configuracaoMeetGoogle(env),
    googleAgenda,
    publicOrigin,
    appleAgendaOrigem,
    meetOriginais: env.MEET_ORIGINAIS_ENABLED==="1",
    mfaKey,
    mfaPiloto: Boolean(mfaKey && env.MFA_PILOTO==="1" && (debug || /^postgres(ql)?:/.test(env.DATABASE_URL||""))),
    debug,
    producao,
    segredo,
    hostsPermitidos,
    bancoUrl: env.DATABASE_URL || "",
    host: env.HOST || "127.0.0.1",
    // 0 e valido (o sistema escolhe uma porta livre — usado nos testes).
    porta: env.PORT === undefined || env.PORT === "" ? 8000 : Number(env.PORT),
    fuso: "America/Sao_Paulo",
    diasDeSessao: 14,
    raiz,
    pastaEstatica: path.join(raiz, "frontend", "static"),
    pastaTemplates: path.join(raiz, "frontend", "templates"),
    // As artes enviadas. Num servidor com disco separado (o Render monta o dele fora
    // da pasta do codigo), MEDIA_ROOT aponta para ele; vazio = media/ do projeto.
    pastaMidia: env.MEDIA_ROOT?.trim() ? path.resolve(env.MEDIA_ROOT.trim()) : path.join(raiz, "media"),
  };
}

function origemAgendaApple(env,hosts,publicOrigin){
 if(env.APPLE_AGENDA_ENABLED==="0")return null;
 const origem=String(env.APPLE_AGENDA_ORIGIN||publicOrigin|| (env.RENDER_EXTERNAL_HOSTNAME?"https://"+env.RENDER_EXTERNAL_HOSTNAME:"")).trim();
 try{const u=new URL(origem);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&u.pathname==="/"&&!u.search&&!u.hash&&hosts.includes(u.hostname)?u.origin:null;}catch{return null;}
}
