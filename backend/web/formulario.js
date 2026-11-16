// O motor de formularios.
//
// Uma definicao diz quais campos entram e em que ordem; o resto vem do
// descritor do modelo (dominio/modelos.js). O mesmo objeto valida o que chegou
// e entrega, para o template, tudo que precisa para desenhar cada campo —
// entao um cadastro novo nao ganha template novo.
//
// Formulario sem modelo (trocar senha, comentario) declara o descritor inteiro
// no proprio campo.

import { limparCampo, valorParaTela } from "../dominio/campos.js";
import { MODELOS } from "../dominio/modelos.js";
import { url } from "./rotas.js";
import { coresPersonalizadas, garantirCor, paletaDeCores } from "../dominio/paleta.js";
import * as repositorio from "../dominio/repositorio.js";

const ID_VAZIO = "";

const TIPO_HTML = {
  texto: "text", url: "url", email: "email", senha: "password", numero: "number", data: "date", hora: "time",
};

function tipoDeWidget(d) {
  // Campo ja decidido pela rota (ex.: a lista do cartao criado de dentro do quadro):
  // vai escondido e a tela mostra so o texto do valor.
  if (d.fixo) return "fixo";
  if (d.imagem) return "arquivo";
  if (d.documento) return "documento";
  if (d.paleta) return "paleta";
  if (d.seletorDeCor) return "seletorcor";
  switch (d.tipo) {
    case "longo": return "textarea";
    case "escolha":
    case "relacao": return "select";
    case "inteiro":
    case "decimal": return "numero";
    case "senha": return "senha";
    case "booleano": return "checkbox";
    case "multipla": return "caixas";
    case "data": return "data";
    case "hora": return "hora";
    case "texto": return d.url ? "url" : d.email ? "email" : "texto";
    default: return "texto";
  }
}

export class Formulario {
  /**
   * @param {object} banco
   * @param {object} definicao  { modelo?, campos: [{nome, ...}], vazio?: {campo: rotulo}, validar?(form) }
   * @param {object} [opcoes]   { dados: corpo enviado (ou null), instancia: registro em edicao, usuario, contexto }
   */
  constructor(banco, definicao, { dados = null, instancia = null, usuario = null, contexto = {}, iniciais = {} } = {}) {
    this.banco = banco;
    this.definicao = definicao;
    this.enviado = dados !== null;
    this.dados = dados ?? {};
    this.instancia = instancia;
    this.usuario = usuario;
    this.contexto = contexto;
    this.iniciais = iniciais; // valores sugeridos em formulario novo (ex.: ?data= da agenda)
    this.modelo = definicao.modelo ? MODELOS[definicao.modelo] : null;

    this.erros = {};
    this.valores = {};
    this.opcoes = {}; // campo de relacao -> [{valor, rotulo}]

    this.especificacoes = definicao.campos
      .filter((c) => !c.somenteQuem || c.somenteQuem(usuario))
      .filter((c) => !(c.somenteNovo && instancia))
      .map((spec) => {
        const base = this.modelo?.campos[spec.nome] ?? {};
        return { ...base, ...spec, nome: spec.nome };
      });
  }

  /**
   * Busca no banco as opcoes das listas (responsavel, projeto...). Um campo com
   * `opcoesPara(banco, usuario, atual)` na definicao monta a propria lista — e o
   * jeito de ela depender de quem esta preenchendo (as equipes da pessoa).
   */
  async carregar() {
    // Os hexadecimais da paleta, para o seletor de cor (as "cores personalizadas" do painel).
    if (this.especificacoes.some((d) => d.paleta || d.seletorDeCor)) {
      this.hexesDaPaleta = (await coresPersonalizadas(this.banco)).map((c) => c.hex.toUpperCase());
    }
    for (const d of this.especificacoes) {
      // Um campo de cor marcado com paleta oferece tambem as cores criadas (dominio/paleta.js).
      if (d.tipo === "escolha" && d.paleta) d.opcoes = await paletaDeCores(this.banco, d.opcoes);
      if (d.tipo !== "relacao") continue;
      const atual = this.instancia?.[d.coluna] ?? null;
      this.opcoes[d.nome] = d.opcoesPara
        ? await d.opcoesPara(this.banco, this.usuario, atual)
        : await repositorio.opcoesDeRelacao(this.banco, d.para, { incluir: atual });
    }
    return this;
  }

