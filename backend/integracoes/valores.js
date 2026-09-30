// As APIs devolvem numero ora como texto ("1234"), ora como numero. Aqui
// vira numero de verdade — e, se vier lixo, falha em vez de gravar zero:
// um zero silencioso num painel de metrica parece um dia ruim de campanha.

export function numero(valor, onde) {
  const n = Number(valor ?? 0);
  if (!Number.isFinite(n)) {
    throw new Error(`valor inesperado da API em "${onde}"`);
  }
  return n;
}

export function inteiro(valor, onde) {
  return Math.trunc(numero(valor, onde));
}
