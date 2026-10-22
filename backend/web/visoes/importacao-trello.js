import { confirmarImportacao, prepararImportacao } from "../../dominio/importacao-trello.js";
import { acessoAoQuadro, acessoPeloCartao, criarGravacoesDosQuadros } from "../../dominio/quadros.js";
import { importarUmaMidia, midiasDoQuadro, prepararMidiasAntigas, removerMidiaTrello } from "../../dominio/midias-trello.js";
import { apagarImagem } from "../uploads.js";
import { ROTAS, url } from "../rotas.js";
import { exigirLogin } from "../seguranca.js";
import { idDe, naoEncontrado } from "./comum.js";

export function registrarImportacaoTrello(app, { banco, hub, config, env }) {
  let transferencias = 0;
  app.route(ROTAS.importar_trello).get(exigirLogin, tratar).post(exigirLogin, tratar);
  async function tratar(req, res) {
    let erro = "", previa = null;
    if (req.method === "POST") {
      try {
        if (req.body.confirmar === "1") {
          const r = await confirmarImportacao(banco, hub, req.usuario.id, req.body.token);
          await prepararMidiasAntigas(banco, r.quadroId, req.usuario.id);
          if ((await midiasDoQuadro(banco, r.quadroId)).some((a) => ["pendente", "erro", "baixando"].includes(a.estado))) return res.redirect(url("midias_trello", r.quadroId));
          return res.redirect(`${url("quadro", r.quadroId)}?importado=${r.jaImportado ? "existente" : "novo"}`);
        }
        if (req.erroImportacao) throw new Error(req.erroImportacao);
        if (!req.importacaoTrello) throw new Error("Escolha o arquivo JSON exportado do quadro no Trello.");
        previa = await prepararImportacao(banco, req.usuario.id, req.importacaoTrello);
      } catch (e) {
        // Erros esperados nao exibem o conteudo do arquivo nem informacoes do banco.
        if (/JSON|quadro|listas|cartões|identificação|incompleto|limite|prévia|Selecione|Escolha|Envie|Exporte|exportação/.test(e.message)) erro = e.message;
        else throw e;
      }
    }
    return res.status(erro ? 422 : 200).renderizar("paginas/importar_trello.html", {
      aba: "demandas", titulo: "Trazer do Trello", subtitulo: "Importe um quadro completo e mantenha uma cópia da exportação original", erro, previa,
    });
  }
  app.get(ROTAS.exportar_trello_original, exigirLogin, async (req, res) => {
    const a = await acessoAoQuadro(banco, req.usuario, idDe(req.params.pk));
    if (!a) return naoEncontrado(res);
    if (!a.pode_gerir) return res.status(403).end();
    const registro = await banco.um("SELECT conteudo FROM core_importacaotrello WHERE quadro_id = ? AND usuario_id = ?", [a.quadro.id, req.usuario.id]);
    if (!registro) return naoEncontrado(res);
    return res.type("application/json").attachment(`trello-original-${a.quadro.id}.json`).send(registro.conteudo);
  });
  async function importacaoDaConta(req) {
    const id = idDe(req.params.pk);
    return id && banco.um(`SELECT q.id, q.nome FROM core_quadro q JOIN core_importacaotrello i ON i.quadro_id = q.id
      WHERE q.id = ? AND q.dono_id = ? AND i.usuario_id = ?`, [id, req.usuario.id, req.usuario.id]);
  }
  app.get(ROTAS.midias_trello, exigirLogin, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const quadro = await importacaoDaConta(req);
    if (!quadro) return naoEncontrado(res);
    await prepararMidiasAntigas(banco, quadro.id, req.usuario.id);
    const anexos = await midiasDoQuadro(banco, quadro.id);
    if (req.query.formato === "json") return res.json({ anexos });
    return res.renderizar("paginas/trello_midias.html", {
      aba: "demandas", titulo: "Fotos e mídias do Trello", subtitulo: quadro.nome, quadro, anexos,
      credenciais_servidor: Boolean(req.usuario.is_superuser && env?.TRELLO_KEY && env?.TRELLO_TOKEN),
    });
  });
  app.post(ROTAS.baixar_midia_trello, exigirLogin, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const quadro = await importacaoDaConta(req), anexo = idDe(req.params.anexo);
    if (!quadro || !anexo) return naoEncontrado(res);
    // Credenciais da integração só podem ser usadas pelo administrador; os demais usam as próprias.
    const usarServidor = req.body.servidor === "1" && req.usuario.is_superuser;
    const key = usarServidor ? env?.TRELLO_KEY : String(req.body.key ?? "").trim();
    const token = usarServidor ? env?.TRELLO_TOKEN : String(req.body.token ?? "").trim();
    if (transferencias >= 2) return res.status(429).json({ erro: "Há outras transferências em andamento. Tente novamente em instantes." });
    transferencias++;
    try {
      const r = await importarUmaMidia(banco, hub, req.usuario.id, quadro.id, anexo, { pastaMidia: config.pastaMidia, key, token });
      if (r.inexistente) return naoEncontrado(res);
      if (r.ocupado) return res.status(409).json({ erro: "Este arquivo já está sendo transferido. Aguarde um minuto antes de tentar novamente." });
      return res.json(r);
    } finally { transferencias--; }
  });
  app.post(ROTAS.excluir_midia_trello, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk), anexo = idDe(req.params.anexo);
    const acesso = id && anexo && await acessoPeloCartao(banco, req.usuario, id);
    if (!acesso) return naoEncontrado(res);
    if (!acesso.pode_editar) return res.status(403).end();
    const arquivo = await removerMidiaTrello(banco, id, anexo);
    if (!arquivo) return naoEncontrado(res);
    await apagarImagem(config.pastaMidia, arquivo);
    await criarGravacoesDosQuadros({ banco, hub }).avisar(acesso.quadro.id, { cartaoId: id });
    return res.redirect(url("cartao_detalhe", id));
  });
}
