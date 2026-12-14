// Avisos no celular com o site fechado (Web Push, 26/10/2026).
//
// Cada aparelho que a pessoa autoriza ("Avisar neste aparelho", na gaveta do sino)
// gera um endereco de entrega, guardado em core_pushinscricao. O servidor assina
// cada aviso com o par de chaves VAPID do .env (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
// VAPID_SUBJECT) — gere um com `node backend/cli.js gerar-chaves-push`. Sem as
// chaves, nada quebra: o botao diz que o recurso esta desligado e enviar nao faz nada.
// O conteudo do aviso e so titulo, texto e link — o service worker (static/js/sw.js)
// o mostra, e nao o mostra se o Zen Plus ja esta aberto e visivel naquele aparelho.

import webpush from "web-push";

import { agoraParaBanco } from "../dominio/tempo.js";

const MAX_APARELHOS_POR_CONTA = 10;

/**
 * Os servicos de push dos navegadores (revisao de seguranca de 11/11/2026). O endereco
 * vem do navegador da pessoa, e o servidor manda um POST para ele a cada aviso: sem esta
 * lista, uma conta poderia inscrever um endereco interno ou de terceiros e fazer o
 * servidor chama-lo. Chrome, Edge novo, Brave e Opera usam o FCM; Firefox, a Mozilla;
 * Safari, a Apple; Edge antigo, o WNS da Microsoft.
 */
const HOSTS_DE_PUSH = [
  /^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];

function ehServicoDePush(endereco) {
  try {
    const u = new URL(endereco);
    return u.protocol === "https:" && !u.port && !u.username && HOSTS_DE_PUSH.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

export function gerarChaves() {
  return webpush.generateVAPIDKeys();
}

export function criarPush({ env, banco, registrar = console }) {
  const chavePublica = String(env.VAPID_PUBLIC_KEY ?? "").trim();
  const chavePrivada = String(env.VAPID_PRIVATE_KEY ?? "").trim();
  const assunto = String(env.VAPID_SUBJECT ?? "").trim() || "mailto:central@zen.local";
  const ativo = Boolean(chavePublica && chavePrivada);
  if (ativo) webpush.setVapidDetails(assunto, chavePublica, chavePrivada);

  const push = {
    ativo,
    chavePublica,
    /** Quem entrega de verdade (os testes trocam por uma funcao que so anota). */
    transportar: (inscricao, corpo) => webpush.sendNotification(inscricao, corpo, { TTL: 86_400 }),

    /** Guarda (ou renova) a inscricao de um aparelho desta conta. */
    async inscrever(usuarioId, { endpoint, p256dh, auth, aparelho = "" }) {
      const e = String(endpoint ?? "").trim();
      if (!/^https:\/\/\S{10,990}$/.test(e) || !ehServicoDePush(e) || !p256dh || !auth) return false;
      const ja = await banco.um("SELECT id FROM core_pushinscricao WHERE endpoint = ?", [e]);
      if (ja) {
        await banco.executar("UPDATE core_pushinscricao SET usuario_id = ?, p256dh = ?, auth = ?, aparelho = ? WHERE id = ?", [usuarioId, String(p256dh).slice(0, 200), String(auth).slice(0, 100), String(aparelho).slice(0, 200), ja.id]);
        return true;
      }
      const n = Number((await banco.um("SELECT COUNT(*) AS n FROM core_pushinscricao WHERE usuario_id = ?", [usuarioId])).n);
      if (n >= MAX_APARELHOS_POR_CONTA) {
        // Solta o mais antigo: a pessoa trocou de celular mais vezes do que cabe.
        const velho = await banco.um("SELECT id FROM core_pushinscricao WHERE usuario_id = ? ORDER BY id LIMIT 1", [usuarioId]);
        if (velho) await banco.executar("DELETE FROM core_pushinscricao WHERE id = ?", [velho.id]);
      }
      await banco.inserir("core_pushinscricao", { usuario_id: usuarioId, endpoint: e, p256dh: String(p256dh).slice(0, 200), auth: String(auth).slice(0, 100), aparelho: String(aparelho).slice(0, 200), criada_em: agoraParaBanco() }, { retorno: null });
      return true;
    },

    /** Tira a inscricao de um aparelho desta conta. */
    async sair(usuarioId, endpoint) {
      const r = await banco.executar("DELETE FROM core_pushinscricao WHERE usuario_id = ? AND endpoint = ?", [usuarioId, String(endpoint ?? "")]);
      return Boolean(r.alterados);
    },

    /** Quantos aparelhos a conta tem inscritos. */
    async aparelhosDe(usuarioId) {
      return Number((await banco.um("SELECT COUNT(*) AS n FROM core_pushinscricao WHERE usuario_id = ?", [usuarioId])).n);
    },

    /**
     * Manda o aviso a todos os aparelhos das contas. Nunca lanca: uma entrega que
     * falha e registrada, e um endereco que o navegador cancelou (404/410) e apagado.
     * `dados` = { titulo, texto, link, tag }.
     */
    async enviar(contas, dados) {
      const destino = [...new Set((contas ?? []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];
      if (!ativo || !destino.length) return 0;
      const inscricoes = await banco.consultar(`SELECT i.id,i.usuario_id,i.endpoint,i.p256dh,i.auth FROM core_pushinscricao i WHERE i.usuario_id IN (${destino.map(() => "?").join(",")}) AND NOT EXISTS (SELECT 1 FROM core_notificacao_preferencia p WHERE p.usuario_id=i.usuario_id AND p.silencio_ate>?)`, [...destino,Date.now()]);
      if (!inscricoes.length) return 0;
      const corpo = JSON.stringify({
        titulo: String(dados.titulo ?? "Zen Plus").slice(0, 80),
        texto: String(dados.texto ?? "").slice(0, 240),
        link: String(dados.link ?? "/").slice(0, 240),
        tag: String(dados.tag ?? "central-zen").slice(0, 60),
      });
      let entregues = 0;
      await Promise.all(inscricoes.map(async (i) => {
        // Inscricao antiga fora dos servicos de push dos navegadores: nunca recebe.
        if (!ehServicoDePush(i.endpoint)) return;
        try {
          await push.transportar({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, corpo);
          entregues++;
        } catch (erro) {
          const codigo = erro?.statusCode;
          if (codigo === 404 || codigo === 410) await banco.executar("DELETE FROM core_pushinscricao WHERE id = ?", [i.id]).catch(() => {});
          // Bibliotecas podem incluir endpoint, chaves e corpo na mensagem do erro.
          // O log operacional guarda somente a conta e um codigo HTTP valido.
          else registrar.warn(`[push] entrega falhou para a conta ${i.usuario_id}: ${Number.isInteger(codigo) && codigo >= 100 && codigo <= 599 ? codigo : "erro de transporte"}`);
        }
      }));
      return entregues;
    },
  };
  return push;
}
