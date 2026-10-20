// Senhas: como guardar, como conferir e o que recusar.
//
// Guardar: scrypt (vem no Node, sem dependencia), com sal proprio por senha.
// Conferir: alem do formato novo, entende o hash PBKDF2 que o Django gravava —
// e por isso as contas que ja existem continuam entrando, sem ninguem precisar
// trocar a senha.

import { randomBytes, scrypt, pbkdf2, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);
const pbkdf2Async = promisify(pbkdf2);

// N = 2^16: cerca de 100 ms por senha num servidor comum. O hash guarda os
// parametros, entao os antigos (N = 2^14) continuam conferindo e sao refeitos
// quando a pessoa troca a senha.
const SCRYPT = { N: 65536, r: 8, p: 1, tamanho: 32 };
// O scrypt pede 128 * N * r bytes; o Node recusa acima de `maxmem` (32 MB por padrao).
const memoriaPara = (N, r) => 128 * N * r * 2;

function iguais(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Devolve "scrypt$N$r$p$sal$hash". */
export async function hashSenha(senha) {
  const sal = randomBytes(16).toString("base64url");
  const derivada = await scryptAsync(senha, sal, SCRYPT.tamanho, {
    N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: memoriaPara(SCRYPT.N, SCRYPT.r),
  });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${sal}$${derivada.toString("base64url")}`;
}

/** A senha confere com o hash guardado? Formatos: scrypt (novo) e pbkdf2_sha256 (Django). */
export async function conferirSenha(senha, guardado) {
  if (typeof senha !== "string" || typeof guardado !== "string" || !guardado) return false;
  const partes = guardado.split("$");

  if (partes[0] === "scrypt" && partes.length === 6) {
    const [, N, r, p, sal, hash] = partes;
    const derivada = await scryptAsync(senha, sal, Buffer.from(hash, "base64url").length, {
      N: Number(N), r: Number(r), p: Number(p), maxmem: memoriaPara(Number(N), Number(r)),
    });
    return iguais(derivada.toString("base64url"), hash);
  }

  if (partes[0] === "pbkdf2_sha256" && partes.length === 4) {
    const [, iteracoes, sal, hash] = partes;
    const derivada = await pbkdf2Async(senha, sal, Number(iteracoes), 32, "sha256");
    return iguais(derivada.toString("base64"), hash);
  }

  return false; // "!..." (sem senha) ou formato desconhecido: nunca confere
}

/** Um hash que nao confere com nada — para quem ainda nao tem senha definida. */
export const SEM_SENHA = "!sem-senha";

// ------------------------------------------------------------------ o que recusar

const COMUNS = new Set(
  `123456 1234567 12345678 123456789 1234567890 12345 111111 000000 654321 123123 121212 112233
   password password1 password123 senha senha123 senha1234 senha12345 mudar123 trocar123 abc123
   abcd1234 qwerty qwerty123 qwertyuiop asdfgh asdfghjkl zxcvbnm 1q2w3e4r 1q2w3e 1qaz2wsx admin
   admin123 administrador root user welcome letmein iloveyou monkey dragon master sunshine princess
   football soccer futebol brasil brasil123 corinthians flamengo palmeiras saopaulo santos gremio
   cruzeiro vasco botafogo internacional atletico amor amor123 eu te amo te amo123 meuamor
   mudar mudarsenha minhasenha minhasenha123 zenseguros zen123 zen2024 zen2025 zen2026 seguros
   seguros123 marketing marketing123 empresa empresa123 corretora teste teste123 testando
   guilherme thais erick matheus matsui bemvindo bemvindo123 bemvindo1 mudar1234 padrao padrao123
   senhapadrao 1234abcd abc12345 a1b2c3d4 q1w2e3r4 qazwsxedc 0987654321 1111111111 2222222222
   123321 1234321 987654321 147258369 741852963 159753 963852741 10203040 12341234 11111111
   00000000 88888888 99999999 12121212 55555555 1qazxsw2 zaq12wsx senha@123 senha#123 pass1234`
    .split(/\s+/)
    .filter(Boolean),
);

function pedacos(valor) {
  return String(valor ?? "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((p) => p.length >= 3);
}

/**
 * Regras de senha do painel. Devolve a lista de motivos (vazia = pode usar).
 * `pessoa` = { usuario, email, nome } para recusar senha que repete o proprio login.
 */
export function validarSenha(senha, pessoa = {}) {
  const motivos = [];
  const texto = String(senha ?? "");

  if (texto.length < 8) {
    motivos.push("Esta senha é muito curta. Ela precisa conter pelo menos 8 caracteres.");
  }
  if (COMUNS.has(texto.toLowerCase())) {
    motivos.push("Esta senha é muito comum.");
  }
  if (texto.length > 0 && /^\d+$/.test(texto)) {
    motivos.push("Esta senha é inteiramente numérica.");
  }

  const minuscula = texto.toLowerCase();
  const parecidos = [
    ...pedacos(pessoa.usuario),
    ...pedacos(String(pessoa.email ?? "").split("@")[0]),
    ...pedacos(pessoa.nome),
  ];
  if (texto && parecidos.some((p) => minuscula.includes(p) || p.includes(minuscula))) {
    motivos.push("A senha é muito parecida com o seu usuário, e-mail ou nome.");
  }

  return motivos;
}
