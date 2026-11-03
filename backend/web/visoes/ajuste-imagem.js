// Ajustar o enquadramento de uma imagem personalizada (03/11/2026): a tela
// /imagens/ajustar/?arquivo=<caminho em media/>&next=<para onde voltar>. Mostra a
// imagem em três recortes (paisagem, quadrado e redondo), a pessoa arrasta o ponto
// de foco e aproxima; salvar grava em core_ajusteimagem (dominio/ajuste-imagem.js).
//
// Quem ajusta: quem edita o trabalho (Marketing, Administração), e, nas capas do
// Mural, quem publica nele. A imagem precisa existir em media/ — não se ajusta o que
// não está lá, nem caminho fora da pasta.

import { access } from "node:fs/promises";
import path from "node:path";

import * as ajustes from "../../dominio/ajuste-imagem.js";
import { podePublicarNoMural } from "../../dominio/mural.js";
import { podeEditar } from "../../dominio/permissoes.js";
import { ROTAS, caminhoSeguro, url } from "../rotas.js";
import { exigirLogin } from "../seguranca.js";

function podeAjustar(req, arquivo) {
  if (podeEditar(req.usuario)) return true;
  return arquivo.startsWith("mural/") && podePublicarNoMural(req.usuario, req.veAba);
}

export function registrarAjusteDeImagem(app, ctx) {
  const { banco, config, hub } = ctx;

  async function abrir(req, res) {
    const arquivo = String(req.query.arquivo ?? req.body?.arquivo ?? "");
    if (!ajustes.caminhoValido(arquivo)) return res.status(404).renderizar("erros/404.html", { titulo: "Não encontrado", mensagem: "Essa imagem não existe." });
    if (!podeAjustar(req, arquivo)) return res.status(403).renderizar("erros/403.html", { titulo: "Sem permissão", mensagem: "Você não pode ajustar esta imagem." });
    try { await access(path.join(config.pastaMidia, arquivo)); } catch { return res.status(404).renderizar("erros/404.html", { titulo: "Não encontrado", mensagem: "Essa imagem não existe." }); }
    return arquivo;
  }

  app.get(ROTAS.ajustar_imagem, exigirLogin, async (req, res) => {
    const arquivo = await abrir(req, res);
    if (typeof arquivo !== "string") return undefined;
    return res.renderizar("paginas/ajustar_imagem.html", {
      titulo: "Ajustar a imagem",
      subtitulo: "arraste para escolher o que fica no centro e aproxime se quiser",
      arquivo,
      ajuste: await ajustes.obter(banco, arquivo),
      zoom_minimo: ajustes.ZOOM_MINIMO,
      zoom_maximo: ajustes.ZOOM_MAXIMO,
      voltar_para: caminhoSeguro(req.query.next, url("visao_geral")),
    });
  });

  app.post(ROTAS.ajustar_imagem, exigirLogin, async (req, res) => {
    const arquivo = await abrir(req, res);
    if (typeof arquivo !== "string") return undefined;
    const ajuste = ajustes.ajusteValido(req.body);
    if (!ajuste) return res.status(400).renderizar("erros/404.html", { titulo: "Ajuste inválido", mensagem: "O foco vai de 0 a 100 e o zoom de 100 a 250." });
    await ajustes.salvar(banco, arquivo, ajuste);
    // Toda tela recarrega os blocos com imagens: o mapa de ajustes vai no <body>, e o
    // enquadramento.js reaplica em cada bloco que o tempo real troca.
    hub.publicarVarios(["mural", "projetos", "arquivos", "influenciadores", "equipe", "visao"]);
    return res.redirect(caminhoSeguro(req.body.next, url("visao_geral")));
  });
}
