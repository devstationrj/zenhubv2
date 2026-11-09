// Avisos no celular (Web Push, 26/10/2026): a chave publica (para o navegador se
// inscrever), inscrever/soltar este aparelho e o service worker na raiz do site.
// A inscricao e da conta logada; ninguem inscreve aparelho em nome de outro.

import path from "node:path";

import { ROTAS } from "../rotas.js";
import { exigirLogin } from "../seguranca.js";

export function registrarPush(app, ctx) {
  const { push, config } = ctx;

  app.get(ROTAS.push_chave, exigirLogin, (req, res) => {
    res.json({ ativo: Boolean(push?.ativo), chave: push?.ativo ? push.chavePublica : "" });
  });

  app.post(ROTAS.push_inscrever, exigirLogin, async (req, res) => {
    if (!push?.ativo) return res.status(503).json({ ok: false, erro: "Os avisos no celular estão desligados neste servidor." });
    const ok = await push.inscrever(req.usuario.id, {
      endpoint: req.body.endpoint, p256dh: req.body.p256dh, auth: req.body.auth,
      aparelho: String(req.headers["user-agent"] ?? "").slice(0, 200),
    });
    if (!ok) return res.status(422).json({ ok: false, erro: "Inscrição inválida." });
    return res.json({ ok: true, aparelhos: await push.aparelhosDe(req.usuario.id) });
  });

  app.post(ROTAS.push_sair, exigirLogin, async (req, res) => {
    if (push) await push.sair(req.usuario.id, req.body.endpoint);
    return res.status(204).end();
  });

  // O manifesto do aplicativo: e o que torna o Zen Plus instalavel na tela inicial do
  // celular (no iPhone, condicao para os avisos chegarem). Publico, como o sw.js.
  app.get(ROTAS.manifesto, (req, res) => {
    res.set({ "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "no-cache" });
    res.sendFile(path.join(config.pastaEstatica, "manifest.webmanifest"));
  });

  // O service worker vive em /sw.js (escopo "/"): sem cache longo, para uma versao
  // nova valer no proximo carregamento.
  app.get(ROTAS.service_worker, (req, res) => {
    res.set({ "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-cache", "Service-Worker-Allowed": "/" });
    res.sendFile(path.join(config.pastaEstatica, "js", "sw.js"));
  });
}
