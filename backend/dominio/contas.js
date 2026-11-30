// Contas de acesso e sessoes de login.
//
// Sessao: o navegador guarda um identificador aleatorio num cookie assinado
// (HttpOnly). No banco fica so o hash dele — quem leia o banco nao consegue
// se passar por ninguem. O token de CSRF mora na mesma linha.

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { hashSenha, SEM_SENHA } from "./senhas.js";
import { agoraParaBanco, instanteParaBanco } from "./tempo.js";

const sha256 = (texto) => createHash("sha256").update(texto).digest("hex");

// ---------------------------------------------------------------------- contas

function montarUsuario(linha, grupos, responsavel) {
  return {
    id: linha.id,
    username: linha.username,
    email: linha.email,
    first_name: linha.first_name,
    last_name: linha.last_name,
    is_superuser: Boolean(linha.is_superuser),
    is_active: Boolean(linha.is_active),
    senha_provisoria: Boolean(linha.senha_provisoria),
    last_login: linha.last_login,
    // Como a pessoa aparece para os outros ("Thais esta editando"): o nome da
    // pessoa da equipe, quando a conta esta ligada a alguem; senao o nome da
    // conta; senao o login.
    nome: responsavel?.nome || [linha.first_name, linha.last_name].filter(Boolean).join(" ") || linha.username,
    grupos,
    responsavel: responsavel ?? null,
  };
}

/** A conta com seus grupos e a pessoa da equipe ligada a ela. */
export async function carregarUsuario(banco, id) {
  const linha = await banco.um("SELECT * FROM auth_user WHERE id = ?", [id]);
  if (!linha) return null;
  const grupos = (
    await banco.consultar(
      `SELECT g.name FROM auth_group g
         JOIN auth_user_groups ug ON ug.group_id = g.id
        WHERE ug.user_id = ? ORDER BY g.name`,
      [id],
    )
  ).map((g) => g.name);
  const responsavel = await banco.um(
    "SELECT id, nome, ativo, foto, bio, area FROM core_responsavel WHERE usuario_id = ?",
    [id],
  );
  return montarUsuario(linha, grupos, responsavel && { id: responsavel.id, nome: responsavel.nome, foto: responsavel.foto, bio: responsavel.bio, area: responsavel.area });
}

/**
 * A conta pelo login. Primeiro como foi digitado; senao sem diferenciar maiuscula
 * ("Thais" e "thais" sao a mesma pessoa, e o cadastro ja nao deixa criar as duas).
 */
export async function buscarPorUsername(banco, username) {
  const exata = await banco.um("SELECT * FROM auth_user WHERE username = ?", [username]);
  if (exata) return exata;
  const parecidas = await banco.consultar("SELECT * FROM auth_user WHERE LOWER(username) = LOWER(?)", [username]);
  // Duas contas antigas que so diferem na caixa: ambiguidade nao entra em nenhuma.
  return parecidas.length === 1 ? parecidas[0] : undefined;
}

/** Ja existe alguem com este login (sem diferenciar maiuscula)? `exceto` = id a ignorar. */
export async function loginEmUso(banco, username, exceto = null) {
  const linha = await banco.um(
    "SELECT id FROM auth_user WHERE LOWER(username) = LOWER(?) AND id <> ?",
    [username, exceto ?? 0],
  );
  return Boolean(linha);
}

/** `senhaHash`: a senha ja em hash (um pedido de acesso aceito); senao `senha` em texto, ou nenhuma. */
export async function criarUsuario(banco, { username, email = "", senha, senhaHash = null, senhaProvisoria = false, superusuario = false, grupo = null }) {
  const id = await banco.inserir("auth_user", {
    password: senhaHash ?? (senha ? await hashSenha(senha) : SEM_SENHA),
    senha_provisoria: senhaProvisoria ? 1 : 0,
    last_login: null,
    is_superuser: superusuario,
    username,
    last_name: "",
    first_name: "",
    email,
    is_staff: false,
    is_active: true,
    date_joined: agoraParaBanco(),
  });
  if (grupo) await definirGrupo(banco, id, grupo);
  return id;
}

