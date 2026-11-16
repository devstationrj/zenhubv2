// Planilhas das equipes (CSV, TSV, TXT e .xlsx): preserva o texto e nunca executa fórmulas.
// A leitura é tolerante (16/11/2026): título vazio, repetido ou longo, linhas de tamanhos
// diferentes e linhas soltas acima do cabeçalho são arrumados, e a prévia diz o que mudou.
import { createHash } from "node:crypto";
import { dataValida } from "./tempo.js";
import { lerXlsx } from "./xlsx.js";

export const LIMITE_PLANILHA = 5 * 1024 * 1024;
const MAX_LINHAS = 10000;
const MAX_COLUNAS = 50;
const MAX_CELULA = 2000;
const MAX_COLUNAS_LIDAS = 500;
const LINHAS_ANTES_DO_CABECALHO = 20;
const EXTENSOES = new Set(["csv", "tsv", "tab", "txt", "xlsx", "xlsm", "xls"]);

function falhar(mensagem) { throw new Error(mensagem); }

/** Um leitor de estados, para aspas, separadores e quebras dentro da mesma célula. */
function lerTabela(texto, separador) {
  const tabela = [];
  let linha = [], celula = "", aspas = false, fechou = false, cortada = false;
  const guardarCelula = () => { if (linha.length < MAX_COLUNAS_LIDAS) linha.push(celula); celula = ""; fechou = false; };
  const guardarLinha = () => {
    guardarCelula();
    if (linha.some((c) => c.trim())) tabela.push(linha);
    linha = [];
  };
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { celula += '"'; i++; }
      else if (c === '"') { aspas = false; fechou = true; }
      else if (celula.length < MAX_CELULA * 2) celula += c;
    } else if (c === separador) guardarCelula();
    else if (c === "\r" || c === "\n") {
      guardarLinha();
      if (c === "\r" && texto[i + 1] === "\n") i++;
      if (tabela.length > MAX_LINHAS + LINHAS_ANTES_DO_CABECALHO) { cortada = true; break; }
    }
    else if (c === '"' && !celula && !fechou) aspas = true;
    else if (fechou && /[ \t]/.test(c)) continue; // espaço depois de fechar as aspas
    // Aspas fora de lugar ficam como texto: a planilha entra do jeito que veio.
    else if (celula.length < MAX_CELULA * 2) celula += c;
  }
  if (!cortada && (celula || linha.length || fechou)) guardarLinha();
  return { tabela };
}

