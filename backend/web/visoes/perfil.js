import * as repositorio from "../../dominio/repositorio.js";
import { Formulario } from "../formulario.js";
import { ROTAS, url } from "../rotas.js";
import { exigirLogin } from "../seguranca.js";
import { podeAdministrar } from "../../dominio/permissoes.js";
import { apagarImagem, conferirImagem, guardarImagem } from "../uploads.js";

const DEFINICAO = {
  modelo: "responsavel",
  campos: [
    { nome: "nome", placeholder: "Como você quer aparecer no Zen Plus" },
    { nome: "area", rotulo: "cargo ou área", placeholder: "Ex.: Financeiro · Analista" },
    { nome: "email", tipo: "texto", email: true, branco: true, max: 254, rotulo: "e-mail de contato" },
    { nome: "bio", rotulo: "sobre você", linhas: 4, placeholder: "Conte um pouco sobre seu trabalho. Até 400 caracteres." },
  ],
};

export function registrarPerfil(app, { banco, config, hub }) {
  app.route(ROTAS.perfil_proprio).get(exigirLogin, tratar).post(exigirLogin, tratar);
  async function tratar(req, res) {
    const pessoa = await banco.um("SELECT * FROM core_responsavel WHERE usuario_id = ?", [req.usuario.id]);
    const instancia = { ...(pessoa ?? { nome: req.usuario.nome, area: "", bio: "" }), email: req.usuario.email };
    const enviado = req.method === "POST";
    const form = new Formulario(banco, DEFINICAO, { instancia, dados: enviado ? req.body : null, usuario: req.usuario });
    let conflitou = false;
    if (enviado && await form.validar()) {
      let plano = null;
      if (req.arquivoRecusado) form.erroGeral(req.arquivoRecusado);
      if (req.arquivo) {
        const c = conferirImagem(req.arquivo.buffer);
        if (c.erro) form.erroGeral(c.erro);
        else plano = { ...c, buffer: req.arquivo.buffer };
      }
      if (!form.temErros) {
        const foto = plano ? await guardarImagem(config.pastaMidia, plano.buffer, plano.ext, new Date(), "equipe") : req.body.remover_foto ? "" : pessoa?.foto ?? "";
        try {
          const r = await banco.transacao(async (tx) => {
            const { email, ...valores } = form.valores;
            const atualizada = pessoa
              ? await repositorio.atualizar(tx, "responsavel", pessoa.id, { ...valores, foto }, { versao: req.body.versao || null })
              : { ok: true, id: await repositorio.inserir(tx, "responsavel", { ...valores, foto, ativo: true, usuario: req.usuario.id }) };
            if (atualizada.ok) await tx.executar("UPDATE auth_user SET email = ? WHERE id = ?", [email, req.usuario.id]);
            return atualizada;
          });
          if (r.ok) {
            if (pessoa?.foto && foto !== pessoa.foto) await apagarImagem(config.pastaMidia, pessoa.foto);
            hub.publicarVarios(["equipe", "chat", "online", "visao"]);
            return res.redirect(`${url("perfil_proprio")}?salvo=1`);
          }
          if (plano) await apagarImagem(config.pastaMidia, foto);
          conflitou = true;
          form.erroGeral("Seu perfil mudou em outra aba. Confira as informações e salve novamente.");
        } catch (erro) {
          if (plano) await apagarImagem(config.pastaMidia, foto);
          throw erro;
        }
      }
    }
    // Conta sem equipe (05/11/2026): nao ve aba nenhuma ate a Administracao a por numa.
    // O perfil e a unica tela dela, entao e aqui que se explica.
    const semEquipe = !req.usuario.is_superuser && !podeAdministrar(req.usuario)
      && !(pessoa && (await banco.um("SELECT 1 AS um FROM core_equipemembro WHERE pessoa_id = ?", [pessoa.id])));
    return res.renderizar("paginas/perfil.html", {
      titulo: "Meu perfil", subtitulo: "Sua identidade na equipe, nos quadros e nas conversas",
      aba: "", pessoa: pessoa ?? instancia, form, campos: form.campos(),
      salvo: req.query.salvo === "1", versao: pessoa?.atualizado_em ?? "", conflitou, sem_equipe: semEquipe,
    });
  }
}
