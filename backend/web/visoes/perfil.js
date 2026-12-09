import * as repositorio from "../../dominio/repositorio.js";
import { OPCOES_LEMBRETE,preferenciaLembrete } from "../../dominio/agenda-exportacao.js";
import { aniversarioDoPerfil,salvarAniversario } from "../../dominio/agenda-aniversarios.js";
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

export function registrarPerfil(app, { banco, config, hub, googleAgenda, appleAgenda }) {
  app.route(ROTAS.perfil_proprio).get(exigirLogin, tratar).post(exigirLogin, tratar);
  const rotaGoogle="/contas/perfil/google-agenda/";
  const voltar=(res,estado)=>res.redirect(303,url("perfil_proprio")+"?google_agenda="+estado+"#google-agenda");
  const proteger=(res)=>res.set("Cache-Control","no-store").set("Referrer-Policy","no-referrer");
  app.post("/contas/perfil/aniversario/",exigirLogin,async(req,res)=>{
    proteger(res);
    const dia=String(req.body.dia??""),mes=String(req.body.mes??"");
    if(!await salvarAniversario(banco,req.usuario.id,dia,mes,req.body.compartilhar==="1"))return res.redirect(303,url("perfil_proprio")+"?aniversario=erro#perfil-aniversario");
    hub?.publicar("agenda");
    return res.redirect(303,url("perfil_proprio")+"?aniversario=salvo#perfil-aniversario");
  });
  app.post("/contas/perfil/lembretes-agenda/",exigirLogin,async(req,res)=>{
    proteger(res);
    if(!req.veAba("agenda"))return res.sendStatus(403);
    const valor=String(req.body.minutos??"");
    if(!OPCOES_LEMBRETE.map(String).includes(valor))return res.status(422).send("Escolha um horário de lembrete válido.");
    await banco.executar("INSERT INTO core_agenda_preferencia(usuario_id,minutos) VALUES (?,?) ON CONFLICT(usuario_id) DO UPDATE SET minutos=excluded.minutos",[req.usuario.id,Number(valor)]);
    hub?.publicar("agenda");
    return res.redirect(303,url("perfil_proprio")+"?lembrete_salvo=1#lembretes-agenda");
  });
  app.post(rotaGoogle+"vincular/",exigirLogin,async(req,res)=>{
    proteger(res);
    if(!googleAgenda?.ativo||!req.veAba("agenda"))return voltar(res,"indisponivel");
    const destino=await googleAgenda.autorizar(req.usuario.id,req.sessao.idHash);
    if(!destino)return voltar(res,"ja_vinculado");
    // Encerra o POST local antes de navegar ao Google: form-action self
    // permanece intacta e não bloqueia a navegação GET independente.
    const u=new URL(destino);
    if(u.origin!=="https://accounts.google.com"||u.pathname!=="/o/oauth2/v2/auth")return voltar(res,"falha");
    return res.renderizar("paginas/google-agenda-autorizar.html",{titulo:"Autorizar Google Agenda",subtitulo:"Conexão segura com o Google",google_destino:u.toString()});
  });
  app.get(rotaGoogle+"callback/",exigirLogin,async(req,res)=>{
    proteger(res);
    if(!googleAgenda?.ativo||!req.veAba("agenda"))return voltar(res,"indisponivel");
    const ok=await googleAgenda.concluir(req.usuario.id,req.sessao.idHash,req.query);
    return voltar(res,ok?"vinculado":req.query.error==="access_denied"?"cancelado":"falha");
  });
  app.post(rotaGoogle+"sincronizar/",exigirLogin,async(req,res)=>{
    proteger(res);
    if(!googleAgenda?.ativo||!req.veAba("agenda"))return voltar(res,"indisponivel");
    const iniciou=await googleAgenda.solicitar(req.usuario.id);
    return voltar(res,iniciou?"solicitado":"sync_indisponivel");
  });
  app.post(rotaGoogle+"desvincular/",exigirLogin,async(req,res)=>{
    proteger(res);
    const resultado=await googleAgenda?.desvincular(req.usuario.id);
    return voltar(res,resultado?"desvinculado":"falha_revogacao");
  });
  const rotaApple="/contas/perfil/apple-agenda/";
  app.post(rotaApple+"ativar/",exigirLogin,async(req,res)=>{
    proteger(res);
    if(!appleAgenda.ativo||!req.veAba("agenda")||req.body.consentimento!=="1")return res.status(403).send("Autorize a assinatura individual.");
    await appleAgenda.ativar(req.usuario.id);
    return res.redirect(303,url("perfil_proprio")+"#apple-agenda");
  });
  app.post(rotaApple+"revogar/",exigirLogin,async(req,res)=>{
    proteger(res);await appleAgenda.revogar(req.usuario.id);
    return res.redirect(303,url("perfil_proprio")+"#apple-agenda");
  });
  async function tratar(req, res) {
    proteger(res);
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
            hub.publicarVarios(["equipe", "chat", "online", "visao", "agenda"]);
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
      aniversario:await aniversarioDoPerfil(banco,req.usuario.id), aniversario_aviso:["erro","salvo"].includes(req.query.aniversario)?req.query.aniversario:null,
      aniversario_dias:Array.from({length:31},(_,j)=>j+1), aniversario_meses:["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"].map((nome,j)=>({valor:j+1,nome})),
      lembrete_minutos:await preferenciaLembrete(banco,req.usuario.id), lembrete_opcoes:OPCOES_LEMBRETE,lembrete_salvo:req.query.lembrete_salvo==="1",
      apple_agenda_ativo:Boolean(appleAgenda?.ativo&&req.veAba("agenda")),
      apple_agenda:await appleAgenda?.estado(req.usuario.id),
      google_agenda_ativo: Boolean(googleAgenda?.ativo && req.veAba("agenda")),
      google_agenda: await googleAgenda?.estado(req.usuario.id),
      google_agenda_aviso: ["vinculado","falha","cancelado","indisponivel","ja_vinculado","solicitado","sync_indisponivel","desvinculado","falha_revogacao"].includes(req.query.google_agenda)?req.query.google_agenda:null,
      salvo: req.query.salvo === "1", versao: pessoa?.atualizado_em ?? "", conflitou, sem_equipe: semEquipe,
    });
  }
}
