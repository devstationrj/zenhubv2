// Datas e horas.
//
// Regra do projeto: data (dia) e sempre texto "AAAA-MM-DD", sem fuso, e
// data-e-hora vai para o banco em UTC no formato "AAAA-MM-DD HH:MM:SS.ffffff".
// Nada de objeto Date atravessando camadas: um dia nao muda de dia porque o
// servidor esta em outro fuso.

const DIA_EM_MS = 86_400_000;

function doisDigitos(n) {
  return String(n).padStart(2, "0");
}

/** "AAAA-MM-DD" de hoje no fuso da empresa. */
export function hojeNoFuso(fuso, agora = new Date()) {
  // en-CA formata como AAAA-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
}

export function dataValida(texto) {
  if (typeof texto !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const d = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(texto);
}

function paraUtc(dia) {
  return new Date(`${dia}T00:00:00Z`);
}

/** Soma dias a um "AAAA-MM-DD". Devolve null se o resultado sair do calendario util. */
export function somarDias(dia, dias) {
  const d = new Date(paraUtc(dia).getTime() + dias * DIA_EM_MS);
  if (Number.isNaN(d.getTime())) return null;
  const ano = d.getUTCFullYear();
  if (ano < 1 || ano > 9999) return null;
  return d.toISOString().slice(0, 10);
}

/** 0 = domingo ... 6 = sabado. */
export function diaDaSemana(dia) {
  return paraUtc(dia).getUTCDay();
}

/** O domingo da semana do dia informado (a agenda comeca no domingo). */
export function inicioDaSemana(dia) {
  return somarDias(dia, -diaDaSemana(dia));
}

/** Dias de `a` ate `b` (negativo se `b` vier antes). */
export function diferencaDias(a, b) {
  return Math.round((paraUtc(b).getTime() - paraUtc(a).getTime()) / DIA_EM_MS);
}

export function primeiroDoMes(dia) {
  return `${dia.slice(0, 7)}-01`;
}

// ---------------------------------------------------------------- data e hora

function formatarMicro(micro) {
  const d = new Date(Number(micro / 1000n));
  const fracao = Number(micro % 1_000_000n);
  return (
    `${d.getUTCFullYear()}-${doisDigitos(d.getUTCMonth() + 1)}-${doisDigitos(d.getUTCDate())} ` +
    `${doisDigitos(d.getUTCHours())}:${doisDigitos(d.getUTCMinutes())}:${doisDigitos(d.getUTCSeconds())}` +
    `.${String(fracao).padStart(6, "0")}`
  );
}

/**
 * Um instante qualquer (passado ou futuro) no formato do banco. Sem estado:
 * serve para comparar e para gravar prazos, como o fim de uma sessao.
 */
export function instanteParaBanco(data) {
  return formatarMicro(BigInt(data.getTime()) * 1000n);
}

let ultimoMicro = 0n;

/**
 * O "agora" para gravar em atualizado_em: estritamente crescente dentro do processo.
 *
 * O Date do JavaScript so tem milissegundos; duas gravacoes no mesmo
 * milissegundo dariam a mesma "versao" e a trava de edicao nao perceberia a
 * segunda. Por isso os microssegundos que faltam sao um contador.
 *
 * Nao recebe data de proposito: passar uma futura empurraria todos os proximos
 * agoras para o futuro. Para um instante qualquer existe instanteParaBanco().
 */
export function agoraParaBanco() {
  let micro = BigInt(Date.now()) * 1000n;
  if (micro <= ultimoMicro) micro = ultimoMicro + 1n;
  ultimoMicro = micro;
  return formatarMicro(micro);
}

/** Le o texto do banco (UTC) como Date. Aceita tambem ISO com "T" e "Z". */
export function bancoParaDate(texto) {
  if (!texto) return null;
  const limpo = String(texto).trim().replace(" ", "T");
  const comZona = /(Z|[+-]\d{2}:?\d{2})$/.test(limpo) ? limpo : `${limpo}Z`;
  const d = new Date(comZona);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Quantos minutos se passaram desde um instante gravado no banco. */
export function minutosDesde(texto, agora = new Date()) {
  const d = bancoParaDate(texto);
  return d ? Math.floor((agora.getTime() - d.getTime()) / 60_000) : Infinity;
}

/** Instante de `minutos` atras, no formato do banco — para comparar com `atualizado_em`. */
export function corteEmMinutos(minutos, agora = new Date()) {
  return instanteParaBanco(new Date(agora.getTime() - minutos * 60_000));
}
