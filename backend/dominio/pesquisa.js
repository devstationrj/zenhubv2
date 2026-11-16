// Pesquisa anônima da equipe (10/11/2026): o "Pulso da equipe".
//
// Quem responde não entra com conta, e a linha gravada não diz quem foi nem
// quando (só o mês). O painel só mostra números com 3 respostas ou mais no mês,
// e os comentários saem embaralhados, sem as notas ao lado: numa equipe pequena,
// a ordem de chegada ou a nota junto do texto entregariam quem escreveu.

import { randomInt } from "node:crypto";

import { gravarConfiguracao } from "./configuracao.js";
import { hojeNoFuso } from "./tempo.js";

// 11/11/2026: só duas escolhas, mais as observações (`plano_obs`). Respostas antigas
// com as quatro opções de antes continuam contando no painel, com o nome que tinham.
export const PLANOS = ["Quero participar", "Não quero participar"];
const NOTAS = [
  ["satisfacao", "Satisfação geral"],
  ["clima", "Clima com a equipe"],
  ["lideranca", "Clareza da liderança"],
  ["reconhecimento", "Reconhecimento"],
];
const MINIMO_DE_RESPOSTAS = 3;
export const TAMANHO_DO_COMENTARIO = 1500;

/**
 * Percepções abertas, apresentadas no contexto de cada fase da pesquisa. Desde 16/11/2026 são
 * todas obrigatórias; só as observações do plano de saúde (`plano_obs`) continuam livres.
 */
const PERGUNTAS_ABERTAS = [
  ["sentimento_empresa", "Qual sentimento você tem em relação à empresa?"],
  ["melhorias_recentes", "Você percebeu alguma melhoria nos últimos meses? Se sim, o que percebeu?"],
  ["ambiente_trabalho", "Qual é a sua percepção em relação ao ambiente de trabalho? Detalhe com o que você não concorda e o que sugere de melhoria."],
  ["lideranca_setor", "O que você enxerga da sua liderança de setor?"],
  ["lideranca_corporativa", "O que você enxerga da sua liderança corporativa?"],
  ["comentario", "O que você acha que falta na empresa para melhorar em um aspecto geral?"],
  ["pontos_fortes", "O que você acha que tem na empresa que é muito bom e precisa ser intensificado?"],
  ["obstaculos", "Existe algo no setor ou na empresa que atrapalhe o seu desempenho?"],
];

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

// Aberta ou oculta (11/11/2026): quem administra fecha a pesquisa na Administração.
// Oculta, o botão some da entrada e /pesquisa/ não aceita resposta; os resultados ficam.
// Sem linha em core_configuracao, está aberta (era assim antes da chave existir).
const CHAVE_ABERTA = "pesquisa_aberta";

export async function estaAberta(banco) {
  const linha = await banco.um("SELECT valor FROM core_configuracao WHERE chave = ?", [CHAVE_ABERTA]);
  return linha ? linha.valor === "1" : true;
}

export const definirAberta = (banco, aberta) => gravarConfiguracao(banco, CHAVE_ABERTA, aberta ? "1" : "0");

export const cicloAtual = (fuso, agora = new Date()) => hojeNoFuso(fuso, agora).slice(0, 7);
const nomeDoCiclo = (ciclo) => {
  const [ano, mes] = String(ciclo).split("-");
  return `${MESES[Number(mes) - 1] ?? mes} de ${ano}`;
};

function inteiro(valor, de, ate) {
  const texto = String(valor ?? "").trim();
  if (!/^\d{1,2}$/.test(texto)) return null;
  const n = Number(texto);
  return n >= de && n <= ate ? n : null;
}

/** Confere o envio. Devolve { valores, erros } — erros por campo, em frase. */
export function validar(corpo = {}) {
  const valores = {};
  const erros = {};
  for (const [campo] of NOTAS) {
    valores[campo] = inteiro(corpo[campo], 1, 5);
    if (valores[campo] === null) erros[campo] = "Escolha de 1 a 5 estrelas.";
  }
  valores.enps = inteiro(corpo.enps, 0, 10);
  if (valores.enps === null) erros.enps = "Escolha uma nota de 0 a 10.";
  valores.plano = PLANOS.includes(corpo.plano) ? corpo.plano : null;
  if (!valores.plano) erros.plano = "Escolha uma das opções sobre o plano de saúde.";
  for (const campo of ["plano_obs", ...PERGUNTAS_ABERTAS.map(([nome]) => nome)]) {
    const texto = String(corpo[campo] ?? "").trim();
    if (texto.length > TAMANHO_DO_COMENTARIO) erros[campo] = `Escreva no máximo ${TAMANHO_DO_COMENTARIO} caracteres.`;
    else if (!texto && campo !== "plano_obs") erros[campo] = "Responda a esta pergunta.";
    valores[campo] = texto || null;
  }
  return { valores, erros };
}