  #erro(nome, mensagem) {
    (this.erros[nome] ??= []).push(mensagem);
  }

  /** Erro que nao e de um campo so. */
  erroGeral(mensagem) {
    this.#erro("__geral__", mensagem);
  }

  get temErros() {
    return Object.keys(this.erros).length > 0;
  }

  /** Erros que nao sao de um campo so (ex.: lancamento repetido). */
  get errosGerais() {
    return this.erros.__geral__ ?? [];
  }

  /** Valida o que chegou. Depois disso, `valores` tem so os campos do formulario, limpos. */
  async validar() {
    this.erros = {};
    this.valores = {};

    for (const d of this.especificacoes) {
      // A arte (e o documento anexado) viaja como arquivo, nao como campo de texto: quem trata e o upload.
      if (d.imagem || d.documento) continue;

      // A bolinha "outra cor" (05/11/2026): o hexadecimal escolhido vira uma cor da paleta
      // (dominio/paleta.js) e o campo recebe o valor dela, como se tivesse sido escolhida.
      if (d.paleta && this.dados[d.nome] === "personalizada") {
        const valor = await garantirCor(this.banco, this.dados[`${d.nome}_personalizada`]);
        if (!valor) { this.#erro(d.nome, "Escolha uma cor na bolinha (ou uma das cores da paleta)."); continue; }
        this.dados[d.nome] = valor;
        if (!d.opcoes.some(([v]) => v === valor)) d.opcoes = [...d.opcoes, [valor, valor]];
      }
      const contexto = d.tipo === "relacao"
        ? { opcoesDaRelacao: new Set((this.opcoes[d.nome] ?? []).map((o) => o.valor)) }
        : {};
      const r = limparCampo(d, this.dados[d.nome], contexto);
      if (r.erro) this.#erro(d.nome, r.erro);
      else this.valores[d.nome] = r.valor;
    }

    await this.#conferirUnicos();
    if (this.definicao.validar) await this.definicao.validar(this);
    return !this.temErros;
  }

  async #conferirUnicos() {
    if (!this.modelo) return;
    const exceto = this.instancia?.id ?? null;
    const colunaDe = (nome) => this.modelo.campos[nome]?.coluna ?? nome;

    for (const d of this.especificacoes) {
      const valor = this.valores[d.nome];
      if (!d.unico || this.erros[d.nome] || valor === null || valor === undefined || valor === "") continue;
      const coluna = colunaDe(d.nome);
      if (await repositorio.jaExiste(this.banco, this.definicao.modelo, [coluna], { [coluna]: valor }, exceto)) {
        this.#erro(d.nome, d.mensagemUnico ?? `Já existe outro registro com este valor em "${d.rotulo}".`);
      }
    }

    for (const grupo of this.modelo.unicos ?? []) {
      const naForma = grupo.campos.every((c) => this.especificacoes.some((e) => e.nome === c));
      if (!naForma || grupo.campos.some((c) => this.erros[c])) continue;
      const colunas = grupo.campos.map(colunaDe);
      const valores = Object.fromEntries(grupo.campos.map((c, i) => [colunas[i], this.valores[c]]));
      if (await repositorio.jaExiste(this.banco, this.definicao.modelo, colunas, valores, exceto)) {
        this.erroGeral(grupo.mensagem);
      }
    }
  }

  /** Valor a mostrar no campo: o que a pessoa digitou, senao o gravado, senao o padrao. */
  #valorInicial(d) {
    if (this.enviado) return this.dados[d.nome] ?? "";
    if (this.instancia) {
      const bruto = this.instancia[d.coluna ?? d.nome];
      return d.tipo === "booleano" ? Boolean(bruto) : valorParaTela(d, bruto);
    }
    if (Object.hasOwn(this.iniciais, d.nome)) return this.iniciais[d.nome];
    if ("padrao" in d && d.padrao !== null) return d.padrao;
    return "";
  }

  /** Tudo que o template precisa para desenhar cada campo. */
  campos() {
    return this.especificacoes.map((d) => {
      const widget = tipoDeWidget(d);
      const valor = this.#valorInicial(d);
      const campo = {
        nome: d.nome,
        id: `id_${d.nome}`,
        rotulo: d.rotulo ?? d.nome,
        widget,
        tipoHtml: TIPO_HTML[widget] ?? "text",
        valor: widget === "senha" ? "" : valor,
        marcado: widget === "checkbox" ? (this.enviado ? ["on", "true", "1"].includes(String(this.dados[d.nome])) : Boolean(valor)) : false,
        erros: this.erros[d.nome] ?? [],
        ajuda: d.ajuda ?? "",
        obrigatorio: d.tipo === "booleano" ? false : !(d.branco || d.nulo),
        largo: d.tipo === "longo" || d.tipo === "multipla" || widget === "paleta" || widget === "seletorcor",
        placeholder: d.placeholder ?? "",
        linhas: d.linhas ?? 4,
        maxlength: d.tipo === "texto" || d.tipo === "longo" ? (d.max ?? null) : null,
        min: d.min ?? null,
        max: d.tipo === "inteiro" ? (d.max ?? null) : null,
        passo: d.passo ?? (d.tipo === "decimal" ? "0.01" : null),
        opcoes: [],
        arquivoAtual: null,
        grupoAgenda: d.grupoAgenda ?? (this.definicao.modelo === "itemagenda" && d.nome === "equipe" ? "equipe" : null),
      };

      if (widget === "select") {
        const lista = d.tipo === "relacao"
          ? (this.opcoes[d.nome] ?? [])
          : d.opcoes.map(([v, r]) => ({ valor: v, rotulo: r }));
        const temVazio = d.tipo === "relacao" || d.branco || !("padrao" in d);
        const vazio = this.definicao.vazio?.[d.nome] ?? "---------";
        campo.opcoes = [
          ...(temVazio ? [{ valor: ID_VAZIO, rotulo: vazio }] : []),
          ...lista.filter((o) => !(d.opcoesOcultas || []).includes(o.valor)),
        ].map((o) => ({ ...o, selecionada: String(o.valor) === String(valor ?? "") }));
      }

      if (widget === "fixo") {
        const escolhida = (d.opcoes ?? []).find(([v]) => String(v) === String(valor ?? ""));
        campo.valorRotulo = escolhida ? escolhida[1] : String(valor ?? "");
      }

      // Varias caixas: as opcoes vem da definicao ([valor, rotulo, extra?]); as marcadas
      // sao o que a pessoa enviou, senao o que esta gravado (uma lista de ids).
      if (widget === "caixas") {
        const marcadas = new Set([].concat(valor ?? []).map((v) => String(v)));
        campo.opcoes = (d.opcoes ?? []).map(([v, r, extra]) => ({ valor: v, rotulo: r, ...(extra ?? {}), selecionada: marcadas.has(String(v)) }));
      }

      if (widget === "arquivo") {
        campo.arquivoAtual = this.instancia?.[d.nome] || null;
        campo.aceita = "image/png,image/jpeg,image/gif,image/webp";
      }
      if (widget === "paleta") {
        // As bolinhas: cada opcao com a classe cor-* (os tokens --eq/--postit vem do CSS e do <style> da paleta).
        campo.opcoes = d.opcoes.map(([v, r]) => ({ valor: v, rotulo: r, selecionada: String(v) === String(valor ?? "") }));
        campo.personalizada = this.dados?.[`${d.nome}_personalizada`] || "#FF1234";
        campo.escolheuPersonalizada = this.dados?.[d.nome] === "personalizada";
        campo.coresPersonalizadas = JSON.stringify(this.hexesDaPaleta ?? []);
      }
      if (widget === "seletorcor") campo.coresPersonalizadas = JSON.stringify(this.hexesDaPaleta ?? []);
      if (widget === "documento") {
        campo.arquivoAtual = this.instancia?.[d.nome] || null;
        campo.arquivoNome = this.instancia?.[`${d.nome}_nome`] || "";
        campo.arquivoTamanho = Number(this.instancia?.[`${d.nome}_tamanho`] || 0);
        campo.baixar = this.instancia?.id ? url("baixar_arquivo", this.instancia.id) : null;
      }

      return campo;
    });
  }
}
