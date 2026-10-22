import { confirmarImportacao, prepararImportacao } from "../../dominio/importacao-trello.js";
import { acessoAoQuadro } from "../../dominio/quadros.js";
import { ROTAS, url } from "../rotas.js";
import { exigirLogin } from "../seguranca.js";
import { idDe, naoEncontrado } from "./comum.js";

export function registrarImportacaoTrello(app, { banco, hub }) {
  app.route(ROTAS.importar_trello).get(exigirLogin, tratar).post(exigirLogin, tratar);
  async function tratar(req, res) {
    let erro = "", previa = null;
    if (req.method === "POST") {
      try {
        if (req.body.confirmar === "1") {
          const r = await confirmarImportacao(banco, hub, req.usuario.id, req.body.token);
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
}
