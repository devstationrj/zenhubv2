import test from "node:test";
import assert from "node:assert/strict";
import { scryptSync,pbkdf2Sync } from "node:crypto";
import { hashSenha,conferirSenha,precisaRehash,SEM_SENHA,exigirArgon2 } from "../backend/dominio/senhas.js";
test("Argon2id: referência independente PHC, salt aleatório e senha incorreta",async()=>{
  exigirArgon2();
  // Vetor sintético gerado por implementação independente libargon2.
  const vetor="$argon2id$v=19$m=19456,t=2,p=1$MDEyMzQ1Njc4OWFiY2RlZg$T38Y00REBgLYmCQmgVWSmuG4I8OPEF92QUHNVBT/URQ";
  assert.equal(await conferirSenha("Zen!Teste-2026",vetor),true);
  assert.equal(await conferirSenha("errada",vetor),false);
  const a=await hashSenha("Zen!Teste-2026"),b=await hashSenha("Zen!Teste-2026");
  assert.match(a,/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  assert.notEqual(a,b);assert.ok(a.length<=128);
  assert.equal(await conferirSenha("Zen!Teste-2026",a),true);
  assert.equal(precisaRehash(a),false);
});
test("scrypt e PBKDF2 antigos continuam aceitos e exigem rehash",async()=>{
  const senha="Zen!Teste-2026",sal=Buffer.from("0123456789abcdef").toString("base64url");
  const sc="scrypt$16384$8$1$"+sal+"$"+scryptSync(senha,sal,32,{N:16384,r:8,p:1,maxmem:33554432}).toString("base64url");
  const pb="pbkdf2_sha256$390000$sal-teste$"+pbkdf2Sync(senha,"sal-teste",390000,32,"sha256").toString("base64");
  for(const h of [sc,pb]){
    assert.equal(await conferirSenha(senha,h),true);
    assert.equal(await conferirSenha("errada",h),false);
    assert.equal(precisaRehash(h),true);
  }
});
test("rejeita texto puro, senha desativada, parâmetros abusivos e hashes inválidos",async()=>{
  for(const h of ["Zen!Teste-2026",SEM_SENHA,"scrypt$999999$8$1$sal$abc","pbkdf2_sha256$9999999$sal$abc","$argon2id$v=19$m=999999,t=99,p=99$MDEyMzQ1Njc4OWFiY2RlZg$T38Y00REBgLYmCQmgVWSmuG4I8OPEF92QUHNVBT/URQ"]){
    assert.equal(await conferirSenha("Zen!Teste-2026",h),false);
    assert.equal(precisaRehash(h),false);
  }
});
