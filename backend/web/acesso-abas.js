import { ABAS_DO_PAINEL, abaPrincipal } from "../dominio/configuracao.js";
import { cadastroDe } from "./cadastros.js";

/** Uma barreira para páginas, formulários, ações e endereços antigos do mesmo módulo. */
export function abasDoCaminho(caminho) {
  const p = caminho.toLowerCase();
  if (p === "/" || /^\/visao(?:\/|$)/.test(p)) return ["visao"];
  if (/^\/areas-de-trabalho(?:\/|$)/.test(p)) return ["areas"];
  const cadastro = /^\/cadastro\/([^/]+)/.exec(p);
  if (cadastro) {
    let tipo; try { tipo = decodeURIComponent(cadastro[1]); } catch { return []; }
    return cadastroDe(tipo) ? [cadastroDe(tipo).aba] : [];
  }
  if (/^\/projetos\/\d+\/arquivos(?:\/|$)/.test(p)) return ["projetos", "arquivos"];
  const modulo = /^\/(agenda|demandas|projetos|arquivos|mural|chat|metricas|influenciadores|perfis|equipe|administracao|conexoes|esteira|pauta|fluxo|canais)(?:\/|$)/.exec(p)?.[1];
  if (modulo) return [modulo === "canais" ? "metricas" : abaPrincipal(modulo)];
  const pasta = /^\/media\/(trello|quadros|fundos|agenda|projetos|arquivos|chat|influenciadores)(?:\/|$)/.exec(p)?.[1];
  return pasta ? [{ trello: "demandas", quadros: "demandas", fundos: "demandas" }[pasta] || pasta] : [];
}

export function primeiroDestino(ve) {
  return ABAS_DO_PAINEL.find((a) => ve(a.aba))?.rota || "/contas/perfil/";
}

/** Assuntos podem carregar frases privadas. Só a sinalização de configuração é universal. */
export function abaDoAssunto(assunto) {
  if (assunto === "areas" || assunto.startsWith("area:")) return "areas";
  if (/^(?:quadro|cartao|lista|meus-quadros):/.test(assunto)) return "demandas";
  if (/^(?:conversa|chat):/.test(assunto) || assunto === "chat") return "chat";
  const chave = assunto.split(":")[0];
  return ({ canais: "metricas", metricas: "metricas", youtube: "metricas", rd_crm: "metricas", rd_conversas: "metricas", rd_marketing: "metricas", agenda: "agenda", itemagenda: "agenda", projetos: "projetos", projeto: "projetos", esteira: "projetos", pauta: "projetos", fluxo: "projetos", trabalho: "projetos", etapa: "projetos", arquivos: "arquivos", arquivo: "arquivos", influenciadores: "influenciadores", influenciador: "influenciadores", perfis: "perfis", perfil: "perfis", equipe: "equipe", responsavel: "equipe", mural: "mural", aviso: "mural", administracao: "administracao", visao: "visao" })[chave] || null;
}
