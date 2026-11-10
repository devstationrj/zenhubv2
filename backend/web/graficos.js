// Graficos de montanha (area de uma serie so), desenhados no servidor.
//
// A conta fica aqui; o template so desenha o SVG com o que sai daqui, e
// a ilha React (frontend/react/graficos.jsx) acrescenta a linha que segue o mouse e a caixinha com
// o valor. Sem JavaScript o grafico continua la, e a tabela logo abaixo dele
// traz todos os numeros.
//
// Regras (de proposito, iguais em todos): uma serie por grafico — nada de
// empilhar nem de dois eixos; linha de 2px com o preenchimento bem suave por
// baixo (a "montanha"); linhas de grade finas e discretas; o eixo comeca no
// zero, para a altura da montanha dizer a verdade.

const LARGURA = 640;
const ALTURA = 220;
const MARGEM = { topo: 14, direita: 14, baixo: 26, esquerda: 44 };

// Passos "redondos" entre duas linhas de grade (vezes uma potencia de 10).
const PASSOS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/**
 * O topo do eixo: quatro faixas iguais, cada uma de um passo inteiro e redondo.
 * 7 -> 8 (de 2 em 2), 43 -> 60 (de 15 em 15), 1840 -> 2000 (de 500 em 500).
 * Passo inteiro de proposito: os graficos contam coisas (leads, negociacoes,
 * visualizacoes) e reais sem centavos — "2,5 leads" na grade nao existe.
 */
function topoRedondo(maximo) {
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
    // O que a ilha React (frontend/react/graficos.jsx) precisa para redesenhar e
    // animar: os pontos [x, y, rotulo, valor] e a moldura (grade, eixo, margens).
    dados: JSON.stringify(coords.map((c) => [c.x, c.y, c.rotulo, c.texto])),
    moldura: JSON.stringify({
      largura: LARGURA, altura: ALTURA, esquerda: MARGEM.esquerda, direita: LARGURA - MARGEM.direita,
      topo: MARGEM.topo, base, grade, eixoX: eixoX.map(({ x: ex, texto }) => ({ x: ex, texto })),
      vazio: pontos.every((p) => !p.valor),
    }),
    vazio: pontos.every((p) => !p.valor),
  };
}

/** Maior valor entre varias series — para graficos lado a lado usarem a mesma escala. */
export function maiorDe(...series) {
  return Math.max(0, ...series.flat().map((p) => p.valor));
}

// ------------------------------------------------------------------ pizza
//
// A rosca (pizza com o miolo vazado) de "quanto cada parte pesa no todo":
// origem das negociacoes, canal do atendimento, investimento por plataforma.
// Regras, iguais em todas:
//   - so partes de um mesmo todo (nunca series no tempo: isso e montanha);
//   - as fatias vao da maior para a menor, a partir do meio-dia, no sentido do relogio;
//   - no maximo CORES fatias com cor; o resto vira "Outros", em cinza, sempre por ultimo;
//   - a cor nunca fala sozinha: a legenda ao lado traz nome, valor e porcentagem,
//     e a tabela "Ver os numeros" traz tudo.
// As cores sao tokens (--serie-1 ... --serie-5 e --serie-outros no painel.css),
// uma por tema, conferidas para daltonismo e para o contraste com o cartao.

const PIZZA = { lado: 200, raio: 92, miolo: 58 };
const CORES = 5;
const porcento = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

/** Ponto na circunferencia: angulo 0 = meio-dia, crescendo no sentido do relogio. */
function polar(raio, angulo) {
  const c = PIZZA.lado / 2;
  const rad = (angulo - 90) * (Math.PI / 180);
  return [arred(c + raio * Math.cos(rad)), arred(c + raio * Math.sin(rad))];
}

