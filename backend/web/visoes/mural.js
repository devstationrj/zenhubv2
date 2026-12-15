// O Mural: os avisos da empresa inteira, no enquadramento do portal do g1
// (03/11/2026): o destaque grande à esquerda, três importantes à direita e a
// esteira passando embaixo do destaque. Ler mora em dominio/mural.js; gravar passa
// por servicos (o aviso é um cadastro comum); o movimento é da ilha React
// frontend/fonte/mural.jsx.
//
// É a aba da empresa inteira: toda conta logada entra. Publicar é de quem faz
// parte do Corporativo (vê essa aba) ou cuida do Mural (administra, ou está numa
// equipe que edita o Mural); mexer num aviso é de quem o escreveu ou de quem cuida
// (404 para os outros); fixar, só de quem cuida.

import { createHash } from "node:crypto";
import * as mural from "../../dominio/mural.js";
import { ROTAS, url } from "../rotas.js";
import { exigirAba, exigirLogin } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { fluxoDeCriacao, fluxoDeEdicao, fluxoDeExclusao } from "./crud.js";
import { idDe, naoEncontrado, paginaOuBloco } from "./comum.js";

/** Quem não publica recebe 403 — a tela existe, só não é dele. */
const exigirPublicacao = (req, res, next) => {
  if (!req.usuario) return exigirLogin(req, res, next);
  if (mural.podePublicarNoMural(req.usuario, req.veAba)) return next();
  return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: "Só quem faz parte do Corporativo ou de uma equipe que edita o Mural publica nele." });
};

/** Fixar é de quem cuida do Mural (quem administra ou está numa equipe que o edita). */
const exigirCuidadoDoMural = (req, res, next) => {
  if (!req.usuario) return exigirLogin(req, res, next);
  if (mural.cuidaDoMural(req.usuario)) return next();
  return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: "Só quem cuida do Mural fixa avisos." });
};

const revisaoAviso=a=>createHash("sha256").update(JSON.stringify([a.titulo,a.texto,a.capa,a.atualizado_em])).digest("hex");
export function registrarMural(app, ctx) {
  const { banco, hub } = ctx;

  const ficha = {
    chave: "aviso",
    definicao: "aviso",
    aba: "mural",
    singular: "aviso",
    artigo: "o",
    volta: "mural",
    imagemPropria: { campo: "capa", pasta: "mural" },
    tituloNovo: "Novo aviso no mural",
    subtituloNovo: "para a empresa inteira",
    podeMexer: async (req, instancia) => mural.podeMexerNoAviso(req.usuario, instancia),
    texto: (o) => o.titulo,
    descreve: (o, fuso) => `publicado em ${formatarData(o.criado_em, "d/m/Y", fuso)}`,
    urlExcluir: (id) => url("excluir_aviso", id),
    voltarDaExclusao: () => url("mural"),
    destinoDepoisDeEditar: (id) => url("ver_aviso", id),
    arquivos: async (id) => {
      const a = await banco.um("SELECT capa FROM core_aviso WHERE id = ?", [id]);
      return a?.capa ? [a.capa] : [];
    },
    async aoCriar({ id, req }) {
      await banco.executar("UPDATE core_aviso SET criado_por_id = ? WHERE id = ?", [req.usuario.id, id]);
    },
  };

  const dadosComuns = (req) => ({
    aba: "mural",
    pode_publicar: mural.podePublicarNoMural(req.usuario, req.veAba),
    cuida_do_mural: mural.cuidaDoMural(req.usuario),
  });

  app.get(ROTAS.mural, exigirAba("mural"), async (req, res) => {
    const lista = await mural.avisos(banco, req.usuario);
    return paginaOuBloco(req, res, {
      pagina: "paginas/mural.html",
      blocos: { principal: "parciais/_mural.html" },
      dados: {
        ...dadosComuns(req),
        titulo: "Comunicados",
        subtitulo: "o que a empresa inteira precisa saber",
        total: lista.length,
        palco: mural.dadosDoPalco(lista, (id) => url("ver_aviso", id)),
      },
    });
  });

  // "novo" antes de ":pk": senão /mural/novo/ cairia no detalhe.
  app.route(ROTAS.criar_aviso).all(exigirAba("mural"), exigirPublicacao, fluxoDeCriacao(ctx, ficha));

  app.get(ROTAS.ver_aviso, exigirAba("mural"), async (req, res) => {
    const id = idDe(req.params.pk);
    const aviso = id ? await mural.avisoPorId(banco, req.usuario, id) : null;
    if (!aviso) return naoEncontrado(res);
    const revisao=revisaoAviso(aviso);
    const leu=Boolean(await banco.um("SELECT 1 AS sim FROM core_zen_aviso_leitura WHERE aviso_id=? AND usuario_id=? AND revisao=?",[id,req.usuario.id,revisao]));
    const leitores=mural.podeMexerNoAviso(req.usuario,aviso)?Number((await banco.um("SELECT COUNT(*) AS n FROM core_zen_aviso_leitura l JOIN auth_user u ON u.id=l.usuario_id WHERE l.aviso_id=? AND l.revisao=? AND u.is_active=1",[id,revisao])).n):null;
    return paginaOuBloco(req, res, {
      pagina: "paginas/aviso_detalhe.html",
      blocos: { principal: "parciais/_aviso_detalhe.html" },
      dados: {
        ...dadosComuns(req),
        titulo: aviso.titulo,
        subtitulo: "aviso para toda a empresa",
        aviso,revisao,leu,leitores,
      },
    });
  });

  app.post("/mural/:pk/confirmar-leitura/",exigirAba("mural"),async(req,res)=>{
    const id=idDe(req.params.pk),a=id?await mural.avisoPorId(banco,req.usuario,id):null;
    if(!a)return naoEncontrado(res);
    const revisao=revisaoAviso(a);
    if(req.body.revisao!==revisao)return res.status(409).type("text/plain").send("Comunicado atualizado. Abra a versão atual.");
    await banco.executar("INSERT INTO core_zen_aviso_leitura(aviso_id,usuario_id,revisao,lido_em) VALUES (?,?,?,?) ON CONFLICT(aviso_id,usuario_id,revisao) DO NOTHING",[id,req.usuario.id,revisao,new Date().toISOString()]);
    return res.redirect(303,url("ver_aviso",id));
  });
  app.route(ROTAS.editar_aviso).all(exigirAba("mural"), exigirPublicacao, fluxoDeEdicao(ctx, ficha));
  app.route(ROTAS.excluir_aviso).all(exigirAba("mural"), exigirPublicacao, fluxoDeExclusao(ctx, ficha));

  app.post(ROTAS.fixar_aviso, exigirAba("mural"), exigirCuidadoDoMural, async (req, res) => {
    const id = idDe(req.params.pk);
    const r = id ? await mural.alternarFixado(banco, id) : null;
    if (r === null) return naoEncontrado(res);
    hub.publicarVarios(["mural", "visao"]);
    return res.redirect(url("ver_aviso", id));
  });
}