/** A pessoa fica em um nivel so (o painel nao mistura). `grupo` null = sem nivel. */
export async function definirGrupo(banco, usuarioId, grupo) {
  await banco.executar("DELETE FROM auth_user_groups WHERE user_id = ?", [usuarioId]);
  if (!grupo) return;
  const linha = await banco.um("SELECT id FROM auth_group WHERE name = ?", [grupo]);
  if (!linha) throw new Error(`grupo inexistente: ${grupo}`);
  await banco.inserir("auth_user_groups", { user_id: usuarioId, group_id: linha.id });
}

export async function definirSenha(banco, usuarioId, senha) {
  await banco.executar("UPDATE auth_user SET password = ?, senha_provisoria = 0 WHERE id = ?", [await hashSenha(senha), usuarioId]);
}

export async function definirUsername(banco, usuarioId, username) {
  await banco.executar("UPDATE auth_user SET username = ? WHERE id = ?", [username, usuarioId]);
}

export async function registrarLogin(banco, usuarioId) {
  await banco.executar("UPDATE auth_user SET last_login = ? WHERE id = ?", [agoraParaBanco(), usuarioId]);
}

export async function definirAtivo(banco, usuarioId, ativo) {
  await banco.executar("UPDATE auth_user SET is_active = ? WHERE id = ?", [ativo, usuarioId]);
}

// ---------------------------------------------------------- pedidos de acesso
//
// Quem nao tem conta pede pelo e-mail na tela de entrar (21/10/2026). O pedido
// fica em core_pedidoacesso ate alguem da Administracao aceitar (vira pessoa +
// conta, com o e-mail como login) ou recusar. Ate la, nada entra.

/** Ja existe conta com este e-mail, ou com ele como login? */
export async function emailEmUso(banco, email) {
  const linha = await banco.um(
    "SELECT id FROM auth_user WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)",
    [email, email],
  );
  return Boolean(linha);
}

export async function pedidoPorEmail(banco, email) {
  return banco.um("SELECT * FROM core_pedidoacesso WHERE LOWER(email) = LOWER(?)", [email]);
}

export async function pedidoPorId(banco, id) {
  return banco.um("SELECT * FROM core_pedidoacesso WHERE id = ?", [id]);
}

export async function listarPedidos(banco) {
  return banco.consultar("SELECT * FROM core_pedidoacesso ORDER BY criado_em, id");
}

/** Guarda o pedido com a senha ja em hash: ela vai inteira para a conta, se o pedido for aceito. */
export async function criarPedidoDeAcesso(banco, { nome, email, senha, ip = "" }) {
  return banco.inserir("core_pedidoacesso", {
    nome, email: String(email).toLowerCase(), password: await hashSenha(senha),
    criado_em: agoraParaBanco(), ip: String(ip ?? "").slice(0, 64),
  });
}

export async function apagarPedido(banco, id) {
  await banco.executar("DELETE FROM core_pedidoacesso WHERE id = ?", [id]);
}

// -------------------------------------------------------------------- sessoes

function assinar(id, segredo) {
  const marca = createHmac("sha256", segredo).update(id).digest("base64url");
  return `${id}.${marca}`;
}

