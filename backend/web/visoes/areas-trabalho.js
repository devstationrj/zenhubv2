import { randomUUID } from "node:crypto";
import { areaPorId, equipesDasAreas, importarBase, listarAreas } from "../../dominio/areas-trabalho.js";
import { CORES_EQUIPE } from "../../dominio/modelos.js";
import { podeEditar } from "../../dominio/permissoes.js";
import { modelosDisponiveis, planilhaDoModelo } from "../../dominio/modelos-planilha.js";
import { explorarPlanilha, lerPlanilha, planilhaEmCsv } from "../../dominio/planilhas.js";
import { agoraParaBanco } from "../../dominio/tempo.js";
import { Formulario } from "../formulario.js";
import { montanha, pizza } from "../graficos.js";
import { ROTAS, url } from "../rotas.js";
import { exigirAba, exigirEdicao } from "../seguranca.js";
import { hojeDaEmpresa, idDe, naoEncontrado, paginaOuBloco } from "./comum.js";

const formatar = (n) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(n);
const GRAFICOS = ["auto", "linha", "pizza", "barras", "tabela"];
const nomeDeArquivo = (nome) => `${String(nome).normalize("NFD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "base"}.csv`;

/**
 * Gráficos prontos para qualquer base, a um clique: cada coluna de data vira uma linha no
 * tempo, cada coluna com poucas categorias vira pizza ou barras. A pessoa parte daí e ajusta.
 */
function sugestoes(base, endereco) {
  const { colunas, linhas } = base;
  const numericas = colunas.flatMap((c, i) => c.tipo === "numero" ? [i] : []);
  const datas = colunas.flatMap((c, i) => c.tipo === "data" ? [i] : []);
  const categorias = colunas.flatMap((c, i) => {
    if (c.tipo !== "texto") return [];
    const distintos = new Set(linhas.map((l) => l[i].trim()).filter(Boolean)).size;
    return distintos >= 2 && distintos <= 12 ? [i] : [];
  });
  const lista = [];
  const juntar = (rotulo, dimensao, medida, grafico) => lista.push({ rotulo, grafico, url: `${endereco}?${new URLSearchParams({ base: base.id, dimensao, medida, grafico })}` });
  for (const d of datas.slice(0, 1)) for (const m of numericas.slice(0, 2)) juntar(`${colunas[m].titulo} por ${colunas[d].titulo}`, d, m, "linha");
  for (const c of categorias.slice(0, 3)) {
    if (numericas.length) juntar(`${colunas[numericas.at(-1)].titulo} por ${colunas[c].titulo}`, c, numericas.at(-1), lista.length % 2 ? "barras" : "pizza");
    else juntar(`Registros por ${colunas[c].titulo}`, c, "contagem", "pizza");
  }
  if (categorias.length && numericas.length) juntar(`Registros por ${colunas[categorias[0]].titulo}`, categorias[0], "contagem", "barras");
  return lista.slice(0, 6);
}

/** As barras: os 15 maiores grupos, com a largura proporcional ao maior valor absoluto. */
function barrasDe(agregados) {
  const visiveis = agregados.slice(0, 15);
  const maior = Math.max(0, ...visiveis.map((g) => Math.abs(g.valor)));
  return { itens: visiveis.map((g) => ({ nome: g.nome, texto: formatar(g.valor), pct: maior ? Math.max(1, Math.round((Math.abs(g.valor) / maior) * 100)) : 0, negativo: g.valor < 0 })), resto: agregados.length - visiveis.length };
}

