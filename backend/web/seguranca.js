// Tudo que protege o painel antes de qualquer tela rodar.
//
// Em ordem de uso: quem pode falar com o servidor (host), o que o navegador
// pode fazer com a resposta (cabecalhos), quem e a pessoa (sessao), se o
// pedido e mesmo dela (CSRF), e o que ela pode (permissoes).

import { pedidoAtual } from "../dominio/autor.js";
import { timingSafeEqual } from "node:crypto";

import * as contas from "../dominio/contas.js";
import { podeAdministrar, podeEditar } from "../dominio/permissoes.js";
import { url } from "./rotas.js";

const METODOS_SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);

// ---------------------------------------------------------------------- host

function semPorta(host) {
  if (host.startsWith("[")) return host.slice(0, host.indexOf("]") + 1); // IPv6: [::1]:8000
  return host.replace(/:\d+$/, "");
}

/** Recusa pedido para um endereco que nao e o do painel (defesa contra Host forjado). */
export function verificarHost(config) {
  const permitidos = config.hostsPermitidos;
  const vale = (host) =>
    permitidos.some((h) => h === "*" || h === host || (h.startsWith(".") && (host === h.slice(1) || host.endsWith(h))));

  return (req, res, next) => {
    const bruto=String(req.headers.host??"").toLowerCase();
    const host=semPorta(bruto);
    if (!host || !vale(host)) return res.status(400).type("text/plain").send("Endereço não permitido.");
    if(config.publicOrigin){
      const oficial=new URL(config.publicOrigin).hostname;
      const portas=req.protocol==="https"?[oficial,oficial+":443"]:[oficial,oficial+":80"];
      const encaminhado=req.headers["x-forwarded-host"];
      // Não mover sessão, token ICS ou callback OAuth entre origens.
      if(!portas.includes(bruto)||(encaminhado!==undefined&&!portas.includes(String(encaminhado).toLowerCase())))return res.status(421).set("Cache-Control","no-store").type("text/plain").send("Utilize o endereço oficial da plataforma.");
    }
    next();
  };
}

// ----------------------------------------------------------------- cabecalhos

