// O enquadramento das imagens personalizadas (03/11/2026): onde uma arte enviada
// pela equipe aparece recortada (capa do aviso, do projeto, do arquivo, do
// influenciador, a foto da pessoa), a pessoa escolhe que ponto da imagem fica no
// centro do recorte (foco, em % da largura e da altura) e quanto aproximar (zoom,
// em %). Fica em core_ajusteimagem, por caminho do arquivo em media/: o arquivo tem
// um nome UUID e nunca é reaproveitado, então a linha de um arquivo apagado só
// fica órfã, sem efeito. Quem aplica é static/js/enquadramento.js, a partir do mapa
// que toda tela logada leva no <body> (data-ajustes).

import { agoraParaBanco } from "./tempo.js";

export const ZOOM_MINIMO = 100;
export const ZOOM_MAXIMO = 250;

/** Um caminho relativo de media/, sem subidas nem barras duplas. */
export function caminhoValido(arquivo) {
  return typeof arquivo === "string" && /^[a-z0-9_-]+(?:\/[a-z0-9_.-]+)+$/i.test(arquivo) && !arquivo.includes("..");
}

function inteiroEntre(v, minimo, maximo) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= minimo && n <= maximo ? n : null;
}

/** Normaliza o que veio do formulário; null se algo está fora da régua. */
export function ajusteValido({ foco_x, foco_y, zoom }) {
  const x = inteiroEntre(foco_x, 0, 100);
  const y = inteiroEntre(foco_y, 0, 100);
  const z = inteiroEntre(zoom, ZOOM_MINIMO, ZOOM_MAXIMO);
  if (x === null || y === null || z === null) return null;
  return { foco_x: x, foco_y: y, zoom: z };
}

/** { "mural/2026/11/x.png": [50, 30, 120], ... } — só as imagens ajustadas. */
export async function todos(banco) {
  const linhas = await banco.consultar("SELECT arquivo, foco_x, foco_y, zoom FROM core_ajusteimagem");
  return Object.fromEntries(linhas.map((l) => [l.arquivo, [l.foco_x, l.foco_y, l.zoom]]));
}

export async function obter(banco, arquivo) {
  const l = await banco.um("SELECT arquivo, foco_x, foco_y, zoom FROM core_ajusteimagem WHERE arquivo = ?", [arquivo]);
  return l ?? { arquivo, foco_x: 50, foco_y: 50, zoom: 100 };
}

/** Grava (ou volta ao padrão, apagando a linha, quando é o centro sem zoom). */
export async function salvar(banco, arquivo, ajuste) {
  const padrao = ajuste.foco_x === 50 && ajuste.foco_y === 50 && ajuste.zoom === 100;
  if (padrao) {
    await banco.executar("DELETE FROM core_ajusteimagem WHERE arquivo = ?", [arquivo]);
    return;
  }
  const agora = agoraParaBanco();
  const r = await banco.executar("UPDATE core_ajusteimagem SET foco_x = ?, foco_y = ?, zoom = ?, atualizado_em = ? WHERE arquivo = ?", [ajuste.foco_x, ajuste.foco_y, ajuste.zoom, agora, arquivo]);
  if (!r.alterados) await banco.inserir("core_ajusteimagem", { arquivo, ...ajuste, atualizado_em: agora }, { retorno: null });
}