export function registrarAreasTrabalho(app, { banco, hub, config }) {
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
      res.status(403).renderizar("paginas/403.html", { titulo: "Sem permissão", mensagem: "Sua conta acompanha os dashboards, mas não altera os dados." });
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
    const partesPossiveis = painel && painel.agregados.every((p) => p.valor >= 0) && painel.agregados.some((p) => p.valor > 0) && painel.operacao !== "media"
      ? pizza(painel.agregados, { formatar, unidade: painel.rotulo, formato: "decimal" }) : null;
    // O tipo de gráfico é escolha de quem olha (?grafico=). No automático: datas ganham a linha
    // e a pizza; categorias, a pizza e as barras. Um tipo que os dados não permitem cai nas barras, com aviso.
    const grafico = GRAFICOS.includes(req.query.grafico) ? req.query.grafico : "auto";
    const linhaPossivel = painel?.temporal && pontos.length && pontos.every((p) => p.valor >= 0) ? montanha(pontos, { formatar }) : null;
    const temGrupos = Boolean(painel?.agregados.length);
    const linha = grafico === "linha" || (grafico === "auto" && painel?.temporal) ? linhaPossivel : null;
    const partes = grafico === "pizza" || grafico === "auto" ? partesPossiveis : null;
    const trocado = (grafico === "linha" && !linhaPossivel) || (grafico === "pizza" && !partesPossiveis);
    const barras = temGrupos && (grafico === "barras" || trocado || (grafico === "auto" && (!painel.temporal || !linha))) ? barrasDe(painel.agregados) : null;
    const aviso_grafico = !trocado || !temGrupos ? "" : grafico === "linha"
      ? "A linha no tempo precisa de “Agrupar por” numa coluna de data, sem valores negativos. Mostrando barras."
      : "A pizza precisa de soma ou contagem, sem valores negativos. Mostrando barras.";
    const enderecoPagina = (n) => {
      const consulta = new URLSearchParams();
      for (const chave of ["base", "dimensao", "medida", "operacao", "grafico", "busca", "coluna", "valor"]) if (req.query[chave] !== undefined) consulta.set(chave, String(req.query[chave]));
      consulta.set("pagina", String(n));
      return `${url("area_trabalho", area.id)}?${consulta}`;
    };
    return paginaOuBloco(req, res, {
      pagina: "paginas/area_trabalho.html", blocos: { principal: "parciais/_area_trabalho.html" },
      dados: { aba: "areas", titulo: area.nome, subtitulo: area.equipe_nome || "sem equipe · só a Administração vê", area, bases, base, painel, linha, partes, barras, grafico, aviso_grafico,
        sugestoes: base ? sugestoes(base, url("area_trabalho", area.id)) : [], modelos: modelosDisponiveis(),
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
          previa = null; erro = "A prévia expirou ou já foi importada. Escolha a planilha novamente.";
        } else {
          const r = await importarBase(banco, req.usuario, area.id, previa.nome, previa.planilha);
          if (r.inexistente) return naoEncontrado(res);
          if (r.repetida) erro = "Este conteúdo já foi importado nesta área. Nenhum dado foi duplicado.";
          else { previas.delete(token); sinalizar(area.id); return res.redirect(`${url("area_trabalho", area.id)}?base=${r.id}`); }
        }
      } else {
        try {
          if (req.documentoRecusado) throw new Error(req.documentoRecusado);
          if (!req.documento) throw new Error("Escolha uma planilha (.xlsx, CSV, TSV ou TXT).");
          const planilha = lerPlanilha(req.documento.buffer, req.documento.nome);
          const nome = String(req.body.nome || req.documento.nome.replace(/\.[a-z0-9]+$/i, "")).trim().slice(0, 100) || "Planilha";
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
      modelos: modelosDisponiveis(),
      previa: previa ? { nome: previa.nome, avisos: previa.planilha.avisos ?? [], colunas: previa.planilha.colunas, linhas: previa.planilha.linhas.slice(0, 8), quantidade: previa.planilha.linhas.length } : null,
      nome: String(req.body.nome ?? "").slice(0, 100),
    });
  });

  // Um modelo de exemplo vira uma base comum da área. Usar o mesmo modelo duas vezes abre a que já existe.
  app.post(ROTAS.usar_modelo_area, exigirAba("areas"), async (req, res) => {
    const area = await exigirArea(req, res, true);
    if (!area) return;
    const modelo = planilhaDoModelo(String(req.params.modelo), hojeDaEmpresa(config));
    if (!modelo) return naoEncontrado(res);
    const r = await importarBase(banco, req.usuario, area.id, modelo.nome, modelo.planilha);
    if (r.inexistente) return naoEncontrado(res);
    if (r.id) sinalizar(area.id);
    return res.redirect(`${url("area_trabalho", area.id)}?base=${r.id ?? r.repetida}`);
  });

  const enviarCsv = (res, nome, planilha) => res.set("Cache-Control", "private, no-store").type("text/csv; charset=utf-8").attachment(nomeDeArquivo(nome)).send(planilhaEmCsv(planilha.colunas, planilha.linhas));

  // O modelo em CSV, para preencher no Excel com os dados de verdade e importar.
  app.get(ROTAS.baixar_modelo_area, exigirAba("areas"), (req, res) => {
    const modelo = planilhaDoModelo(String(req.params.modelo), hojeDaEmpresa(config));
    return modelo ? enviarCsv(res, modelo.nome, modelo.planilha) : naoEncontrado(res);
  });

  // A base em CSV: altera-se no Excel e importa-se de novo (vira uma base nova; a antiga fica).
  app.get(ROTAS.baixar_base_area, exigirAba("areas"), async (req, res) => {
    const area = await exigirArea(req, res);
    if (!area) return;
    const base = await banco.um("SELECT nome, colunas, linhas FROM core_basearea WHERE id = ? AND area_id = ?", [idDe(req.params.base) ?? 0, area.id]);
    if (!base) return naoEncontrado(res);
    return enviarCsv(res, base.nome, { colunas: JSON.parse(base.colunas), linhas: JSON.parse(base.linhas) });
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