export async function gravar(banco, ciclo, v) {
  await banco.inserir("core_respostapesquisa", {
    ciclo, satisfacao: v.satisfacao, enps: v.enps, clima: v.clima, lideranca: v.lideranca,
    reconhecimento: v.reconhecimento, plano: v.plano, plano_obs: v.plano_obs,
    ...Object.fromEntries(PERGUNTAS_ABERTAS.map(([campo]) => [campo, v[campo] ?? null])),
  });
}

function embaralhar(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

const decimal = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const media = (linhas, campo) => linhas.reduce((s, l) => s + Number(l[campo]), 0) / linhas.length;

/** Tudo o que o painel mostra de um mês. Com menos de 3 respostas, só a contagem. */
export async function resultados(banco, ciclo) {
  const ciclos = (await banco.consultar("SELECT ciclo, COUNT(*) AS n FROM core_respostapesquisa GROUP BY ciclo ORDER BY ciclo DESC"))
    .map((c) => ({ ciclo: c.ciclo, nome: nomeDoCiclo(c.ciclo), n: Number(c.n) }));
  const escolhido = ciclos.some((c) => c.ciclo === ciclo) ? ciclo : (ciclos[0]?.ciclo ?? ciclo);
  const linhas = await banco.consultar(
    `SELECT satisfacao, enps, clima, lideranca, reconhecimento, plano, plano_obs,
      ${PERGUNTAS_ABERTAS.map(([campo]) => campo).join(", ")}
      FROM core_respostapesquisa WHERE ciclo = ?`,
    [escolhido],
  );
  const base = { ciclos, ciclo: escolhido, nome: nomeDoCiclo(escolhido), total: linhas.length, minimo: MINIMO_DE_RESPOSTAS };
  if (linhas.length < MINIMO_DE_RESPOSTAS) return { ...base, mostrar: false };

  const n = linhas.length;
  const promotores = linhas.filter((l) => Number(l.enps) >= 9).length;
  const detratores = linhas.filter((l) => Number(l.enps) <= 6).length;
  const enps = Math.round(((promotores - detratores) / n) * 100);
  const dimensoes = NOTAS.map(([campo, nome]) => {
    const m = media(linhas, campo);
    const distribuicao = [1, 2, 3, 4, 5].map((nota) => ({ nota, n: linhas.filter((l) => Number(l[campo]) === nota).length }));
    return { campo, nome, media: m, media_texto: decimal.format(m), distribuicao };
  });
  const clima = Math.round(dimensoes.reduce((s, d) => s + (d.media - 1) / 4, 0) / dimensoes.length * 100);
  const nomesDoPlano = [...new Set([...PLANOS, ...linhas.map((l) => l.plano)])];
  const contagemPlano = nomesDoPlano.map((nome) => ({ nome, valor: linhas.filter((l) => l.plano === nome).length }));
  const escala = Array.from({ length: 11 }, (_, nota) => ({ nota, n: linhas.filter((l) => Number(l.enps) === nota).length }));
  const percepcoes = PERGUNTAS_ABERTAS.map(([campo, pergunta]) => ({
    campo, pergunta, respostas: embaralhar(linhas.map((l) => l[campo]).filter(Boolean)),
  }));

  return {
    ...base,
    mostrar: true,
    satisfacao_texto: decimal.format(media(linhas, "satisfacao")),
    enps, enps_texto: `${enps > 0 ? "+" : ""}${enps}`,
    promotores, neutros: n - promotores - detratores, detratores,
    clima,
    dimensoes,
    escala,
    plano: contagemPlano,
    observacoes_plano: embaralhar(linhas.map((l) => l.plano_obs).filter(Boolean)),
    percepcoes,
    comentarios: percepcoes.find((p) => p.campo === "comentario").respostas,
    // CSV: só as notas, embaralhadas e sem os comentários (que ficariam ao lado da nota).
    csv: [
      ["satisfacao", "enps", "clima", "lideranca", "reconhecimento", "plano"].join(";"),
      ...embaralhar(linhas).map((l) => [l.satisfacao, l.enps, l.clima, l.lideranca, l.reconhecimento, `"${l.plano}"`].join(";")),
    ].join("\r\n"),
  };
}
