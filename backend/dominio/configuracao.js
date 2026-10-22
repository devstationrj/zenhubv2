// Configuracao do painel inteiro: chave -> valor em core_configuracao (22/10/2026).
//
// Hoje guarda uma coisa so: quais abas em desenvolvimento ja aparecem para todo
// mundo. Conexoes e Corporativo nascem escondidas — so o superusuario as ve, com
// a marca "em desenvolvimento" — e quem administra libera na Administracao quando
// a tela estiver pronta. A regra e conferida na rota (404 para quem nao pode ver,
// como se a tela nao existisse), nao so no menu.

import { agoraParaBanco } from "./tempo.js";

/** As abas que podem ficar escondidas: chave da aba -> rotulo. */
export const ABAS_OCULTAVEIS = [
  ["mural", "Mural"],
  ["chat", "Chat"],
  ["conexoes", "Conexões"],
  ["perfis", "Corporativo"],
];

const chaveDaAba = (aba) => `aba_${aba}_visivel`;

export async function lerConfiguracao(banco, chave, padrao = "") {
  const linha = await banco.um("SELECT valor FROM core_configuracao WHERE chave = ?", [chave]);
  return linha ? String(linha.valor) : padrao;
}

export async function gravarConfiguracao(banco, chave, valor) {
  const agora = agoraParaBanco();
  const r = await banco.executar("UPDATE core_configuracao SET valor = ?, atualizado_em = ? WHERE chave = ?", [String(valor), agora, chave]);
  if (!r.alterados) await banco.inserir("core_configuracao", { chave, valor: String(valor), atualizado_em: agora }, { retorno: null });
}

/** { conexoes: false, perfis: true }: o que esta liberado para todo mundo. */
export async function abasLiberadas(banco) {
  const linhas = await banco.consultar("SELECT chave, valor FROM core_configuracao WHERE chave LIKE 'aba_%_visivel'");
  const mapa = new Map(linhas.map((l) => [l.chave, l.valor === "1"]));
  return Object.fromEntries(ABAS_OCULTAVEIS.map(([aba]) => [aba, mapa.get(chaveDaAba(aba)) ?? false]));
}

export async function liberarAba(banco, aba, visivel) {
  // Chaves antigas sao aceitas por ferramentas de manutencao; a esteira agora
  // pertence a Projetos e nao e mais uma aba que possa ser escondida sozinha.
  if (["esteira", "pauta", "fluxo"].includes(aba)) return;
  if (!ABAS_OCULTAVEIS.some(([a]) => a === aba)) throw new Error(`aba desconhecida: ${aba}`);
  await gravarConfiguracao(banco, chaveDaAba(aba), visivel ? "1" : "0");
}

/** Esta conta ve esta aba? O superusuario sempre; os outros, so depois de liberada. */
export function veAba(usuario, aba, liberadas) {
  if (!usuario) return false;
  if (!ABAS_OCULTAVEIS.some(([a]) => a === aba)) return true;
  if (usuario.is_superuser) return true;
  return Boolean(liberadas?.[aba]);
}
