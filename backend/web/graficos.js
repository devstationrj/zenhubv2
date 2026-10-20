// Graficos de montanha (area de uma serie so), desenhados no servidor.
//
// A conta fica aqui; o template so desenha o SVG com o que sai daqui, e
// static/js/graficos.js acrescenta a linha que segue o mouse e a caixinha com
// o valor. Sem JavaScript o grafico continua la, e a tabela logo abaixo dele
// traz todos os numeros.
//
// Regras (de proposito, iguais em todos): uma serie por grafico — nada de
// empilhar nem de dois eixos; linha de 2px com o preenchimento bem suave por
// baixo (a "montanha"); linhas de grade finas e discretas; o eixo comeca no
// zero, para a altura da montanha dizer a verdade.

export const LARGURA = 640;
export const ALTURA = 220;
const MARGEM = { topo: 14, direita: 14, baixo: 26, esquerda: 44 };

// Passos "redondos" entre duas linhas de grade (vezes uma potencia de 10).
const PASSOS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/**
 * O topo do eixo: quatro faixas iguais, cada uma de um passo inteiro e redondo.
 * 7 -> 8 (de 2 em 2), 43 -> 60 (de 15 em 15), 1840 -> 2000 (de 500 em 500).
 * Passo inteiro de proposito: os graficos contam coisas (leads, negociacoes,
 * visualizacoes) e reais sem centavos — "2,5 leads" na grade nao existe.
 */
export function topoRedondo(maximo) {
  if (!(maximo > 0)) return 4;
  const bruto = maximo / 4;
  const ordem = 10 ** Math.floor(Math.log10(bruto));
  for (const p of PASSOS) {
    const passo = p * ordem;
    if (passo >= 1 && Number.isInteger(passo) && passo >= bruto) return 4 * passo;
  }
  return 4 * Math.max(1, 10 * ordem);
}

const arred = (n) => Math.round(n * 10) / 10;

/**
 * @param {Array<{rotulo: string, curto: string, valor: number}>} pontos  na ordem do tempo
 * @param {object} [opcoes]
 * @param {number} [opcoes.maximo]   topo do eixo — passe o mesmo para comparar varios graficos
 * @param {(n:number)=>string} [opcoes.formatar]  como o valor aparece (eixo, tabela, caixinha)
 * @param {number} [opcoes.rotulosX]  quantos rotulos no eixo de baixo (no maximo)
 */
export function montanha(pontos, { maximo = null, formatar = (n) => String(n), rotulosX = 6 } = {}) {
  const w = LARGURA - MARGEM.esquerda - MARGEM.direita;
  const h = ALTURA - MARGEM.topo - MARGEM.baixo;
  const topo = topoRedondo(maximo ?? Math.max(0, ...pontos.map((p) => p.valor)));
  const x = (i) => MARGEM.esquerda + (pontos.length < 2 ? w / 2 : (i / (pontos.length - 1)) * w);
  const y = (v) => MARGEM.topo + h - (Math.max(0, v) / topo) * h;
  const base = MARGEM.topo + h;

  const coords = pontos.map((p, i) => ({ ...p, x: arred(x(i)), y: arred(y(p.valor)), texto: formatar(p.valor) }));
  const linha = coords.map((c, i) => `${i ? "L" : "M"}${c.x},${c.y}`).join(" ");
  const area = coords.length
    ? `M${coords[0].x},${base} ${coords.map((c) => `L${c.x},${c.y}`).join(" ")} L${coords.at(-1).x},${base} Z`
    : "";

  // Quatro faixas de grade: 0, 1/4, 1/2, 3/4, topo.
  const grade = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: arred(y(topo * f)), texto: formatar(topo * f) }));

  // Rotulos de baixo espalhados; o ultimo ponto sempre aparece.
  const passo = Math.max(1, Math.ceil(pontos.length / rotulosX));
  const eixoX = coords
    .map((c, i) => ({ i, x: c.x, texto: c.curto }))
    .filter(({ i }) => i % passo === 0 || i === coords.length - 1)
    .filter((r, k, lista) => k === lista.length - 1 || lista.at(-1).i - r.i >= passo * 0.6);

  const ultimo = coords.at(-1) ?? null;
  return {
    largura: LARGURA,
    altura: ALTURA,
    esquerda: MARGEM.esquerda,
    direita: LARGURA - MARGEM.direita,
    topo: MARGEM.topo,
    base,
    linha,
    area,
    grade,
    eixoX,
    ultimo,
    pontos: coords,
    // O que o graficos.js precisa para a linha que segue o mouse.
    dados: JSON.stringify(coords.map((c) => [c.x, c.y, c.rotulo, c.texto])),
    vazio: pontos.every((p) => !p.valor),
  };
}

/** Maior valor entre varias series — para graficos lado a lado usarem a mesma escala. */
export function maiorDe(...series) {
  return Math.max(0, ...series.flat().map((p) => p.valor));
}
