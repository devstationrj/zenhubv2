// O motor de templates (Nunjucks) e os filtros que as telas usam.
//
// A sintaxe e a mesma familia dos templates de antes ({% for %}, {% if %},
// {% extends %}, {% block %}), com uma diferenca de escrita nos filtros:
// era  d.prazo|date:"d/m/Y"  e agora e  d.prazo|data("d/m/Y").
//
// Tudo que entra num template e escapado por padrao; so o que sai de
// `linebreaks` (que escapa por conta propria) passa como HTML.

import { statSync } from "node:fs";
import path from "node:path";

import nunjucks from "nunjucks";

import { url } from "./rotas.js";

const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MESES_CURTOS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

const dois = (n) => String(n).padStart(2, "0");

/** Separa um valor de data (ou data e hora do banco, em UTC) nas suas partes, ja no fuso da empresa. */
function partesDe(valor, fuso) {
  const texto = String(valor).trim();

  // Dia so ("AAAA-MM-DD"): nao tem fuso, nao pode mudar de dia.
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (m) {
    const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return { ano, mes, dia, hora: 0, minuto: 0, segundo: 0, semana: new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay() };
  }

  // Hora so ("HH:MM[:SS]").
  m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(texto);
  if (m) return { ano: 0, mes: 1, dia: 1, hora: Number(m[1]), minuto: Number(m[2]), segundo: Number(m[3] ?? 0), semana: 0 };

  // Data e hora do banco: UTC, "AAAA-MM-DD HH:MM:SS.ffffff".
  const iso = texto.replace(" ", "T");
  const data = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(data.getTime())) return null;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(data).map((x) => [x.type, x.value]),
  );
  const [ano, mes, dia] = [Number(p.year), Number(p.month), Number(p.day)];
  return {
    ano, mes, dia, hora: Number(p.hour), minuto: Number(p.minute), segundo: Number(p.second),
    semana: new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay(),
  };
}

/** Formata como o filtro date do Django: d, j, m, n, Y, y, H, i, s, D, l, M, F. */
export function formatarData(valor, formato, fuso) {
  if (valor === null || valor === undefined || valor === "") return "";
  const p = partesDe(valor, fuso);
  if (!p) return "";
  const mapa = {
    d: dois(p.dia), j: String(p.dia), m: dois(p.mes), n: String(p.mes),
    Y: String(p.ano), y: dois(p.ano % 100),
    H: dois(p.hora), i: dois(p.minuto), s: dois(p.segundo),
    D: DIAS_CURTOS[p.semana], l: DIAS[p.semana], M: MESES_CURTOS[p.mes - 1], F: MESES[p.mes - 1],
  };
  return [...formato].map((c) => mapa[c] ?? c).join("");
}

function linebreaks(texto) {
  const limpo = nunjucks.lib.escape(String(texto ?? "").replace(/\r\n?/g, "\n"));
  const html = limpo
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
    .join("\n\n");
  return new nunjucks.runtime.SafeString(html);
}

/** Como o truncatechars do Django: o "…" conta no tamanho. */
function truncar(texto, n) {
  const chars = [...String(texto ?? "")];
  return chars.length <= n ? chars.join("") : `${chars.slice(0, Math.max(0, n - 1)).join("").trimEnd()}…`;
}

function numeroBr(valor, casas) {
  if (valor === null || valor === undefined || valor === "") return "";
  const n = Number(valor);
  if (!Number.isFinite(n)) return "";
  return n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

/**
 * @param {object} config
 * @returns {{ renderizar(nome, contexto): string }}
 */
export function criarMotorDeTemplates(config) {
  const carregador = new nunjucks.FileSystemLoader(config.pastaTemplates, { noCache: config.debug, watch: false });
  const env = new nunjucks.Environment(carregador, { autoescape: true, throwOnUndefined: false });

  env.addFilter("data", (v, formato = "d/m/Y") => formatarData(v, formato, config.fuso));
  env.addFilter("hora", (v, formato = "H:i") => formatarData(v, formato, config.fuso));
  env.addFilter("truncatechars", truncar);
  env.addFilter("linebreaks", linebreaks);
  env.addFilter("floatformat", (v, casas = 0) => numeroBr(v, casas));
  env.addFilter("pluralize", (n, sufixo = "s") => (Number(n) === 1 ? "" : sufixo));
  // O tamanho de um arquivo, para a tela: "1,2 MB", "340 KB".
  env.addFilter("tamanho", (bytes) => {
    const n = Number(bytes) || 0;
    if (n >= 1024 * 1024) return `${numeroBr(n / 1024 / 1024, 1)} MB`;
    if (n >= 1024) return `${Math.round(n / 1024)} KB`;
    return `${n} B`;
  });

  env.addGlobal("url", url);
  // Homologação (ZEN_AMBIENTE=hml): toda página mostra a faixa e o [HML] no título.
  env.addGlobal("ambiente_hml", config.ambiente === "hml");

  // Cache-busting sem numero manual: o endereco muda quando o arquivo muda.
  const versoes = new Map();
  env.addGlobal("estatico", (arquivo) => {
    let v = versoes.get(arquivo);
    if (v === undefined || config.debug) {
      try {
        v = Math.floor(statSync(path.join(config.pastaEstatica, arquivo)).mtimeMs).toString(36);
      } catch {
        v = "0";
      }
      versoes.set(arquivo, v);
    }
    return `/static/${arquivo}?v=${v}`;
  });

  return {
    renderizar: (nome, contexto) => env.render(nome, contexto),
    env,
  };
}