const CSP = [
  "default-src 'self'",
  "script-src 'self'", // nenhum script inline: por isso os botoes usam data-* e nao onclick
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

// Applied only after authorization of an internal meeting organizer.
export function cabecalhosMeetGoogle(res){
  const csp=res.get("Content-Security-Policy");
  if(typeof csp!=="string")return;
  res.set("Content-Security-Policy",csp.replace("script-src 'self'","script-src 'self' https://accounts.google.com/gsi/client https://apis.google.com https://www.gstatic.com").replace("connect-src 'self'","connect-src 'self' https://accounts.google.com/gsi/ https://www.googleapis.com https://apis.google.com").replace("style-src 'self' 'unsafe-inline'","style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style")+"; frame-src https://accounts.google.com/gsi/ https://docs.google.com https://drive.google.com https://apis.google.com");
  res.set("Cross-Origin-Opener-Policy","same-origin-allow-popups");
}
export function cabecalhosDeSeguranca(config) {
  return (req, res, next) => {
    // Em producao o painel so fala HTTPS.
    if (config.producao && req.protocol !== "https") {
      if(config.publicOrigin){
        // Não reenviar POST nem outros métodos com credenciais por redirecionamento.
        if(!["GET","HEAD"].includes(req.method)||!/^\/(?!\/)/.test(req.originalUrl)||/[\\\\\x00-\x20\x7f]/.test(req.originalUrl))return res.status(400).set("Cache-Control","no-store").type("text/plain").send("Conexão HTTPS obrigatória.");
        return res.redirect(301,config.publicOrigin+req.originalUrl);
      }
      return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    }
    res.set({
      "Content-Security-Policy": /^\/chat\/(?:reunioes|chamadas)\/[0-9a-f-]{36}\/$/.test(req.path) ? (config.producao?CSP:CSP.replace("connect-src 'self'","connect-src 'self' ws://127.0.0.1:7880 http://127.0.0.1:7880"))+"; worker-src 'self' blob:; media-src 'self' blob:" : CSP,
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "same-origin",
      "Permissions-Policy": /^\/(?:chat\/(?:reunioes|chamadas)|meet\/sala)\/[0-9a-f-]{36}\/$/.test(req.path) ? "camera=(self), microphone=(self), display-capture=(self), speaker-selection=(self), geolocation=()" : "camera=(), microphone=(), geolocation=()",
      "Cross-Origin-Opener-Policy": "same-origin",
      // As artes e as paginas sao so de quem esta logado: nenhum outro site as embute.
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    // A homologação nunca entra em buscadores.
    if (config.ambiente === "hml") res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    if (config.producao) {
      // Sem "preload": entrar na lista dos navegadores e um compromisso de anos com
      // HTTPS em todo subdominio, e nao se desfaz com um deploy.
      res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  };
}

// -------------------------------------------------------------------- cookies

function lerCookies(cabecalho) {
  const cookies = Object.create(null);
  for (const parte of String(cabecalho ?? "").split(";")) {
    const i = parte.indexOf("=");
    if (i < 0) continue;
    const nome = parte.slice(0, i).trim();
    if (!nome) continue;
    try {
      cookies[nome] = decodeURIComponent(parte.slice(i + 1).trim());
    } catch {
      /* cookie malformado: ignora */
    }
  }
  return cookies;
}

/** __Host- obriga Secure, Path=/ e sem Domain: o navegador recusa o cookie se algo falhar. */
const nomeDoCookie = (config) => (config.producao ? "__Host-sessao" : "sessao");

function gravarCookie(res, config, valor, segundos) {
  const partes = [
    `${nomeDoCookie(config)}=${encodeURIComponent(valor)}`,
    "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${segundos}`,
  ];
  if (config.producao) partes.push("Secure");
  res.append("Set-Cookie", partes.join("; "));
}

// ---------------------------------------------------- contas lembradas (cookie)
//
// Quem ja entrou neste navegador (dominio/contas.js). Dura um ano e sobrevive ao
// "Sair": e so a lista de quem mostrar na tela de entrar, nao uma sessao.

const cookieDasLembradas = (config) => (config.producao ? "__Host-lembradas" : "lembradas");

function gravarLembradas(res, config, ids) {
  const partes = [
    `${cookieDasLembradas(config)}=${ids.length ? encodeURIComponent(contas.selarLembradas(ids, config.segredo)) : ""}`,
    "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${ids.length ? 365 * 86_400 : 0}`,
  ];
  if (config.producao) partes.push("Secure");
  res.append("Set-Cookie", partes.join("; "));
}

/** Os ids das contas que ja entraram neste navegador, a mais recente primeiro. */
export function idsLembrados(req, config) {
  return contas.abrirLembradas(lerCookies(req.headers.cookie)[cookieDasLembradas(config)], config.segredo);
}

/** Entrou: a conta vai para a frente da lista deste navegador. */
export function lembrarConta(req, res, config, id) {
  gravarLembradas(res, config, [id, ...idsLembrados(req, config).filter((outro) => outro !== id)]);
}

/** "Esquecer neste navegador": tira a conta da lista, e o passe dela junto. */
export function esquecerConta(req, res, config, id) {
  gravarLembradas(res, config, idsLembrados(req, config).filter((outro) => outro !== id));
  const passes = passesDoNavegador(req, config);
  passes.delete(id);
  gravarPasses(res, config, passes);
}

// O passe de 24 horas (dominio/contas.js): quem digitou a senha neste navegador
// entra direto ate ele vencer.

const cookieDosPasses = (config) => (config.producao ? "__Host-passes" : "passes");

function gravarPasses(res, config, passes) {
  const valor = [...passes.values()].join("|");
  const partes = [
    `${cookieDosPasses(config)}=${encodeURIComponent(valor)}`,
    "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${valor ? Math.floor(contas.DURACAO_DO_PASSE_MS / 1000) : 0}`,
  ];
  if (config.producao) partes.push("Secure");
  res.append("Set-Cookie", partes.join("; "));
}

/** Os passes guardados neste navegador, por conta (ainda sem conferir). */
export function passesDoNavegador(req, config) {
  return contas.lerPasses(lerCookies(req.headers.cookie)[cookieDosPasses(config)]);
}

/** A senha conferiu: esta conta entra direto neste navegador pelas proximas 24 horas. */
export function darPasse(req, res, config, conta) {
  const passes = passesDoNavegador(req, config);
  passes.set(conta.id, contas.selarPasse(conta, config.segredo));
  gravarPasses(res, config, passes);
}

// Cookie de reconhecimento: não participa da autenticação nem de permissões.
const nomeDispositivo=config=>config.producao?"__Host-dispositivo":"dispositivo";
export function tokenDispositivo(req,config){return lerCookies(req.headers.cookie)[nomeDispositivo(config)]||"";}
export function gravarDispositivo(res,config,token){
  if(!/^[A-Za-z0-9_-]{43}$/.test(token))return;
  res.append("Set-Cookie",nomeDispositivo(config)+"="+token+"; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000"+(config.producao?"; Secure":""));
}

// --------------------------------------------------------------------- sessao

/** Carrega a sessao e a conta. Conta desligada ou apagada derruba a sessao na hora. */
export function carregarSessao({ config, banco }) {
  const nome = nomeDoCookie(config);
  return async (req, res, next) => {
    req.sessao = null;
    req.usuario = null;

    const cookie = lerCookies(req.headers.cookie)[nome];
    const sessao = cookie ? await contas.localizarSessao(banco, config, cookie) : null;
    if (sessao) {
      req.sessao = sessao;
      if (sessao.usuarioId) {
        const usuario = await contas.carregarUsuario(banco, sessao.usuarioId);
        if (usuario?.is_active) {
          req.usuario = usuario;
          // Renovar também o prazo no navegador, não apenas a linha do banco.
          // A assinatura, o ID, o CSRF e os atributos do cookie não mudam.
          if (await contas.renovarSessao(banco, config, sessao)) {
            gravarCookie(res, config, cookie, config.diasDeSessao * 86_400);
          }
        } else {
          await contas.destruirSessao(banco, sessao.idHash);
          req.sessao = null;
        }
      }
    }
    // Daqui em diante, o dominio sabe quem esta pedindo (dominio/autor.js).
    pedidoAtual.run({ usuario: req.usuario }, next);
  };
}

/**
 * Quem ainda nao entrou precisa de uma sessao para o formulario de login ter CSRF.
 * Ela dura pouco (contas.DURACAO_ANONIMA_MS): cada visita de robo a tela de entrar
 * cria uma linha, e com 14 dias de vida elas se acumulariam no banco.
 */
export async function garantirSessao(req, res, { config, banco }) {
  if (req.sessao) return req.sessao;
  const nova = await contas.criarSessao(banco, config, null);
  gravarCookie(res, config, nova.cookie, Math.floor(contas.DURACAO_ANONIMA_MS / 1000));
  req.sessao = { idHash: nova.idHash, usuarioId: null, csrf: nova.csrf };
  return req.sessao;
}

/** Entrou: troca a sessao anonima por uma nova, ja com a conta (evita fixacao de sessao). */
export function descreverDispositivo(agente) {
  const ua=String(agente||"").slice(0,512);
  if(!ua)return "Dispositivo não identificado";
  const navegador=/Edg(?:A|iOS)?\//.test(ua)?"Edge":/OPR\//.test(ua)?"Opera":/Firefox|FxiOS/.test(ua)?"Firefox":/Chrome|CriOS/.test(ua)?"Chrome":/Safari\//.test(ua)?"Safari":"Outro navegador";
  const sistema=/Android/.test(ua)?"Android":/iPhone|iPad|iPod/.test(ua)?"iOS":/Windows/.test(ua)?"Windows":/Macintosh|Mac OS/.test(ua)?"macOS":/Linux/.test(ua)?"Linux":"Sistema não identificado";
  return navegador+" · "+sistema;
}
export function adotarSessao(req,res,config,nova,usuarioId){
  gravarCookie(res, config, nova.cookie, config.diasDeSessao * 86_400);
  req.sessao = { idHash: nova.idHash, usuarioId, csrf: nova.csrf };
  return req.sessao;
}

export async function encerrarSessao(req, res, { config, banco }) {
  if (req.sessao) await contas.destruirSessao(banco, req.sessao.idHash);
  gravarCookie(res, config, "", 0);
  req.sessao = null;
  req.usuario = null;
}

// ----------------------------------------------------------------------- CSRF

function iguais(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Todo pedido que altera algo precisa trazer o token da sessao — e vir do
 * proprio site. Sao duas camadas: o token (que um site de fora nao conhece) e a
 * checagem de origem (que o navegador faz por nos).
 */
export function verificarCsrf() {
  return (req, res, next) => {
    if (METODOS_SEGUROS.has(req.method)) return next();

    const origem = req.headers.origin;
    if (origem && origem !== "null") {
      let host = null;
      try {
        host = new URL(origem).host;
      } catch {
        /* origem ilegivel: cai na recusa abaixo */
      }
      if (host !== req.headers.host) return recusar(req, res);
    }
    if (req.headers["sec-fetch-site"] === "cross-site") return recusar(req, res);

    const enviado = req.body?._csrf ?? req.headers["x-csrf-token"];
    const esperado = req.sessao?.csrf;
    if (!esperado || !enviado || !iguais(enviado, esperado)) return recusar(req, res);
    next();
  };
}

function recusar(req, res) {
  if (ehChamadaDeFundo(req)) return res.status(403).json({ ok: false, erro: "Sessão inválida. Recarregue a página." });
  return res.status(403).renderizar("paginas/403.html", {
    titulo: "Envio não confirmado",
    mensagem: "Não deu para confirmar que este envio veio da sua tela — a página pode ter ficado aberta por muito tempo. Volte, recarregue e tente de novo.",
  });
}

// ------------------------------------------------------------------- permissao

/** Chamada de fundo (fetch, EventSource): quem responde nao e uma pagina inteira. */
export function ehChamadaDeFundo(req) {
  return (
    req.path === "/eventos/" ||
    Boolean(req.query?.parcial) ||
    req.headers["x-requested-with"] === "fetch" ||
    String(req.headers.accept ?? "").includes("application/json")
  );
}

export function exigirLogin(req, res, next) {
  if (req.usuario) return next();
  if (ehChamadaDeFundo(req)) return res.status(401).json({ ok: false, erro: "Sessão expirada." });
  return res.redirect(`${url("entrar")}?next=${encodeURIComponent(req.originalUrl)}`);
}

function exigir(teste, mensagem) {
  return (req, res, next) => {
    if (!req.usuario) return exigirLogin(req, res, next);
    if (teste(req.usuario)) return next();
    if (ehChamadaDeFundo(req)) return res.status(403).json({ ok: false, erro: mensagem });
    return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem });
  };
}

// Ja exigem login, entao substituem exigirLogin — nao empilhar os dois.
//
// O template pode usar `pode_editar` e `pode_administrar` para nem mostrar o
// botao, mas quem garante a regra e sempre a rota. Esconder botao e
// conveniencia; barrar e seguranca.
export const exigirEdicao = exigir(podeEditar, "Sua conta só tem acesso de leitura.");

/**
 * Aba em desenvolvimento (Conexoes, Corporativo): quem nao a ve recebe 404, como
 * se a tela nao existisse — nem a existencia dela vaza. `req.veAba` vem do app.
 */
export const exigirAba = (aba) => (req, res, next) => {
  if (!req.usuario) return exigirLogin(req, res, next);
  if (req.veAba?.(aba)) return next();
  return res.status(404).renderizar("paginas/404.html", { titulo: "Não encontrado", mensagem: "Esta página não existe." });
};
export const exigirAdministracao = exigir(
  podeAdministrar,
  "Só quem administra o painel pode mexer em contas e acessos.",
);

// ----------------------------------------------------------- tentativas de login

/**
 * Limite de erros de senha. Sem ele, quem descobre o endereco do painel
 * (que estara na internet) pode testar senhas o dia inteiro.
 *
 * Duas chaves: (IP + usuario) barra quem insiste numa conta; so o IP barra
 * quem varre varias contas. Guardado em memoria: reiniciar o servidor zera, o
 * que e aceitavel para este porte.
 */
export class LimiteDeTentativas {
  #falhas = new Map();
  #ultimaFaxina = 0;

  constructor({ janelaMs = 15 * 60_000, porConta = 8, porIp = 40, maxChaves = 5_000 } = {}) {
    this.janelaMs = janelaMs;
    this.porConta = porConta;
    this.porIp = porIp;
    this.maxChaves = maxChaves;
  }

  /** Quantas chaves (IP e IP+conta) estao guardadas agora. */
  get tamanho() {
    return this.#falhas.size;
  }

  /**
   * As chaves so eram esquecidas quando consultadas de novo: quem varresse
   * milhares de nomes de usuario de milhares de enderecos deixaria tudo isso na
   * memoria para sempre. De tempos em tempos (e sempre que a lista cresce
   * demais), o que ja saiu da janela vai embora — e, se mesmo assim passar do
   * teto, as entradas mais antigas cedem lugar.
   */
  #faxina(agora) {
    const cheia = this.#falhas.size > this.maxChaves;
    if (!cheia && agora - this.#ultimaFaxina < this.janelaMs) return;
    this.#ultimaFaxina = agora;
    for (const chave of [...this.#falhas.keys()]) this.#recentes(chave, agora);
    let sobra = this.#falhas.size - this.maxChaves;
    if (sobra > 0) {
      // O Map guarda a ordem de insercao: as primeiras sao as mais antigas.
      for (const chave of this.#falhas.keys()) {
        if (sobra-- <= 0) break;
        this.#falhas.delete(chave);
      }
    }
  }

  #recentes(chave, agora) {
    const lista = (this.#falhas.get(chave) ?? []).filter((t) => agora - t < this.janelaMs);
    if (lista.length) this.#falhas.set(chave, lista);
    else this.#falhas.delete(chave);
    return lista;
  }

  bloqueado(ip, usuario, agora = Date.now()) {
    return (
      this.#recentes(`ip:${ip}`, agora).length >= this.porIp ||
      this.#recentes(`conta:${ip}|${String(usuario).toLowerCase()}`, agora).length >= this.porConta
    );
  }

  falhou(ip, usuario, agora = Date.now()) {
    this.#faxina(agora);
    for (const chave of [`ip:${ip}`, `conta:${ip}|${String(usuario).toLowerCase()}`]) {
      // Apaga e grava de novo: a chave vai para o fim da fila (a mais recente).
      const lista = [...this.#recentes(chave, agora), agora];
      this.#falhas.delete(chave);
      this.#falhas.set(chave, lista);
    }
  }

  acertou(ip, usuario) {
    this.#falhas.delete(`conta:${ip}|${String(usuario).toLowerCase()}`);
  }
}

/** Delegação da estrutura não libera as demais rotas administrativas. */
export function exigirOrganograma(req,res,next){
  if(!req.usuario)return exigirLogin(req,res,next);
  if(req.podeOrganograma)return next();
  const mensagem="Sua conta não tem autorização para editar o organograma.";
  return ehChamadaDeFundo(req)?res.status(403).json({ok:false,erro:mensagem}):res.status(403).renderizar("paginas/403.html",{titulo:"Sem permissão",mensagem});
}
