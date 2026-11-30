// Hash Argon2id v19 (PHC), com verificação dos formatos históricos.
import * as crypto from "node:crypto";
import { promisify } from "node:util";
const { randomBytes, scrypt, pbkdf2, timingSafeEqual } = crypto;
const scryptAsync=promisify(scrypt),pbkdf2Async=promisify(pbkdf2);
const argon2Async=typeof crypto.argon2==="function"?promisify(crypto.argon2):null;
const ARGON={memory:19456,passes:2,parallelism:1,tagLength:32};
const SCRYPT_MAX_N=131072;
export function exigirArgon2(){
  if(!argon2Async)throw new Error("Argon2id exige Node.js 24.7 ou superior. Atualize o runtime antes de iniciar.");
}
function iguais(a,b){
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length&&timingSafeEqual(x,y);
}
const b64=b=>b.toString("base64").replace(/=+$/,"");
function decodificar(v,tamanho){
  if(!/^[A-Za-z0-9+/]+$/.test(v))return null;
  const b=Buffer.from(v,"base64");
  return b.length===tamanho&&b64(b)===v?b:null;
}
// Limita operações caras simultâneas. Não permite fila ilimitada.
let emCurso=0;
const fila=[];
async function custo(fn){
  if(emCurso>=2){
    if(fila.length>=32)throw Error("Autenticação temporariamente ocupada.");
    await new Promise(resolve=>fila.push(resolve));
  }else emCurso++;
  try{return await fn();}
  finally{const proximo=fila.shift();if(proximo)proximo();else emCurso--;}
}
function lerArgon(valor){
  const m=/^\$argon2id\$v=19\$m=(\d{1,6}),t=(\d{1,2}),p=(\d{1,2})\$([A-Za-z0-9+/]{22})\$([A-Za-z0-9+/]{43})$/.exec(valor);
  if(!m)return null;
  const memory=Number(m[1]),passes=Number(m[2]),parallelism=Number(m[3]);
  if(memory<8192||memory>65536||passes<1||passes>6||parallelism<1||parallelism>4||memory%(4*parallelism)!==0)return null;
  const nonce=decodificar(m[4],16),tag=decodificar(m[5],32);
  return nonce&&tag?{memory,passes,parallelism,nonce,tag}:null;
}
function lerScrypt(partes){
  if(partes.length!==6||partes[0]!=="scrypt")return null;
  const [,n,r,p,sal,hash]=partes;
  if(!/^\d{1,6}$/.test(n)||!/^\d{1,2}$/.test(r)||!/^\d{1,2}$/.test(p)||!/^[\w-]{22}$/.test(sal)||!/^[\w-]{43}$/.test(hash))return null;
  const N=Number(n),R=Number(r),P=Number(p);
  if(N<16384||N>SCRYPT_MAX_N||(N&(N-1))!==0||R!==8||P!==1)return null;
  return {N,r:R,p:P,sal,hash};
}
function lerPbkdf2(partes){
  if(partes.length!==4||partes[0]!=="pbkdf2_sha256")return null;
  const [,i,sal,hash]=partes;
  if(!/^\d{1,7}$/.test(i)||Number(i)<1||Number(i)>3000000||!sal||sal.length>128||!/^[A-Za-z0-9+/]{43}=$/.test(hash))return null;
  return {iteracoes:Number(i),sal,hash};
}
export async function hashSenha(senha){
  exigirArgon2();
  if(typeof senha!=="string")throw new TypeError("Senha inválida.");
  const nonce=randomBytes(16);
  const tag=await custo(()=>argon2Async("argon2id",{...ARGON,message:senha,nonce}));
  return "$argon2id$v=19$m="+ARGON.memory+",t="+ARGON.passes+",p="+ARGON.parallelism+"$"+b64(nonce)+"$"+b64(tag);
}
export async function conferirSenha(senha,guardado){
  if(typeof senha!=="string"||typeof guardado!=="string"||guardado.length>256)return false;
  const a=lerArgon(guardado);
  if(a){
    exigirArgon2();
    const {nonce,tag,memory,passes,parallelism}=a;
    const derivada=await custo(()=>argon2Async("argon2id",{nonce,message:senha,memory,passes,parallelism,tagLength:32}));
    return iguais(derivada,tag);
  }
  const partes=guardado.split("$"),s=lerScrypt(partes);
  if(s){
    const {N,r,p,sal,hash}=s;
    const derivada=await custo(()=>scryptAsync(senha,sal,32,{N,r,p,maxmem:128*N*r*2}));
    return iguais(derivada.toString("base64url"),hash);
  }
  const k=lerPbkdf2(partes);
  if(k){
    const derivada=await custo(()=>pbkdf2Async(senha,k.sal,k.iteracoes,32,"sha256"));
    return iguais(derivada.toString("base64"),k.hash);
  }
  return false; // nunca aceita texto puro, sem senha ou formato desconhecido.
}
export function precisaRehash(guardado){
  if(typeof guardado!=="string")return false;
  const a=lerArgon(guardado);
  if(a)return a.memory<ARGON.memory||a.passes<ARGON.passes;
  const p=guardado.split("$");
  return Boolean(lerScrypt(p)||lerPbkdf2(p));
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
