import test from "node:test";
import assert from "node:assert/strict";
import { extrairReferencias, compromissoDeOrigem, rascunhoDeOrigem, chamadoOrigem } from "../backend/dominio/integracoes-ux.js";
test("referências aceitam somente destinos internos específicos",()=>{
  const texto=["Referência Central Zen: /trabalho/42/","Referência Central Zen: /trabalho/42/","Referência Central Zen: //evil.example/","Referência Central Zen: javascript:alert(1)","Referência Central Zen: /administracao/","Referência Central Zen: /chat/4/"].join("\n");
  assert.deepEqual(extrairReferencias(texto),["/trabalho/42/","/chat/4/"]);
});
test("compromisso exige acesso ao setor da demanda",async()=>{
  const req={query:{origem:"demanda",registro:"7"},corp:{setor:"financeiro",papel:"colaborador"},veAba:()=>true};
  const banco={um:async()=>({id:7,prazo:"2026-12-04",origem:"marketing",destino:"ti"})};
  assert.equal(await compromissoDeOrigem(banco,req),null);
  banco.um=async()=>({id:7,prazo:"2026-12-04",origem:"financeiro",destino:"ti",descricao:"Sigilo"});
  const r=await compromissoDeOrigem(banco,req);
  assert.equal(r.data,"2026-12-04");
  assert.equal(r.observacoes,"Referência Central Zen: /trabalho/7/");
  assert.equal(JSON.stringify(r).includes("Sigilo"),false);
});
test("sem acesso ao chat ou chamado não consulta origem",async()=>{
  const req={query:{origem:"chat",conversa:"7",mensagem:"8"},usuario:{id:1},veAba:()=>false};
  const banco={um:async()=>{throw Error("Consulta não autorizada");}};
  assert.equal(await rascunhoDeOrigem(banco,req),null);
  assert.equal(await chamadoOrigem(banco,req,"7"),null);
});
test("rascunho de reunião exige convite e não copia conteúdo",async()=>{
  const sala="12345678-1234-1234-1234-123456789abc";
  const req={query:{origem:"reuniao",sala},usuario:{id:3},veAba:()=>true};
  const banco={um:async(sql,args)=>{assert.match(sql,/c.usuario_id=\?/);assert.deepEqual(args,[sala,3]);return {id:sala,titulo:"Confidencial"};}};
  const r=await rascunhoDeOrigem(banco,req);
  assert.ok(r.texto.includes(sala));
  assert.equal(r.texto.includes("Confidencial"),false);
  banco.um=async()=>null;
  assert.equal(await rascunhoDeOrigem(banco,req),null);
});