export function numeroDaPlanilha(valor) {
  let t = String(valor).trim().replace(/^R\$\s*/, "").replace(/\s*%$/, "").replace(/\u00a0/g, "");
  if (!t) return null;
  if (/^-?\d{1,3}(?:,\d{3})+\.\d+$/.test(t)) t = t.replace(/,/g, ""); // 1,234.56 (formato americano)
  else if (t.includes(",")) {
    if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d+$/.test(t)) return null;
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(?:\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && Math.abs(n) <= 1e15 ? n : null;
}

export function dataDaPlanilha(valor) {
  const texto = String(valor).trim();
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  const iso = br ? `${br[3]}-${br[2]}-${br[1]}` : texto;
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && dataValida(iso) ? iso : null;
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/**
 * Arruma a matriz lida (de qualquer formato) em { colunas, linhas, hash, avisos }.
 * Nada é recusado por causa do cabeçalho: o que foi ajustado sai em `avisos`.
 */
export function montarPlanilha(tabelaLida, avisos = []) {
  let tabela = tabelaLida.map((l) => l.map((v) => String(v ?? ""))).filter((l) => l.some((v) => v.trim()));
  if (!tabela.length) falhar("A planilha está vazia.");
  // O cabeçalho é a primeira linha "cheia": títulos e observações soltas acima dele saem.
  const amostra = tabela.slice(0, LINHAS_ANTES_DO_CABECALHO);
  const cheias = (l) => l.filter((v) => v.trim()).length;
  const largura = Math.max(...amostra.map(cheias));
  const inicio = amostra.findIndex((l) => cheias(l) >= Math.max(1, Math.ceil(largura / 2)));
  if (inicio > 0) {
    avisos.push(`${plural(inicio, "linha acima dos títulos foi ignorada", "linhas acima dos títulos foram ignoradas")}.`);
    tabela = tabela.slice(inicio);
  }
  if (tabela.length < 2) falhar("A planilha precisa de uma linha de títulos e pelo menos uma linha de dados.");
  // Colunas inteiras vazias (comuns no fim de uma exportação) saem; o resto fica retangular.
  let total = 0;
  for (const l of tabela) if (l.length > total) total = l.length;
  const usadas = [];
  for (let i = 0; i < total; i++) if (tabela.some((l) => (l[i] ?? "").trim())) usadas.push(i);
  if (usadas.length > MAX_COLUNAS) {
    avisos.push(`A planilha tem ${usadas.length} colunas: entraram as ${MAX_COLUNAS} primeiras.`);
    usadas.length = MAX_COLUNAS;
  }
  let longas = 0;
  tabela = tabela.map((l) => usadas.map((i) => {
    const v = l[i] ?? "";
    if (v.length <= MAX_CELULA) return v;
    longas++;
    return v.slice(0, MAX_CELULA);
  }));
  if (longas) avisos.push(`${plural(longas, "célula muito longa foi cortada", "células muito longas foram cortadas")} em ${MAX_CELULA} caracteres.`);
  const cabecalho = tabela.shift();
  tabela = tabela.filter((l) => l.some((v) => v.trim()));
  if (!tabela.length) falhar("A planilha precisa de uma linha de títulos e pelo menos uma linha de dados.");
  if (tabela.length > MAX_LINHAS) {
    avisos.push(`A planilha passa de ${MAX_LINHAS.toLocaleString("pt-BR")} linhas: entraram as primeiras ${MAX_LINHAS.toLocaleString("pt-BR")}.`);
    tabela.length = MAX_LINHAS;
  }
  // Títulos: vazio vira "Coluna N", longo é encurtado, repetido ganha (2), (3)…
  const vistos = new Set();
  let semTitulo = 0, repetidos = 0;
  const titulos = cabecalho.map((bruto, i) => {
    let titulo = bruto.replace(/\s+/g, " ").trim().slice(0, 100);
    if (!titulo) { titulo = `Coluna ${i + 1}`; semTitulo++; }
    const original = titulo;
    for (let n = 2; vistos.has(titulo.toLocaleLowerCase("pt-BR")); n++) titulo = `${original.slice(0, 94)} (${n})`;
    if (titulo !== original) repetidos++;
    vistos.add(titulo.toLocaleLowerCase("pt-BR"));
    return titulo;
  });
  if (semTitulo) avisos.push(`${plural(semTitulo, "coluna sem título recebeu um nome", "colunas sem título receberam nomes")} (“Coluna N”).`);
  if (repetidos) avisos.push(`${plural(repetidos, "título repetido foi numerado", "títulos repetidos foram numerados")}.`);
  const colunas = titulos.map((titulo, i) => {
    const valores = tabela.map((l) => l[i]).filter((v) => v.trim());
    // Uma linha de "Total" ou um traço não tiram o tipo da coluna: bastam 80% dos preenchidos.
    const quase = (teste) => valores.length > 0 && valores.filter(teste).length >= Math.ceil(valores.length * 0.8);
    const tipo = quase((v) => dataDaPlanilha(v)) ? "data" : quase((v) => numeroDaPlanilha(v) !== null) ? "numero" : "texto";
    return { titulo, tipo };
  });
  const hash = createHash("sha256").update(JSON.stringify([titulos, tabela])).digest("hex");
  return { colunas, linhas: tabela, hash, avisos };
}

function lerTexto(buffer) {
  let texto;
  // O Excel também exporta "Texto Unicode" em UTF-16, com a marca FF FE no começo.
  if (buffer[0] === 0xff && buffer[1] === 0xfe) texto = new TextDecoder("utf-16le").decode(buffer);
  else if (buffer[0] === 0xfe && buffer[1] === 0xff) texto = new TextDecoder("utf-16be").decode(buffer);
  else {
    try { texto = new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
    catch { texto = new TextDecoder("windows-1252").decode(buffer); }
  }
  texto = texto.replace(/^﻿/, "").replace(/^(?:[ \t]*(?:\r\n|\r|\n))+/, "");
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(texto)) falhar("Este arquivo não é uma planilha. Envie .xlsx, CSV, TSV ou TXT.");
  const dica = /^sep=([;,\t|])(?:\r\n|\r|\n)/i.exec(texto);
  if (dica) texto = texto.slice(dica[0].length);
  // O separador é o que mais aparece nas primeiras linhas, fora das aspas.
  const candidatos = new Map([[";", 0], [",", 0], ["\t", 0], ["|", 0]]);
  let dentro = false, quebras = 0;
  for (let i = 0; i < texto.length && quebras < 10; i++) {
    const c = texto[i];
    if (c === '"') { if (dentro && texto[i + 1] === '"') i++; else dentro = !dentro; }
    else if (!dentro && c === "\n") quebras++;
    else if (!dentro && candidatos.has(c)) candidatos.set(c, candidatos.get(c) + 1);
  }
  return lerTabela(texto, dica?.[1] ?? [...candidatos].sort((a, b) => b[1] - a[1])[0][0]);
}

/** Aceita .xlsx e qualquer texto tabular (CSV, TSV, TXT), pelo conteúdo do arquivo. */
export function lerPlanilha(buffer, nome) {
  const extensao = /\.([a-z0-9]+)$/i.exec(nome ?? "")?.[1]?.toLowerCase() ?? "";
  if (extensao && !EXTENSOES.has(extensao)) {
    falhar(extensao === "ods" || extensao === "numbers" ? "Salve a planilha como .xlsx ou CSV antes de importar." : "Escolha uma planilha: .xlsx, CSV, TSV ou TXT.");
  }
  if (!buffer?.length) falhar("O arquivo está vazio.");
  if (buffer.length > LIMITE_PLANILHA) falhar("A planilha passa de 5 MB. Divida o arquivo antes de importar.");
  const avisos = [];
  let lida;
  if (buffer[0] === 0x50 && buffer[1] === 0x4b) {
    lida = lerXlsx(buffer, MAX_LINHAS + LINHAS_ANTES_DO_CABECALHO);
    if (lida.abas > 1) avisos.push(`O arquivo tem ${lida.abas} abas: foi usada “${lida.aba}”. Para outra aba, salve-a num arquivo próprio.`);
  } else if (buffer[0] === 0xd0 && buffer[1] === 0xcf) {
    falhar("Este é o formato antigo do Excel (.xls). Abra a planilha e use Salvar como → .xlsx ou CSV.");
  } else lida = lerTexto(buffer);
  return montarPlanilha(lida.tabela, avisos);
}

/** O CSV de uma base, para abrir no Excel, alterar e importar de novo (ponto e vírgula, com BOM). */
export function planilhaEmCsv(colunas, linhas) {
  // Célula que começa com = + - @ ganha um apóstrofo: o Excel não a executa como fórmula.
  const celula = (v) => {
    const t = /^[=+\-@\t\r]/.test(v) && numeroDaPlanilha(v) === null ? `'${v}` : v;
    return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return `﻿${[colunas.map((c) => c.titulo), ...linhas].map((l) => l.map(celula).join(";")).join("\r\n")}\r\n`;
}

/** Os filtros e totais são calculados no servidor; o navegador recebe só os agregados. */
export function explorarPlanilha(base, consulta = {}) {
  const { colunas, linhas } = base;
  const indice = (valor) => /^\d{1,2}$/.test(String(valor ?? "")) && Number(valor) < colunas.length ? Number(valor) : null;
  const numericas = colunas.flatMap((c, i) => c.tipo === "numero" ? [i] : []);
  const padrao = colunas.findIndex((c) => c.tipo === "data");
  const dimensao = indice(consulta.dimensao) ?? (padrao >= 0 ? padrao : 0);
  const medida = consulta.medida === "contagem" ? null : indice(consulta.medida) ?? numericas[0] ?? null;
  const metrica = medida !== null && numericas.includes(medida) ? medida : null;
  const operacao = consulta.operacao === "media" && metrica !== null ? "media" : "soma";
  const busca = String(consulta.busca ?? "").trim().slice(0, 120);
  const filtroColuna = indice(consulta.coluna);
  const filtroValor = String(consulta.valor ?? "").slice(0, MAX_CELULA);
  const termo = busca.toLocaleLowerCase("pt-BR");
  const filtradas = linhas.filter((l) => (!termo || l.some((v) => v.toLocaleLowerCase("pt-BR").includes(termo)))
    && (filtroColuna === null || !filtroValor || l[filtroColuna] === filtroValor));
  const grupos = new Map();
  let total = 0, preenchidas = 0;
  for (const linha of filtradas) {
    const chave = colunas[dimensao].tipo === "data" ? dataDaPlanilha(linha[dimensao]) || "Sem data" : linha[dimensao].trim() || "Sem valor";
    const valor = metrica === null ? 1 : numeroDaPlanilha(linha[metrica]);
    if (!grupos.has(chave)) grupos.set(chave, { nome: chave, soma: 0, quantidade: 0 });
    if (valor !== null) { const g = grupos.get(chave); g.soma += valor; g.quantidade++; total += valor; preenchidas++; }
  }
  const agregados = [...grupos.values()].map((g) => ({ nome: g.nome, valor: operacao === "media" ? (g.quantidade ? g.soma / g.quantidade : 0) : g.soma }));
  const temporal = colunas[dimensao].tipo === "data";
  agregados.sort(temporal ? (a, b) => a.nome.localeCompare(b.nome) : (a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, "pt-BR"));
  const paginas = Math.max(1, Math.ceil(filtradas.length / 50));
  const pagina = Math.max(1, Math.min(paginas, Number.parseInt(consulta.pagina, 10) || 1));
  const opcoesFiltro = filtroColuna === null ? [] : [...new Set(linhas.map((l) => l[filtroColuna]))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return {
    dimensao, medida: metrica === null ? "contagem" : String(metrica), operacao, busca,
    coluna: filtroColuna === null ? "" : String(filtroColuna), valor: filtroValor, opcoesFiltro,
    quantidade: filtradas.length, total: operacao === "media" ? (preenchidas ? total / preenchidas : 0) : total,
    rotulo: metrica === null ? "Registros" : colunas[metrica].titulo, temporal, agregados,
    linhas: filtradas.slice((pagina - 1) * 50, pagina * 50), pagina, paginas,
  };
}
