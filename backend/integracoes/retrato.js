// O "retrato" de uma integracao que fica so na memoria: o funil do RD Station
// CRM, o atendimento do RD Conversas, o mes do RD Marketing e o canal do YouTube.
//
// As quatro seguem as mesmas regras, e por isso elas moram aqui uma vez so:
//   - so busca quando alguem esta olhando (a tela chama `atual()`; ninguem
//     olhando, nenhuma chamada a API);
//   - o retrato vale 5 minutos;
//   - nunca duas buscas com menos de 30 segundos entre elas, nem depois de falha;
//   - virou o mes, o retrato guardado e do mes passado e e buscado de novo;
//   - a tela nunca espera a API: `atual()` devolve na hora o que tem e, se o
//     retrato esta velho, dispara a busca por tras. Quando ela termina,
//     `publicar("canais")` faz a tela se atualizar sozinha.
//
// Nada disto vai para o banco.

import { primeiroDoMes, somarDias } from "../dominio/tempo.js";

export const VALIDADE_MINUTOS = 5;
export const PISO_SEGUNDOS = 30;

/**
 * @param {object}   p
 * @param {string}   p.nome       para o log ("rd_crm", "youtube"...)
 * @param {(env) => boolean} p.ligado  as chaves estao no .env?
 * @param {(dia: string) => Promise<object>} p.buscar  busca o retrato do mes de `dia` (AAAA-MM-DD)
 * @param {() => string} p.hoje   AAAA-MM-DD no fuso da empresa
 * @param {(erro: Error) => void} [p.falhou]  avisado a cada falha (ex.: descartar o acesso)
 */
export function criarRetrato({
  nome, env = process.env, ligado, buscar, hoje, falhou = () => {},
  publicar = () => {}, registrar = console, agora = () => Date.now(),
}) {
  let resumo = null;      // o ultimo que deu certo
  let mesDoResumo = null; // AAAA-MM-01 do mes a que o `resumo` se refere
  let buscadoEm = null;   // quando o `resumo` chegou (ms)
  let tentouEm = null;    // a ultima tentativa, certa ou errada (ms)
  let erro = null;        // a falha da ultima tentativa, se falhou
  let emAndamento = null;

  async function rodar() {
    tentouEm = agora();
    const dia = hoje();
    try {
      resumo = await buscar(dia);
      mesDoResumo = primeiroDoMes(dia);
      buscadoEm = agora();
      erro = null;
    } catch (e) {
      erro = e.message;
      falhou(e);
      registrar.error(`[${nome}] busca falhou: ${e.message}`);
    } finally {
      emAndamento = null;
    }
    publicar("canais");
  }

  function precisaBuscar() {
    if (!ligado(env) || emAndamento) return false;
    if (tentouEm !== null && agora() - tentouEm < PISO_SEGUNDOS * 1000) return false;
    if (resumo && mesDoResumo !== primeiroDoMes(hoje())) return true;
    return buscadoEm === null || agora() - buscadoEm >= VALIDADE_MINUTOS * 60_000;
  }

  return {
    /** { ligado, resumo, minutos, erro, buscando } — nunca espera a API. */
    atual() {
      if (precisaBuscar()) emAndamento = rodar();
      return {
        ligado: ligado(env),
        resumo,
        minutos: buscadoEm === null ? null : Math.floor((agora() - buscadoEm) / 60_000),
        erro,
        buscando: Boolean(emAndamento),
      };
    },
    /** Para os testes (e para quem quiser esperar a busca em andamento). */
    esperar: () => emAndamento ?? Promise.resolve(),
  };
}

// ------------------------------------------------- contas que as quatro fazem

/** Os dias de `inicio` a `fim` (AAAA-MM-DD), inclusive. */
export function diasEntre(inicio, fim) {
  const dias = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

/** Numero que a API mandou (texto, numero ou lixo) -> inteiro >= 0. */
export const contagem = (n) => Math.max(0, Math.round(Number(n) || 0));

/** Poe em cada linha a largura da barra (% do maior em `campo`), para a tela nao fazer conta. */
export function comBarra(linhas, campo = "n") {
  const maior = Math.max(1, ...linhas.map((l) => l[campo]));
  return linhas.map((l) => ({ ...l, pct: Math.round((l[campo] / maior) * 100) }));
}

/** Todas as variaveis preenchidas (sem contar espaco em branco)? */
export const temTodas = (variaveis) => (env) => variaveis.every((v) => Boolean(env[v]?.trim()));
