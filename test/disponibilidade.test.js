import test from "node:test";
import assert from "node:assert/strict";
import { intervaloAgendado,sobrepoe,resumirDisponibilidade,disponibilidadeReunioes } from "../backend/dominio/disponibilidade.js";
test("intervalo de reunião valida data, duração, futuro e horário de Brasília",()=>{
  const now=Date.parse("2026-12-01T00:00:00Z");
  const ok=intervaloAgendado("2026-12-01T09:00",60,7200000,now);
  assert.deepEqual(ok,{inicio:Date.parse("2026-12-01T12:00:00Z"),fim:Date.parse("2026-12-01T13:00:00Z")});
  assert.equal(intervaloAgendado("2026-12-01T09:00",240,7200000,now),null);
  assert.equal(intervaloAgendado("2026-02-30T09:00",60,7200000,now),null);
  assert.equal(intervaloAgendado("2026-11-30T09:00",60,7200000,now),null);
});
test("horários adjacentes não são conflitos, intervalos sobrepostos são",()=>{
  assert.equal(sobrepoe(10,20,20,30),false);
  assert.equal(sobrepoe(10,20,19,30),true);
  assert.deepEqual(resumirDisponibilidade([1,2],[{usuario_id:1,inicio:11,fim:15,titulo:"Privado"}],10,20),[{id:1,ocupado:true},{id:2,ocupado:false}]);
});
test("consulta limita os dados retornados e oferece alternativas",async()=>{
  const inicio=Date.parse("2026-12-01T12:00:00Z"),fim=inicio+3600000;
  const banco={consultar:async(sql,args)=>{
    assert.match(sql,/a.encerrada=0/);
    assert.match(sql,/c.usuario_id IN \(\?,\?\)/);
    assert.deepEqual(args.slice(2),[1,2]);
    return [{usuario_id:1,inicio,fim,titulo:"Não deve vazar"}];
  }};
  const r=await disponibilidadeReunioes(banco,[1,2],inicio,fim);
  assert.deepEqual(r.pessoas,[{id:1,ocupado:true},{id:2,ocupado:false}]);
  assert.equal(r.alternativas[0],"2026-12-01T10:00");
  assert.equal(JSON.stringify(r).includes("Não deve vazar"),false);
});
