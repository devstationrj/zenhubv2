// CSV de Excel/Google Planilhas: preserva o texto original e nunca executa fórmulas.
import { createHash } from "node:crypto";
import { dataValida } from "./tempo.js";

export const LIMITE_CSV = 2 * 1024 * 1024;
const MAX_LINHAS = 10000;
const MAX_COLUNAS = 50;
const MAX_CELULA = 2000;

function falhar(mensagem) { throw new Error(mensagem); }

/** Um leitor de estados, para aspas, separadores e quebras dentro da mesma célula. */
function lerTabela(texto, separador, limite = MAX_LINHAS + 1) {
  const tabela = [];
  let linha = [], celula = "", aspas = false, fechou = false;
  const guardarCelula = () => {
    if (celula.length > MAX_CELULA) falhar(`Uma célula passa de ${MAX_CELULA} caracteres.`);
    linha.push(celula);
    if (linha.length > MAX_COLUNAS) falhar(`Use até ${MAX_COLUNAS} colunas por planilha.`);
    celula = ""; fechou = false;
  };
  const guardarLinha = () => {
    guardarCelula();
    if (linha.some((c) => c.trim())) tabela.push(linha);
    if (tabela.length > limite) falhar(`Use até ${MAX_LINHAS.toLocaleString("pt-BR")} linhas por planilha.`);
    linha = [];
  };
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { celula += '"'; i++; }
      else if (c === '"') { aspas = false; fechou = true; }
      else celula += c;
    } else if (c === separador) guardarCelula();
    else if (c === "\r" || c === "\n") { guardarLinha(); if (c === "\r" && texto[i + 1] === "\n") i++; }
    else if (c === '"' && !celula && !fechou) aspas = true;
    else if (fechou && /[ \t]/.test(c)) continue;
    else if (fechou || c === '"') falhar("Há aspas fora de lugar no CSV. Exporte novamente a planilha.");
    else celula += c;
    if (celula.length > MAX_CELULA) falhar(`Uma célula passa de ${MAX_CELULA} caracteres.`);
  }
  if (aspas) falhar("Uma célula ficou com aspas abertas. Exporte novamente a planilha.");
  if (celula || linha.length || fechou) guardarLinha();
  return tabela;
}

export function numeroDaPlanilha(valor) {
  let t = String(valor).trim().replace(/^R\$\s*/, "").replace(/\s*%$/, "").replace(/\u00a0/g, "");
  if (!t) return null;
  if (t.includes(",")) {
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

export function lerPlanilha(buffer, nome) {
  if (!/\.csv$/i.test(nome ?? "")) falhar("Escolha um arquivo CSV exportado do Excel ou Google Planilhas.");
  if (!buffer?.length) falhar("O CSV está vazio.");
  if (buffer.length > LIMITE_CSV) falhar("O CSV passa de 2 MB. Divida a planilha antes de importar.");
  let texto;
  try { texto = new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
  catch { texto = new TextDecoder("windows-1252").decode(buffer); }
  texto = texto.replace(/^\uFEFF/, "").replace(/^(?:[ \t]*(?:\r\n|\r|\n))+/, "");
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(texto)) falhar("Este arquivo não é um CSV de texto.");
  const dica = /^sep=([;,\t])(?:\r\n|\r|\n)/i.exec(texto);
  if (dica) texto = texto.slice(dica[0].length);
  // Só o cabeçalho, respeitando aspas, para escolher o delimitador sem analisar 3 vezes o arquivo.
  let fim = 0, dentro = false;
  for (; fim < texto.length; fim++) {
    if (texto[fim] === '"') { if (dentro && texto[fim + 1] === '"') fim++; else dentro = !dentro; }
    if (!dentro && /[\r\n]/.test(texto[fim])) break;
  }
  const cabecalho = texto.slice(0, fim);
  const candidatos = new Map([[";", 0], [",", 0], ["\t", 0]]);
  dentro = false;
  for (let i = 0; i < cabecalho.length; i++) {
    const c = cabecalho[i];
    if (c === '"') { if (dentro && cabecalho[i + 1] === '"') i++; else dentro = !dentro; }
    else if (!dentro && candidatos.has(c)) candidatos.set(c, candidatos.get(c) + 1);
  }
  const separador = dica?.[1] ?? [...candidatos].sort((a, b) => b[1] - a[1])[0][0];
  const tabela = lerTabela(texto, separador);
  if (tabela.length < 2) falhar("Inclua uma linha de títulos e pelo menos uma linha de dados.");
  const titulos = tabela.shift().map((t) => t.trim());
  if (titulos.some((t) => !t || t.length > 100)) falhar("Cada coluna precisa de um título com até 100 caracteres.");
  if (new Set(titulos.map((t) => t.toLocaleLowerCase("pt-BR"))).size !== titulos.length) falhar("Os títulos das colunas precisam ser diferentes.");
  const irregular = tabela.findIndex((l) => l.length !== titulos.length);
  if (irregular !== -1) falhar(`A linha de dados ${irregular + 1} tem uma quantidade diferente de colunas.`);
  const colunas = titulos.map((titulo, i) => {
    const valores = tabela.map((l) => l[i]).filter((v) => v.trim());
    const tipo = valores.length && valores.every((v) => dataDaPlanilha(v)) ? "data"
      : valores.length && valores.every((v) => numeroDaPlanilha(v) !== null) ? "numero" : "texto";
    return { titulo, tipo };
  });
  const hash = createHash("sha256").update(JSON.stringify([titulos, tabela])).digest("hex");
  return { colunas, linhas: tabela, hash };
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
