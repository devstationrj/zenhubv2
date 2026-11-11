// Pesquisa anônima (10/11/2026). A página é pública: quem responde não entra com
// conta, e é isso que garante o anonimato. O painel de resultados é só de quem administra.
//
// Nada do envio vai para o log (nem as notas, nem o comentário). A trava de "uma
// resposta por mês" é um cookie no navegador: guardar IP ou conta para conferir
// quebraria o anonimato. O limite por IP (contra robô) fica só na memória.

import * as pesquisa from "../../dominio/pesquisa.js";
import { pizza } from "../graficos.js";
import { ROTAS, url } from "../rotas.js";
import { LimiteDeTentativas, exigirAdministracao, garantirSessao } from "../seguranca.js";

/** Respostas por hora vindas do mesmo endereço de internet (o escritório inteiro conta como um). */
const LIMITE_POR_HORA = 60;

const COOKIE = "pesquisa_respondida";
const ERRO_DE_LIMITE = "Muitos envios seguidos deste endereço. Espere um pouco e tente de novo.";

function cicloDoCookie(req) {
  const achado = new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9]{4}-[0-9]{2})`).exec(req.headers.cookie ?? "");
  return achado?.[1] ?? null;
}

/** Segundos até a virada do mês (o cookie vence com o ciclo). */
function ateOFimDoMes(ciclo) {
  const [ano, mes] = ciclo.split("-").map(Number);
  const fim = Date.UTC(ano, mes, 1, 3); // meia-noite de Brasília do dia 1 seguinte
  return Math.max(60, Math.floor((fim - Date.now()) / 1000));
}

export function registrarPesquisa(app, ctx) {
  const { banco, config } = ctx;
  // 60 por hora por endereço: a equipe responde do mesmo Wi-Fi (o mesmo IP para todos), e
  // com 5 a sexta pessoa do escritório ficava barrada. Continua segurando um robô.
  const limite = ctx.limiteDaPesquisa ?? new LimiteDeTentativas({ janelaMs: 60 * 60_000, porConta: LIMITE_POR_HORA, porIp: LIMITE_POR_HORA });

  const tela = async (req, res) => {
    const sessao = await garantirSessao(req, res, { config, banco });
    res.locals.csrf = sessao.csrf;
    const ciclo = pesquisa.cicloAtual(config.fuso);
    let erros = {};
    let erroGeral = "";
    let valores = {};
    let feito = cicloDoCookie(req) === ciclo;
    let agora = false;
    // Oculta pela Administração: a página diz que está fechada e nada é gravado.
    if (!(await pesquisa.estaAberta(banco))) return res.renderizar("contas/pesquisa.html", { fechada: true });

    if (req.method === "POST" && !feito) {
      const r = pesquisa.validar(req.body);
      valores = r.valores;
      erros = r.erros;
      if (limite.bloqueado(req.ip, "pesquisa")) {
        erroGeral = ERRO_DE_LIMITE;
      } else if (!Object.keys(erros).length) {
        limite.falhou(req.ip, "pesquisa");
        await pesquisa.gravar(banco, ciclo, valores);
        const partes = [`${COOKIE}=${ciclo}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${ateOFimDoMes(ciclo)}`];
        if (config.producao) partes.push("Secure");
        res.append("Set-Cookie", partes.join("; "));
        feito = true;
        agora = true;
      } else {
        erroGeral = "Faltou responder alguma pergunta. Confira as marcadas abaixo.";
      }
    }

    return res.status(erroGeral === ERRO_DE_LIMITE ? 429 : (erroGeral ? 400 : 200)).renderizar("contas/pesquisa.html", {
      feito, agora, erros, erroGeral, valores, planos: pesquisa.PLANOS, limite_comentario: pesquisa.TAMANHO_DO_COMENTARIO,
      erros_json: JSON.stringify(erros), valores_json: JSON.stringify(valores),
    });
  };
  app.route(ROTAS.pesquisa).get(tela).post(tela);

  app.get(ROTAS.pesquisa_resultados, exigirAdministracao, async (req, res) => {
    const r = await pesquisa.resultados(banco, String(req.query.ciclo ?? pesquisa.cicloAtual(config.fuso)));
    if (r.mostrar) r.pizza_plano = pizza(r.plano, { unidade: "respostas" });
    return res.renderizar("paginas/pesquisa_resultados.html", {
      aba: "metricas", titulo: "Pesquisa anônima", subtitulo: r.nome, r, aberta: await pesquisa.estaAberta(banco),
    });
  });

  // Mostrar ou ocultar a pesquisa (botão na Administração e no painel de resultados).
  app.post(ROTAS.pesquisa_visibilidade, exigirAdministracao, async (req, res) => {
    const aberta = req.body.aberta === "1";
    await pesquisa.definirAberta(banco, aberta);
    ctx.registrar.log(`[administracao] ${req.usuario.username} ${aberta ? "abriu" : "ocultou"} a pesquisa anônima`);
    ctx.hub.publicar("administracao");
    const volta = req.body.volta === "resultados" ? url("pesquisa_resultados") : `${url("administracao")}#pesquisa`;
    return res.redirect(volta);
  });

  app.get(ROTAS.pesquisa_csv, exigirAdministracao, async (req, res) => {
    const r = await pesquisa.resultados(banco, String(req.query.ciclo ?? ""));
    if (!r.mostrar) return res.status(404).type("text/plain").send("Poucas respostas para mostrar sem identificar ninguém.");
    res.set("Cache-Control", "private, no-store");
    res.attachment(`pesquisa-${r.ciclo}.csv`);
    return res.type("text/csv; charset=utf-8").send(`﻿${r.csv}`);
  });
}
