import * as contas from "../../dominio/contas.js";
import { iniciaisDe } from "../../dominio/equipes.js";
import { podeMexerNaConta } from "../../dominio/permissoes.js";
import * as repositorio from "../../dominio/repositorio.js";
import { ROTAS, url } from "../rotas.js";
import { exigirAdministracao } from "../seguranca.js";
import { apagarImagem, conferirImagem, guardarImagem } from "../uploads.js";
import { idDe, naoEncontrado } from "./comum.js";
import { registrarAuditoria } from "../auditoria.js";

/** Atualiza somente a foto, sem reenviar os dados de acesso da pessoa. */
export function registrarFotoDePessoa(app, { banco, config, hub, registrar }) {
  app.route(ROTAS.foto_pessoa).get(exigirAdministracao, tratar).post(exigirAdministracao, tratar);
  async function tratar(req, res) {
    const id = idDe(req.params.pk);
    let pessoa = id ? await repositorio.obter(banco, "responsavel", id) : null;
    if (!pessoa) return naoEncontrado(res);
    const conta = pessoa.usuario_id ? await contas.carregarUsuario(banco, pessoa.usuario_id) : null;
    if (conta && !podeMexerNaConta(req.usuario, conta)) {
      return res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: "Só um superusuário mexe na conta de outro superusuário." });
    }
    const erros = [];
    let conflitou = false;
    if (req.method === "POST") {
      let plano = null;
      if (req.arquivoRecusado) erros.push(req.arquivoRecusado);
      else if (req.arquivos.length > 1) erros.push("Escolha apenas uma foto por vez.");
      else if (req.arquivo) {
        const imagem = conferirImagem(req.arquivo.buffer);
        if (imagem.erro) erros.push(imagem.erro);
        else plano = { ...imagem, buffer: req.arquivo.buffer };
      } else if (!req.body.remover_foto) erros.push("Escolha uma foto ou marque a opção de remover a foto atual.");

      if (!req.body.versao || req.body.versao !== pessoa.atualizado_em) {
        conflitou = true;
        erros.push("O perfil desta pessoa mudou enquanto você editava. Confira a foto atual e selecione o arquivo novamente para salvar.");
      }
      if (!erros.length) {
        const anterior = pessoa.foto;
        let nova = "";
        let persistida = false;
        try {
          if (plano) nova = await guardarImagem(config.pastaMidia, plano.buffer, plano.ext, new Date(), "equipe");
          const r = await repositorio.atualizar(banco, "responsavel", pessoa.id, { foto: nova }, { versao: req.body.versao });
          if (r.ok) {
            persistida = true;
            if (anterior && anterior !== nova) await apagarImagem(config.pastaMidia, anterior);
            registrarAuditoria(registrar, "administracao", nova ? "foto_alterada" : "foto_removida", req.usuario.id, pessoa.id);
            hub.publicarVarios(["equipe", "chat", "online", "visao", "administracao"]);
            return res.redirect(`${url("administracao")}?foto=salva`);
          }
          if (nova) await apagarImagem(config.pastaMidia, nova);
          if (r.inexistente) return naoEncontrado(res);
          pessoa = await repositorio.obter(banco, "responsavel", pessoa.id);
          if (!pessoa) return naoEncontrado(res);
          conflitou = true;
          erros.push("O perfil desta pessoa mudou enquanto você editava. Confira a foto atual e selecione o arquivo novamente para salvar.");
        } catch (erro) {
          if (nova && !persistida) await apagarImagem(config.pastaMidia, nova);
          throw erro;
        }
      }
    }
    return res.status(conflitou ? 409 : 200).renderizar("paginas/pessoa_foto.html", {
      aba: "administracao", titulo: "Editar foto de perfil", subtitulo: pessoa.nome,
      pessoa, iniciais: iniciaisDe(pessoa.nome), versao: pessoa.atualizado_em, erros,
    });
  }
}
