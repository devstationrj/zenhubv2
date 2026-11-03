// O Mural (22/10/2026; refeito em 03/11/2026 como o portal do g1): os avisos da
// empresa inteira, num enquadramento só.
//
// Quem vê: toda conta logada — o Mural é a aba da empresa inteira, seja qual for o
// nível ou a configuração das equipes, e todo aviso é para todo mundo (não se escolhe
// equipe nem "tipo" ao publicar; a coluna equipe_id ficou no banco por histórico e é
// ignorada na leitura). Quem publica: quem faz parte do Corporativo (vê essa aba), ou
// quem administra. Quem mexe num aviso: quem o escreveu, ou quem administra.
//
// O enquadramento (dadosDoPalco) divide os avisos sozinho, sem ninguém escolher:
//   - o DESTAQUE, grande à esquerda: o fixado mais recente, ou o aviso mais novo;
//   - os IMPORTANTES, três à direita: os próximos da fila;
//   - a ESTEIRA, o carrossel em cima de tudo: todos os avisos, passando sozinhos.
// A fila é fixados primeiro, depois do mais novo ao mais velho.

import { iniciaisDe } from "./equipes.js";
import { podeAdministrar } from "./permissoes.js";
import { agoraParaBanco } from "./tempo.js";

const IMPORTANTES = 3;
const NA_ESTEIRA = 30;

/**
 * Publica no Mural quem faz parte do Corporativo — quem vê essa aba, pela
 * configuração das equipes — e quem administra. O nível de edição não entra:
 * a Diretoria que está no Corporativo publica; o Marketing que não está, não.
 */
export function podePublicarNoMural(usuario, veAba) {
  if (!usuario) return false;
  if (podeAdministrar(usuario)) return true;
  return Boolean(veAba?.("perfis"));
}

export function podeMexerNoAviso(usuario, aviso) {
  if (!usuario) return false;
  if (podeAdministrar(usuario)) return true;
  return Boolean(aviso?.criado_por_id) && aviso.criado_por_id === usuario.id;
}

const AVISO_COM_NOMES = `
  SELECT a.*, u.username AS autor_username, r.nome AS autor_nome, r.foto AS autor_foto, r.area AS autor_area
    FROM core_aviso a
    LEFT JOIN auth_user u ON u.id = a.criado_por_id
    LEFT JOIN core_responsavel r ON r.usuario_id = a.criado_por_id`;

/** As primeiras palavras do texto, para o cartão. */
function resumoDe(texto, tamanho = 180) {
  const limpo = String(texto ?? "").replace(/\s+/g, " ").trim();
  if (limpo.length <= tamanho) return limpo;
  return `${limpo.slice(0, tamanho).replace(/\s+\S*$/, "")}…`;
}

/** As linhas do texto, para as chamadas embaixo do título (como as do g1). */
function linhasDe(texto, maximo = 3, tamanho = 110) {
  return String(texto ?? "").split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(0, maximo).map((l) => resumoDe(l, tamanho));
}

function decorar(a, usuario) {
  const autor = a.autor_nome || a.autor_username || "";
  return {
    ...a,
    capa: a.capa || "",
    fixado: Boolean(a.fixado),
    autor,
    autor_area: a.autor_area || "",
    autor_iniciais: iniciaisDe(autor),
    resumo: resumoDe(a.texto),
    linhas: linhasDe(a.texto),
    pode_mexer: podeMexerNoAviso(usuario, a),
  };
}

/** Todos os avisos, fixados primeiro e depois do mais novo ao mais velho. */
export async function avisos(banco, usuario, { limite = null } = {}) {
  const linhas = await banco.consultar(
    `${AVISO_COM_NOMES} ORDER BY a.fixado DESC, a.criado_em DESC, a.id DESC${limite ? ` LIMIT ${Number(limite)}` : ""}`,
  );
  return linhas.map((a) => decorar(a, usuario));
}

/** Um aviso, ou null se não existe. */
export async function avisoPorId(banco, usuario, id) {
  const a = await banco.um(`${AVISO_COM_NOMES} WHERE a.id = ?`, [id]);
  return a ? decorar(a, usuario) : null;
}

/**
 * O enquadramento do portal, para o template e para a ilha React: destaque,
 * importantes e a esteira. Só o que a tela mostra, sem o texto inteiro.
 */
export function dadosDoPalco(lista, urlDe) {
  const leve = (a) => ({
    id: a.id, titulo: a.titulo, resumo: a.resumo, linhas: a.linhas, capa: a.capa, fixado: a.fixado,
    autor: a.autor, autor_area: a.autor_area, autor_foto: a.autor_foto || "", autor_iniciais: a.autor_iniciais,
    criado_em: a.criado_em, link: urlDe(a.id),
  });
  const [principal, ...resto] = lista;
  return {
    principal: principal ? leve(principal) : null,
    importantes: resto.slice(0, IMPORTANTES).map(leve),
    esteira: lista.slice(0, NA_ESTEIRA).map(leve),
  };
}

/** Fixa ou desafixa (quem administra). */
export async function alternarFixado(banco, id) {
  const a = await banco.um("SELECT fixado FROM core_aviso WHERE id = ?", [id]);
  if (!a) return null;
  const novo = a.fixado ? 0 : 1;
  await banco.executar("UPDATE core_aviso SET fixado = ?, atualizado_em = ? WHERE id = ?", [novo, agoraParaBanco(), id]);
  return Boolean(novo);
}