/** Devolve o identificador se a assinatura do cookie confere; senao null. */
function lerCookie(valor, segredo) {
  if (typeof valor !== "string") return null;
  const ponto = valor.lastIndexOf(".");
  if (ponto <= 0) return null;
  const id = valor.slice(0, ponto);
  const esperado = assinar(id, segredo);
  const a = Buffer.from(esperado);
  const b = Buffer.from(valor);
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

// ------------------------------------------------- contas lembradas no navegador
//
// Quem ja entrou neste navegador aparece na tela de entrar com foto e nome
// (17/11/2026). A lista de contas mora num cookie assinado, separado da sessao:
// sozinha nao da acesso a nada, so diz quem mostrar. Quem da acesso sem senha, por
// 24 horas, e o passe (mais abaixo).

const MAXIMO_DE_LEMBRADAS = 6;
const marcaDasLembradas = (corpo, segredo) =>
  createHmac("sha256", segredo).update(`lembradas:${corpo}`).digest("base64url");

/** O valor do cookie para esta lista de ids (a mais recente primeiro). */
export function selarLembradas(ids, segredo) {
  const corpo = ids.slice(0, MAXIMO_DE_LEMBRADAS).join("-");
  return `${corpo}.${marcaDasLembradas(corpo, segredo)}`;
}

/** Os ids do cookie, se a assinatura confere; senao lista vazia. */
export function abrirLembradas(valor, segredo) {
  if (typeof valor !== "string" || !/^\d+(?:-\d+)*\.[\w-]+$/.test(valor)) return [];
  const ponto = valor.indexOf(".");
  const corpo = valor.slice(0, ponto);
  const a = Buffer.from(marcaDasLembradas(corpo, segredo));
  const b = Buffer.from(valor.slice(ponto + 1));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return [];
  return [...new Set(corpo.split("-").map(Number))].slice(0, MAXIMO_DE_LEMBRADAS);
}

/** Nome, login e foto das contas lembradas, na ordem dos ids. Conta bloqueada ou apagada some. */
export async function contasLembradas(banco, ids) {
  if (!ids.length) return [];
  const linhas = await banco.consultar(
    `SELECT u.id, u.username, u.password, u.senha_provisoria, u.versao_passe, u.mfa_secret, u.first_name, u.last_name, u.is_active, r.nome, r.foto
       FROM auth_user u LEFT JOIN core_responsavel r ON r.usuario_id = u.id
      WHERE u.id IN (${ids.map(() => "?").join(", ")})`,
    ids,
  );
  const porId = new Map(linhas.filter((l) => l.is_active).map((l) => [Number(l.id), l]));
  return ids.filter((id) => porId.has(id)).map((id) => {
    const l = porId.get(id);
    return {
      id,
      username: l.username,
      nome: l.nome || [l.first_name, l.last_name].filter(Boolean).join(" ") || l.username,
      foto: l.foto || "",
      senha_provisoria: Boolean(l.senha_provisoria),
      // So para conferir o passe (abaixo); nunca vai para a tela.
      hashDaSenha: l.password,
      versaoPasse: Number(l.versao_passe||0),
      mfaAtivo: Boolean(l.mfa_secret),
    };
  });
}

// ----------------------------------------------------- o passe de 24 horas
//
// Quem digitou a senha neste navegador entra direto, sem senha, pelas 24 horas
// seguintes (17/11/2026, decisao do usuario): "Sair" nao o apaga, e passado o
// prazo a senha volta a ser pedida. O passe mora num cookie HttpOnly e e uma
// assinatura sobre a conta, a hora em que vence e o hash da senha de agora:
// trocar a senha (ou a SECRET_KEY) invalida todos os passes da conta, e entrar
// com o passe nao o renova — as 24 horas contam da ultima vez que a senha foi
// digitada. Conta bloqueada nao entra: quem confere e a rota.

export const DURACAO_DO_PASSE_MS = 24 * 3_600_000;
const marcaDoPasse = (id, expira, hashDaSenha, segredo, versaoPasse) =>
  createHmac("sha256", segredo).update(`passe:v2:${id}:${expira}:${hashDaSenha}:${Number(versaoPasse||0)}`).digest("base64url");

/** O passe desta conta, valendo 24 horas a partir de `agora`: "id:vence:assinatura". */
export function selarPasse(conta, segredo, agora = Date.now()) {
  const expira = agora + DURACAO_DO_PASSE_MS;
  return `${conta.id}:${expira}:${marcaDoPasse(conta.id, expira, conta.hashDaSenha, segredo, conta.versaoPasse)}`;
}

/** Os passes do cookie (separados por "|"), por conta. Nao confere nada: e so a leitura. */
export function lerPasses(valor) {
  const passes = new Map();
  for (const parte of String(valor ?? "").split("|").slice(0, MAXIMO_DE_LEMBRADAS)) {
    const achado = /^(\d{1,12}):(\d{10,16}):([\w-]{20,64})$/.exec(parte);
    if (achado) passes.set(Number(achado[1]), parte);
  }
  return passes;
}

/** O passe e desta conta, da senha de agora, e ainda nao venceu? */
export function passeVale(passe, conta, segredo, agora = Date.now()) {
  if (typeof passe !== "string" || !conta?.hashDaSenha || conta.senha_provisoria || conta.mfaAtivo) return false;
  const [id, expira, marca] = passe.split(":");
  if (Number(id) !== conta.id || !(Number(expira) > agora)) return false;
  const a = Buffer.from(marcaDoPasse(conta.id, Number(expira), conta.hashDaSenha, segredo, conta.versaoPasse));
  const b = Buffer.from(String(marca));
  return a.length === b.length && timingSafeEqual(a, b);
}

function emDias(dias, agora = new Date()) {
  return instanteParaBanco(new Date(agora.getTime() + dias * 86_400_000));
}

/**
 * Quanto dura a sessao de quem ainda nao entrou (so serve para o token de CSRF do
 * formulario de login). Curta de proposito: cada visita de robo a tela de entrar
 * cria uma linha, e com a duracao da sessao logada elas se acumulariam.
 */
export const DURACAO_ANONIMA_MS = 2 * 3_600_000;

/** Abre uma sessao (com `usuarioId` null, a de quem ainda vai entrar). */
export async function criarSessao(banco, config, usuarioId = null, dispositivo = "") {
  const id = randomBytes(32).toString("base64url");
  const csrf = randomBytes(32).toString("base64url");
  const expiraEm = usuarioId === null
    ? instanteParaBanco(new Date(Date.now() + DURACAO_ANONIMA_MS))
    : emDias(config.diasDeSessao);
  await banco.inserir(
    "sessoes",
    {
      id_hash: sha256(id),
      usuario_id: usuarioId,
      csrf,
      dispositivo,
      criada_em: agoraParaBanco(),
      expira_em: expiraEm,
    },
    { retorno: null }, // a chave desta tabela e o hash, nao um id gerado
  );
  return { id, idHash: sha256(id), csrf, cookie: assinar(id, config.segredo) };
}

/** Acha a sessao pelo cookie. Expirada ou desconhecida = null. */
export async function localizarSessao(banco, config, cookie) {
  const id = lerCookie(cookie, config.segredo);
  if (!id) return null;
  const linha = await banco.um("SELECT * FROM sessoes WHERE id_hash = ?", [sha256(id)]);
  if (!linha) return null;
  if (linha.expira_em <= instanteParaBanco(new Date())) {
    await banco.executar("DELETE FROM sessoes WHERE id_hash = ?", [linha.id_hash]);
    return null;
  }
  return {
    idHash: linha.id_hash,
    usuarioId: linha.usuario_id,
    csrf: linha.csrf,
    expiraEm: linha.expira_em,
  };
}

/** Quem usa o painel todo dia nao deve ser deslogado: renova, sem gravar a cada clique. */
export async function renovarSessao(banco, config, sessao) {
  const renovada = emDias(config.diasDeSessao);
  const limite = emDias(config.diasDeSessao - 1 / 24); // renova se passou mais de 1h desde a ultima
  if (sessao.expiraEm < limite) {
    const resultado = await banco.executar("UPDATE sessoes SET expira_em = ? WHERE id_hash = ?", [renovada, sessao.idHash]);
    return Number(resultado.alterados) > 0;
  }
  return false;
}

export async function destruirSessao(banco, idHash) {
  await banco.executar("DELETE FROM sessoes WHERE id_hash = ?", [idHash]);
}

/** Derruba todas as sessoes de uma conta (senha trocada, acesso desligado). */
export async function destruirSessoesDoUsuario(banco, usuarioId, exceto = null) {
  await banco.executar("DELETE FROM sessoes WHERE usuario_id = ? AND id_hash <> ?", [usuarioId, exceto ?? ""]);
}

export async function limparSessoesExpiradas(banco) {
  const r = await banco.executar("DELETE FROM sessoes WHERE expira_em <= ?", [instanteParaBanco(new Date())]);
  return r.alterados;
}
