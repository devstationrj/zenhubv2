import test from "node:test";
import assert from "node:assert/strict";
import { listarSessoes,revogarSessoes,revogarTodosAcessos } from "../backend/dominio/gestao-sessoes.js";
import { selarPasse,passeVale } from "../backend/dominio/contas.js";
import { descreverDispositivo } from "../backend/web/seguranca.js";
const config={segredo:"segredo-sintetico-exclusivo-do-teste"};
test("lista sessões próprias sem expor hashes internos",async()=>{
  const banco={consultar:async(sql,args)=>{assert.match(sql,/usuario_id = \?/);assert.equal(args[0],9);return [{id_hash:"hash-atual",dispositivo:"Chrome · Windows"},{id_hash:"hash-outro",dispositivo:""}];}};
  const rows=await listarSessoes(banco,config,9,"hash-atual");
  assert.equal(rows[0].atual,true);
  assert.equal(rows[1].dispositivo,"Dispositivo não identificado");
  assert.equal(JSON.stringify(rows).includes("hash-atual"),false);
  assert.equal(rows[1].ref.length,43);
});
test("revogação individual restringe usuário e preserva sessão atual",async()=>{
  const rows=await listarSessoes({consultar:async()=>[{id_hash:"atual"},{id_hash:"outro"}]},config,9,"atual");
  const comandos=[];
  const tx={consultar:async(sql,args)=>{assert.match(sql,/usuario_id = \? AND id_hash <> \?/);assert.deepEqual(args.slice(0,2),[9,"atual"]);return [{id_hash:"outro"}];},executar:async(sql,args)=>{comandos.push([sql,args]);return {alterados:1};}};
  const banco={transacao:fn=>fn(tx)};
  assert.equal(await revogarSessoes(banco,config,9,"atual",rows[0].ref),null);
  assert.deepEqual(await revogarSessoes(banco,config,9,"atual",rows[1].ref),["outro"]);
  assert.deepEqual(comandos[2][1],[9,"outro","atual"]);
  assert.match(comandos[3][0],/versao_passe = versao_passe \+ 1/);
  assert.deepEqual(comandos[3][1],[9]);
  assert.match(comandos[4][0],/DELETE FROM core_mfa_pending/);
  assert.match(comandos[5][0],/DELETE FROM core_dispositivo_confiavel/);
  assert.equal(await revogarSessoes(banco,config,9,"atual","<invalido>"),null);
  comandos.length=0;
  assert.deepEqual(await revogarSessoes(banco,config,9,"atual","outras"),["outro"]);
  assert.deepEqual(comandos[1][1],[9,"atual"]);
});
test("revogação invalida passe de entrada rápida, sem trocar senha",()=>{
  const conta={id:9,hashDaSenha:"hash-sintetico",versaoPasse:0};
  const passe=selarPasse(conta,config.segredo,1000);
  assert.equal(passeVale(passe,conta,config.segredo,2000),true);
  assert.equal(passeVale(passe,{...conta,versaoPasse:1},config.segredo,2000),false);
});
test("identificação de dispositivo é aproximada e não retorna o agente bruto",()=>{
  assert.equal(descreverDispositivo("Mozilla/5.0 (Windows NT 10.0) Chrome/123.0 Edg/123.0"),"Edge · Windows");
  assert.equal(descreverDispositivo(""),"Dispositivo não identificado");
});

test("revogação emergencial serializa a conta e não redefine senha ou 2FA",async()=>{
  const comandos=[];
  const banco={transacao:fn=>fn({executar:async(sql,args)=>{comandos.push([sql,args]);return {alterados:1};}})};
  assert.equal(await revogarTodosAcessos(banco,9),true);
  assert.match(comandos[0][0],/UPDATE auth_user SET versao_passe = versao_passe WHERE/);
  assert.match(comandos[1][0],/versao_passe = versao_passe \+ 1/);
  assert.match(comandos[2][0],/DELETE FROM core_mfa_pending/);
  assert.match(comandos[3][0],/DELETE FROM core_dispositivo_confiavel/);
  assert.deepEqual(comandos[4][1],[9,""]);
  assert.ok(comandos.every(([sql])=>!/(password|mfa_secret|core_mfa_recovery)/.test(sql)));
  assert.equal(await revogarTodosAcessos({transacao:fn=>fn({executar:async()=>({alterados:0})})},99),false);
});
