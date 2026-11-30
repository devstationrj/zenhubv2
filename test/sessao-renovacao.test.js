import test from "node:test";
import assert from "node:assert/strict";
import { renovarSessao } from "../backend/dominio/contas.js";
import { instanteParaBanco } from "../backend/dominio/tempo.js";

test("sessão recente não gera gravação nem renovação de cookie",async()=>{
  const banco={executar:async()=>{throw new Error("Gravação desnecessária");}};
  assert.equal(await renovarSessao(banco,{diasDeSessao:14},{idHash:"hash-teste",expiraEm:instanteParaBanco(new Date(Date.now()+14*86400000))}),false);
});
test("sessão ativa antiga renova prazo e informa que o cookie deve ser renovado",async()=>{
  let novaData;
  const banco={executar:async(sql,args)=>{
    assert.match(sql,/UPDATE sessoes SET expira_em/);
    assert.equal(args[1],"hash-teste");
    novaData=args[0];
    return {alterados:1};
  }};
  assert.equal(await renovarSessao(banco,{diasDeSessao:14},{idHash:"hash-teste",expiraEm:instanteParaBanco(new Date(Date.now()+13*86400000))}),true);
  assert.ok(novaData>instanteParaBanco(new Date(Date.now()+13*86400000)));
});
test("sessão revogada não é ressuscitada pela renovação",async()=>{
  const banco={executar:async()=>({alterados:0})};
  assert.equal(await renovarSessao(banco,{diasDeSessao:14},{idHash:"removida",expiraEm:instanteParaBanco(new Date(Date.now()+13*86400000))}),false);
});
