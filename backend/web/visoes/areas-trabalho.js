import { randomUUID } from "node:crypto";
import { areaPorId, equipesDasAreas, importarBase, listarAreas } from "../../dominio/areas-trabalho.js";
import { CORES_EQUIPE } from "../../dominio/modelos.js";
import { podeEditar } from "../../dominio/permissoes.js";
import { explorarPlanilha, lerPlanilha } from "../../dominio/planilhas.js";
import { agoraParaBanco } from "../../dominio/tempo.js";
import { Formulario } from "../formulario.js";
import { montanha, pizza } from "../graficos.js";
import { ROTAS, url } from "../rotas.js";
import { exigirAba, exigirEdicao } from "../seguranca.js";
import { idDe, naoEncontrado, paginaOuBloco } from "./comum.js";

const formatar = (n) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(n);

export function registrarAreasTrabalho(app, { banco, hub }) {
  // Prévias só em memória: expiram, pertencem à conta e nunca concedem acesso à área.
  const previas = new Map();
  const limparPrevias = () => {
    for (const [token, p] of previas) if (p.expira < Date.now()) previas.delete(token);
  };
  const sinalizar = (id, novidade = null) => {
    hub.publicar("areas");
    hub.publicar(`area:${id}`, novidade ? { novidade } : {});
  };
  const exigirArea = async (req, res, edicao = false) => {
    const id = idDe(req.params.pk);
    const area = id ? await areaPorId(banco, req.usuario, id) : null;
    if (!area) { naoEncontrado(res); return null; }
    if (edicao && !podeEditar(req.usuario)) {
      res.status(403).renderizar("erros/403.html", { titulo: "Sem permissão", mensagem: "Sua conta acompanha os dashboards, mas não altera os dados." });
      return null;
    }
    return area;
  };

  app.get(ROTAS.areas_trabalho, exigirAba("areas"), async (req, res) => paginaOuBloco(req, res, {
    pagina: "paginas/areas_trabalho.html", blocos: { principal: "parciais/_areas_trabalho.html" },
    dados: { aba: "areas", titulo: "Áreas de trabalho", subtitulo: "planilhas das equipes em dashboards interativos", areas: await listarAreas(banco, req.usuario) },
  }));

  const formulario = (editar) => async (req, res) => {
    const area = editar ? await exigirArea(req, res, true) : null;
    if (editar && !area) return;
    const equipes = await equipesDasAreas(banco, req.usuario);
    const definicao = { campos: [
      { nome: "nome", rotulo: "nome", tipo: "texto", max: 100 },
      { nome: "equipe", rotulo: "equipe", tipo: "relacao", para: "equipe", coluna: "equipe_id", opcoesPara: async () => equipes.map((e) => ({ valor: e.id, rotulo: e.nome })) },
      { nome: "cor", rotulo: "cor", tipo: "escolha", opcoes: CORES_EQUIPE, padrao: "azul", paleta: true },
      { nome: "descricao", rotulo: "descrição", tipo: "longo", branco: true, max: 2000 },
    ] };
    const enviado = req.method === "POST";
    const form = await new Formulario(banco, definicao, { usuario: req.usuario, instancia: area, dados: enviado ? req.body : null }).carregar();
    let conflito = false;
    let versao = area?.atualizado_em;
    if (enviado && await form.validar()) {
      const r = await banco.transacao(async (tx) => {
        const permitidas = await equipesDasAreas(tx, req.usuario);
        if (!permitidas.some((e) => e.id === form.valores.equipe)) return { invalida: true };
        const valores = { nome: form.valores.nome, descricao: form.valores.descricao, cor: form.valores.cor, equipe_id: form.valores.equipe, atualizado_em: agoraParaBanco() };
        if (!editar) return { id: await tx.inserir("core_areatrabalho", valores) };
        if (!await areaPorId(tx, req.usuario, area.id)) return { invalida: true };
        const atualizado = await tx.executar("UPDATE core_areatrabalho SET nome = ?, descricao = ?, cor = ?, equipe_id = ?, atualizado_em = ? WHERE id = ? AND atualizado_em = ?", [valores.nome, valores.descricao, valores.cor, valores.equipe_id, valores.atualizado_em, area.id, req.body.versao ?? ""]);
        return atualizado.alterados ? { id: area.id } : { conflito: true };
      });
      if (r.id) {
        sinalizar(r.id, editar && form.valores.equipe !== area.equipe_id ? { tipo: "area_equipe_alterada" } : null);
        return res.redirect(url("area_trabalho", r.id));
      }
      if (r.invalida) form.erros.equipe = ["Esta equipe não está disponível para sua conta."];
      conflito = Boolean(r.conflito);
      if (conflito) {
        const atual = await areaPorId(banco, req.usuario, area.id);
        if (!atual) return naoEncontrado(res);
        versao = atual.atualizado_em;
      }
    }
    return res.status(conflito ? 409 : enviado ? 400 : 200).renderizar("paginas/formulario.html", {
      aba: "areas", titulo: editar ? "Editar área de trabalho" : "Nova área de trabalho", subtitulo: "uma área para os dados da sua equipe",
      campos: form.campos(), form, objeto: area, versao, conflitou: conflito,
      voltar_para: editar ? url("area_trabalho", area.id) : url("areas_trabalho"),
    });
  };
  app.route(ROTAS.criar_area_trabalho).all(exigirAba("areas"), exigirEdicao, formulario(false));
  app.route(ROTAS.editar_area_trabalho).all(exigirAba("areas"), exigirEdicao, formulario(true));

  app.get(ROTAS.area_trabalho, exigirAba("areas"), async (req, res) => {
    const area = await exigirArea(req, res);
    if (!area) return;
    const bases = await banco.consultar("SELECT id, nome, quantidade, criado_em FROM core_basearea WHERE area_id = ? ORDER BY id DESC", [area.id]);
    const baseId = req.query.base === undefined ? bases[0]?.id : idDe(req.query.base);
    const registro = baseId ? await banco.um("SELECT * FROM core_basearea WHERE area_id = ? AND id = ?", [area.id, baseId]) : null;
    if (req.query.base !== undefined && !registro) return naoEncontrado(res);
    const base = registro ? { ...registro, colunas: JSON.parse(registro.colunas), linhas: JSON.parse(registro.linhas) } : null;
    const painel = base ? explorarPlanilha(base, req.query) : null;
    const pontos = painel?.agregados.filter((p) => p.nome !== "Sem data").map((p) => ({ rotulo: p.nome, curto: `${p.nome.slice(8, 10)}/${p.nome.slice(5, 7)}`, valor: p.valor })) ?? [];
    // Montanha parte de zero: séries negativas aparecem na tabela, sem desenho enganoso.
    const linha = painel?.temporal && pontos.length && pontos.every((p) => p.valor >= 0) ? montanha(pontos, { formatar }) : null;
    const partes = painel && painel.agregados.every((p) => p.valor >= 0) && painel.agregados.some((p) => p.valor > 0) && painel.operacao !== "media"
      ? pizza(painel.agregados, { formatar, unidade: painel.rotulo, formato: "decimal" }) : null;
    const enderecoPagina = (n) => {
      const consulta = new URLSearchParams();
      for (const chave of ["base", "dimensao", "medida", "operacao", "busca", "coluna", "valor"]) if (req.query[chave] !== undefined) consulta.set(chave, String(req.query[chave]));
      consulta.set("pagina", String(n));
      return `${url("area_trabalho", area.id)}?${consulta}`;
    };
    return paginaOuBloco(req, res, {
      pagina: "paginas/area_trabalho.html", blocos: { principal: "parciais/_area_trabalho.html" },
      dados: { aba: "areas", titulo: area.nome, subtitulo: area.equipe_nome || "sem equipe · só a Administração vê", area, bases, base, painel, linha, partes,
        total_formatado: painel ? formatar(painel.total) : "", anterior: painel?.pagina > 1 ? enderecoPagina(painel.pagina - 1) : "", proxima: painel?.pagina < painel?.paginas ? enderecoPagina(painel.pagina + 1) : "" },
    });
  });

  app.route(ROTAS.importar_planilha_area).all(exigirAba("areas"), async (req, res) => {
    const area = await exigirArea(req, res, true);
    if (!area) return;
    limparPrevias();
    let erro = "", previa = null, token = "";
    if (req.method === "POST") {
      if (req.body.confirmar) {
        token = String(req.body.token ?? "");
        previa = previas.get(token);
        if (!previa || previa.conta !== req.usuario.id || previa.area !== area.id) {
          previa = null; erro = "A prévia expirou ou já foi importada. Escolha o CSV novamente.";
        } else {
          const r = await importarBase(banco, req.usuario, area.id, previa.nome, previa.planilha);
          if (r.inexistente) return naoEncontrado(res);
          if (r.repetida) erro = "Este conteúdo já foi importado nesta área. Nenhum dado foi duplicado.";
          else { previas.delete(token); sinalizar(area.id); return res.redirect(`${url("area_trabalho", area.id)}?base=${r.id}`); }
        }
      } else {
        try {
          if (req.documentoRecusado) throw new Error(req.documentoRecusado);
          if (!req.documento) throw new Error("Escolha um arquivo CSV.");
          const planilha = lerPlanilha(req.documento.buffer, req.documento.nome);
          const nome = String(req.body.nome || req.documento.nome.replace(/\.csv$/i, "")).trim();
          if (!nome || nome.length > 100) throw new Error("O nome da base precisa ter entre 1 e 100 caracteres.");
          for (const [chave, p] of previas) if (p.conta === req.usuario.id) previas.delete(chave);
          if (previas.size >= 10) throw new Error("Há muitas prévias abertas. Tente novamente em alguns minutos.");
          token = randomUUID();
          previa = { conta: req.usuario.id, area: area.id, nome, planilha, expira: Date.now() + 30 * 60 * 1000 };
          previas.set(token, previa);
        } catch (e) { erro = e.message; }
      }
    }
    return res.status(erro ? 400 : 200).renderizar("paginas/importar_planilha.html", {
      aba: "areas", titulo: "Importar planilha", subtitulo: area.nome, area, erro, token,
      previa: previa ? { nome: previa.nome, colunas: previa.planilha.colunas, linhas: previa.planilha.linhas.slice(0, 8), quantidade: previa.planilha.linhas.length } : null,
      nome: String(req.body.nome ?? "").slice(0, 100),
    });
  });

  const excluir = (daBase) => async (req, res) => {
    const area = await exigirArea(req, res, true);
    if (!area) return;
    const base = daBase ? await banco.um("SELECT id, nome, quantidade FROM core_basearea WHERE id = ? AND area_id = ?", [idDe(req.params.base) ?? 0, area.id]) : null;
    if (daBase && !base) return naoEncontrado(res);
    if (req.method === "POST") {
      const apagou = await banco.transacao(async (tx) => {
        await tx.executar("UPDATE core_areatrabalho SET atualizado_em = atualizado_em WHERE id = ?", [area.id]);
        if (!await areaPorId(tx, req.usuario, area.id)) return false;
        if (daBase) await tx.executar("DELETE FROM core_basearea WHERE id = ? AND area_id = ?", [base.id, area.id]);
        else { await tx.executar("DELETE FROM core_basearea WHERE area_id = ?", [area.id]); await tx.executar("DELETE FROM core_areatrabalho WHERE id = ?", [area.id]); }
        return true;
      });
      if (!apagou) return naoEncontrado(res);
      for (const [chave, p] of previas) if (p.area === area.id) previas.delete(chave);
      sinalizar(area.id, { tipo: daBase ? "base_excluida" : "area_excluida", base: base?.id ?? null });
      return res.redirect(daBase ? url("area_trabalho", area.id) : url("areas_trabalho"));
    }
    return res.renderizar("paginas/confirmar_exclusao.html", { aba: "areas", titulo: daBase ? "Excluir base de dados" : "Excluir área de trabalho", objeto_texto: base?.nome || area.nome,
      descricao: daBase ? `${base.quantidade} linhas importadas serão apagadas.` : "Todas as bases importadas e os dashboards desta área serão apagados.", voltar_para: url("area_trabalho", area.id) });
  };
  app.route(ROTAS.excluir_area_trabalho).all(exigirAba("areas"), excluir(false));
  app.route(ROTAS.excluir_base_area).all(exigirAba("areas"), excluir(true));
}
