// Leitor mínimo de .xlsx (Excel, Google Planilhas, LibreOffice), sem dependência:
// o arquivo é um ZIP com XML dentro. Só os VALORES são lidos — fórmulas nunca são
// executadas (vale o último resultado que o Excel gravou), macros e imagens são ignoradas.
import { inflateRawSync } from "node:zlib";

// Uma planilha de 5 MB pode abrir em dezenas de MB de XML: há um teto por arquivo interno.
const TETO_POR_ENTRADA = 60 * 1024 * 1024;
const MAX_COLUNAS_LIDAS = 500;

const falhar = (mensagem) => { throw new Error(mensagem); };
const ILEGIVEL = "Não foi possível ler este arquivo do Excel. Abra a planilha e salve de novo como .xlsx ou CSV.";

/** O índice do ZIP (diretório central): nome → onde está e como foi comprimido. */
function entradasDoZip(buf) {
  let fim = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { fim = i; break; }
  }
  if (fim < 0) falhar(ILEGIVEL);
  const total = buf.readUInt16LE(fim + 10);
  let pos = buf.readUInt32LE(fim + 16);
  const entradas = new Map();
  for (let n = 0; n < total && pos + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const tamanhoDoNome = buf.readUInt16LE(pos + 28);
    const nome = buf.toString("utf8", pos + 46, pos + 46 + tamanhoDoNome);
    entradas.set(nome, { metodo: buf.readUInt16LE(pos + 10), comprimido: buf.readUInt32LE(pos + 20), local: buf.readUInt32LE(pos + 42) });
    pos += 46 + tamanhoDoNome + buf.readUInt16LE(pos + 30) + buf.readUInt16LE(pos + 32);
  }
  return entradas;
}

function abrir(buf, entradas, nome) {
  const e = entradas.get(nome);
  if (!e) return null;
  if (e.local + 30 > buf.length || buf.readUInt32LE(e.local) !== 0x04034b50) falhar(ILEGIVEL);
  const inicio = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
  const dados = buf.subarray(inicio, inicio + e.comprimido);
  try {
    if (e.metodo === 0) return dados.toString("utf8");
    if (e.metodo === 8) return inflateRawSync(dados, { maxOutputLength: TETO_POR_ENTRADA }).toString("utf8");
  } catch (erro) {
    if (erro?.code === "ERR_BUFFER_TOO_LARGE") falhar("Esta planilha é grande demais. Divida em arquivos menores antes de importar.");
  }
  return falhar(ILEGIVEL);
}

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const texto = (xml) => xml.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (tudo, e) => {
  if (e[0] !== "#") return ENTIDADES[e.toLowerCase()] ?? tudo;
  const codigo = e[1].toLowerCase() === "x" ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10);
  return codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : "";
});
const atributo = (tag, nome) => new RegExp(`(?:^|\\s)${nome}="([^"]*)"`).exec(tag)?.[1];
/** O texto de um <si> ou <is>: todos os <t>, menos a leitura fonética (<rPh>). */
const textoRico = (xml) => [...xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, "").matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => texto(m[1])).join("");