/** O caminho de uma fatia da rosca, de `de` ate `ate` graus. Uma fatia so (100%) vira o anel inteiro. */
export function caminhoDaFatia(de, ate, raio = PIZZA.raio, miolo = PIZZA.miolo) {
  if (ate - de >= 359.99) {
    // Um arco de 360 graus nao se desenha: duas metades.
    const [ax, ay] = polar(raio, 0);
    const [bx, by] = polar(raio, 180);
    const [cx2, cy2] = polar(miolo, 0);
    const [dx, dy] = polar(miolo, 180);
    return `M${ax},${ay} A${raio},${raio} 0 1 1 ${bx},${by} A${raio},${raio} 0 1 1 ${ax},${ay} Z `
      + `M${cx2},${cy2} A${miolo},${miolo} 0 1 0 ${dx},${dy} A${miolo},${miolo} 0 1 0 ${cx2},${cy2} Z`;
  }
  const grande = ate - de > 180 ? 1 : 0;
  const [x1, y1] = polar(raio, de);
  const [x2, y2] = polar(raio, ate);
  const [x3, y3] = polar(miolo, ate);
  const [x4, y4] = polar(miolo, de);
  return `M${x1},${y1} A${raio},${raio} 0 ${grande} 1 ${x2},${y2} L${x3},${y3} A${miolo},${miolo} 0 ${grande} 0 ${x4},${y4} Z`;
}

/**
 * @param {Array<{nome: string, valor: number}>} itens  as partes do todo (zeros e negativos ficam de fora)
 * @param {object} [opcoes]
 * @param {(n:number)=>string} [opcoes.formatar]  como o valor aparece (legenda, tabela, miolo)
 * @param {string} [opcoes.unidade]  o que se conta, para o miolo ("negociações", "conversas")
 * @param {"inteiro"|"reais"} [opcoes.formato]  como o navegador escreve a soma quando alguem
 *   tira uma parte da conta na legenda (o servidor nao e chamado de novo)
 */
export function pizza(itens, { formatar = (n) => String(n), unidade = "", formato = "inteiro" } = {}) {
  const validos = itens
    .filter((i) => Number.isFinite(i.valor) && i.valor > 0)
    .sort((a, b) => b.valor - a.valor || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  // Seis partes cabem com cor; mais que isso, as menores somam "Outros".
  const comCor = validos.length > CORES + 1 ? validos.slice(0, CORES) : validos.slice(0, CORES + 1);
  const resto = validos.slice(comCor.length);
  const partes = comCor.map((i, k) => ({ nome: i.nome, valor: i.valor, cor: k < CORES ? `serie-${k + 1}` : "serie-outros" }));
  if (resto.length) {
    partes.push({
      nome: "Outros",
      valor: resto.reduce((soma, i) => soma + i.valor, 0),
      cor: "serie-outros",
      dentro: resto.map((i) => i.nome),
    });
  }
  const total = partes.reduce((soma, p) => soma + p.valor, 0);

  let angulo = 0;
  const fatias = partes.map((p) => {
    const parte = total ? p.valor / total : 0;
    const de = angulo;
    const ate = angulo + parte * 360;
    angulo = ate;
    return {
      ...p,
      texto: formatar(p.valor),
      pct: Math.round(parte * 1000) / 10,
      pct_texto: porcento.format(parte),
      de: arred(de),
      ate: arred(ate),
      caminho: caminhoDaFatia(de, ate),
    };
  });

  return {
    lado: PIZZA.lado,
    raio: PIZZA.raio,
    miolo: PIZZA.miolo,
    fatias,
    total,
    total_texto: formatar(total),
    unidade,
    vazio: !fatias.length,
    // O que a ilha React precisa: as fatias (sem os caminhos, que ela refaz animando).
    dados: JSON.stringify({
      unidade,
      formato,
      total: formatar(total),
      fatias: fatias.map((f) => ({ nome: f.nome, valor: f.valor, texto: f.texto, pct: f.pct, cor: f.cor, dentro: f.dentro ?? null })),
    }),
  };
}
