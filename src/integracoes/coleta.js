// Roda as integracoes e diz o que aconteceu com cada uma.
//
// Cada resultado e { chave, situacao, ... } com uma destas situacoes:
//
//   ok         a API respondeu; os numeros vao em `dados`
//   sem_chave  falta credencial no .env — nao e erro, e so nao configurada
//   vazia      a API respondeu, mas nao havia dado no periodo
//   falhou     a API deu erro; o motivo vai em `erro`, sem segredo
//
// Uma integracao que falha nunca derruba as outras: cada uma e tentada por
// conta propria. Sem isso, o Google fora do ar deixaria o Meta sem coletar.
// Elas rodam ao mesmo tempo — quem espera a resposta e uma pessoa olhando a
// tela de Canais.

import { FONTES } from "./fontes/index.js";

// Variaveis com esses nomes sao segredo e nao podem aparecer em mensagem.
const NOME_DE_SEGREDO = /TOKEN|SECRET|KEY/;
// Segredo de verdade tem dezenas de caracteres. Um valor curto ("x", "teste"
// esquecido no .env) trocaria toda letra parecida por *** e deixaria a
// mensagem de erro ilegivel, sem proteger nada.
const TAMANHO_MINIMO_DO_SEGREDO = 8;

/** Todas as variaveis obrigatorias estao preenchidas? */
export function configurada(fonte, env) {
  return fonte.variaveis.every((nome) => Boolean(env[nome]));
}

/** Tira do texto qualquer valor de segredo da integracao. */
export function redigir(texto, fonte, env) {
  let saida = String(texto);
  for (const nome of fonte.variaveis) {
    const valor = env[nome];
    if (valor && valor.length >= TAMANHO_MINIMO_DO_SEGREDO && NOME_DE_SEGREDO.test(nome)) {
      saida = saida.split(valor).join("***");
    }
  }
  return saida;
}

/** Metrica e mensal: do dia 1 ate hoje. `hoje` e AAAA-MM-DD. */
export function periodoDe(hoje) {
  return { inicio: `${hoje.slice(0, 7)}-01`, fim: hoje };
}

async function rodar(fonte, periodo, env) {
  const { chave } = fonte;
  if (!configurada(fonte, env)) return { chave, situacao: "sem_chave" };

  try {
    const dados = await fonte.buscar(periodo, env);
    return dados ? { chave, situacao: "ok", dados } : { chave, situacao: "vazia" };
  } catch (erro) {
    return { chave, situacao: "falhou", erro: redigir(erro.message, fonte, env) };
  }
}

/**
 * @param {object}   opcoes
 * @param {string}   opcoes.hoje      AAAA-MM-DD, no fuso da empresa
 * @param {string[]} [opcoes.chaves]  so estas integracoes; sem isso, todas
 * @param {object}   [opcoes.fontes]  para teste
 * @param {object}   [opcoes.env]     para teste
 */
export async function coletar({ hoje, chaves, fontes = FONTES, env = process.env }) {
  const escolhidas = chaves ? fontes.filter((f) => chaves.includes(f.chave)) : fontes;
  const periodo = periodoDe(hoje);
  return Promise.all(escolhidas.map((fonte) => rodar(fonte, periodo, env)));
}