/** Para cada estilo de célula (o atributo s), se é data, hora ou porcentagem. */
function estilos(xml) {
  if (!xml) return [];
  const proprios = new Map();
  for (const m of xml.matchAll(/<(?:\w+:)?numFmt\s([^>]*?)\/?>/g)) proprios.set(Number(atributo(m[1], "numFmtId")), texto(atributo(m[1], "formatCode") ?? ""));
  const bloco = /<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(xml)?.[0] ?? "";
  return [...bloco.matchAll(/<(?:\w+:)?xf\s([^>]*?)\/?>/g)].map((m) => {
    const id = Number(atributo(m[1], "numFmtId") ?? 0);
    // Tira o que está entre aspas e colchetes ([$-416], "texto") antes de procurar d/m/a/h.
    const codigo = (proprios.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
    if (id === 9 || id === 10 || codigo.includes("%")) return "porcentagem";
    if ((id >= 14 && id <= 17) || id === 22 || /[dy]/i.test(codigo)) return "data";
    if ((id >= 18 && id <= 21) || (id >= 45 && id <= 47) || /[hs]/i.test(codigo)) return "hora";
    return "";
  });
}

function numeroEmTexto(n) {
  if (!Number.isFinite(n)) return "";
  const t = String(Number.isInteger(n) ? n : Number(n.toFixed(10)));
  return t.replace(".", ","); // como o Excel em português mostra: 1234,5
}

const dois = (n) => String(n).padStart(2, "0");
function dataEmTexto(serial, base1904, soHora) {
  if (!Number.isFinite(serial) || serial < 0 || serial > 2958465) return numeroEmTexto(serial);
  const dias = Math.floor(serial + 1e-9);
  const minutos = Math.round((serial - dias) * 1440);
  const hora = `${dois(Math.floor(minutos / 60) % 24)}:${dois(minutos % 60)}`;
  if (soHora && dias === 0) return hora;
  const d = new Date(Date.UTC(base1904 ? 1904 : 1899, base1904 ? 0 : 11, base1904 ? 1 : 30) + dias * 86400000);
  const data = `${dois(d.getUTCDate())}/${dois(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  return minutos ? `${data} ${hora}` : data;
}

function indiceDaColuna(referencia) {
  const letras = /^[A-Z]+/i.exec(referencia ?? "")?.[0];
  if (!letras) return null;
  let n = 0;
  for (const c of letras.toUpperCase()) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

function lerAba(xml, compartilhados, tipos, base1904, maxLinhas) {
  const tabela = [];
  let cortada = false;
  // Linha vazia autofechada (<row r="5"/>) confundiria o par <row>…</row>.
  xml = xml.replace(/<(?:\w+:)?row(?:\s[^>]*)?\/>/g, "");
  for (const linha of xml.matchAll(/<(?:\w+:)?row(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const celulas = [];
    let proxima = 0;
    for (const c of linha[1].matchAll(/<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const atributos = c[1] ?? "", miolo = c[2] ?? "";
      const coluna = indiceDaColuna(atributo(atributos, "r")) ?? proxima;
      proxima = coluna + 1;
      if (coluna >= MAX_COLUNAS_LIDAS) continue;
      const tipo = atributo(atributos, "t") ?? "n";
      const bruto = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(miolo)?.[1] ?? "";
      let valor = "";
      if (tipo === "s") valor = compartilhados[Number(bruto)] ?? "";
      else if (tipo === "inlineStr") valor = textoRico(miolo);
      else if (tipo === "str") valor = texto(bruto);
      else if (tipo === "b") valor = bruto === "1" ? "Sim" : "Não";
      else if (tipo === "e") valor = "";
      else if (tipo === "d") valor = /^(\d{4})-(\d{2})-(\d{2})/.exec(bruto)?.slice(1).reverse().join("/") ?? texto(bruto);
      else if (bruto !== "") {
        const n = Number(bruto), estilo = tipos[Number(atributo(atributos, "s") ?? -1)] ?? "";
        valor = estilo === "data" || estilo === "hora" ? dataEmTexto(n, base1904, estilo === "hora")
          : estilo === "porcentagem" ? `${numeroEmTexto(n * 100)}%` : numeroEmTexto(n);
      }
      while (celulas.length < coluna) celulas.push("");
      celulas[coluna] = valor;
    }
    if (!celulas.some((v) => v.trim())) continue;
    if (tabela.length >= maxLinhas) { cortada = true; break; }
    tabela.push(celulas);
  }
  return { tabela, cortada };
}

/**
 * Devolve { tabela, cortada, aba, abas }: a primeira aba que tem dados, como matriz de textos.
 * Datas viram dd/mm/aaaa e números usam vírgula decimal, como o CSV exportado em português.
 */
export function lerXlsx(buffer, maxLinhas) {
  const entradas = entradasDoZip(buffer);
  const pasta = abrir(buffer, entradas, "xl/workbook.xml");
  if (!pasta) {
    if (entradas.has("content.xml")) falhar("Arquivos .ods ainda não são lidos. Salve a planilha como .xlsx ou CSV.");
    falhar("Este arquivo não é uma planilha do Excel. Envie .xlsx ou CSV.");
  }
  const relacoes = new Map();
  for (const m of (abrir(buffer, entradas, "xl/_rels/workbook.xml.rels") ?? "").matchAll(/<(?:\w+:)?Relationship\s([^>]*?)\/?>/g)) {
    const destino = atributo(m[1], "Target") ?? "";
    relacoes.set(atributo(m[1], "Id"), destino.startsWith("/") ? destino.slice(1) : `xl/${destino}`);
  }
  const abas = [...pasta.matchAll(/<(?:\w+:)?sheet\s([^>]*?)\/?>/g)].map((m) => ({
    nome: texto(atributo(m[1], "name") ?? "Planilha"),
    caminho: relacoes.get(atributo(m[1], "r:id") ?? atributo(m[1], "\\w+:id")),
  })).filter((a) => a.caminho && entradas.has(a.caminho));
  if (!abas.length) falhar(ILEGIVEL);
  const compartilhados = [...(abrir(buffer, entradas, "xl/sharedStrings.xml") ?? "").replace(/<((?:\w+:)?si)\/>/g, "<$1></$1>").matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => textoRico(m[1]));
  const tipos = estilos(abrir(buffer, entradas, "xl/styles.xml"));
  const base1904 = /date1904="(?:1|true)"/.test(pasta);
  let escolhida = null;
  for (const aba of abas) {
    const lida = lerAba(abrir(buffer, entradas, aba.caminho), compartilhados, tipos, base1904, maxLinhas);
    escolhida ??= { ...lida, aba: aba.nome };
    if (lida.tabela.length >= 2) { escolhida = { ...lida, aba: aba.nome }; break; }
  }
  return { ...escolhida, abas: abas.length };
}
