import test from "node:test";
import assert from "node:assert/strict";
import { abrirContatoSetorial,fixadosSetoriais } from "../backend/dominio/chat-setores.js";

test("dez setores fixos, conversa permanente e membros separados por solicitante",async()=>{
  const vinculos=[],membros=[],conversas=[];
  const pessoas=[{id:11,usuario_id:1,nome:"Solicitante A"},{id:12,usuario_id:2,nome:"Financeiro A"},{id:13,usuario_id:3,nome:"Financeiro B"},{id:14,usuario_id:4,nome:"Solicitante B"}];
  const banco={
    async consultar(sql,p){
      if(sql.includes("FROM core_chat_setor"))return vinculos.filter(v=>v.usuario_id===p[0]);
      if(sql.includes("SELECT p.setor"))return [{setor:"financeiro",id:2},{setor:"financeiro",id:3}].filter(x=>x.id!==p[0]);
      if(sql.includes("SELECT r.id,r.usuario_id"))return p[0]==="financeiro"?pessoas.filter(x=>[2,3].includes(x.usuario_id)&&x.usuario_id!==p[1]):[];
      throw Error(sql);
    },
    async um(sql,p){if(sql.includes("core_chat_setor"))return vinculos.find(v=>v.usuario_id===p[0]&&v.setor===p[1]);if(sql.includes("core_responsavel"))return pessoas.find(x=>x.usuario_id===p[0]);throw Error(sql);},
    async inserir(t,d){if(t==="core_conversa"){conversas.push(d);return conversas.length+100;}if(t==="core_conversapessoa"){membros.push(d);return;}throw Error(t);},
    async executar(sql,p){if(!sql.includes("INSERT INTO core_chat_setor"))throw Error(sql);vinculos.push({usuario_id:p[0],setor:p[1],conversa_id:p[2]});},
    async transacao(f){return f(this);}
  };
  const a={id:1},b={id:4};
  const antes=await fixadosSetoriais(banco,a,[]);
  assert.equal(antes.length,10);assert.equal(antes.find(s=>s.id==="financeiro").disponivel,true);
  assert.equal(antes.find(s=>s.id==="marketing").disponivel,false);
  assert.equal((await abrirContatoSetorial(banco,a,"inexistente")).status,404);
  assert.equal((await abrirContatoSetorial(banco,a,"marketing")).status,409);
  const r=await abrirContatoSetorial(banco,a,"financeiro");
  assert.ok(r.id);assert.equal((await abrirContatoSetorial(banco,a,"financeiro")).id,r.id);assert.equal(conversas.length,1);
  assert.deepEqual(membros.filter(m=>m.conversa_id===r.id).map(m=>m.usuario_id),[1,2,3]);
  const r2=await abrirContatoSetorial(banco,b,"financeiro");assert.notEqual(r2.id,r.id);
  assert.deepEqual(membros.filter(m=>m.conversa_id===r2.id).map(m=>m.usuario_id),[4,2,3]);
  assert.ok(conversas.every(c=>c.tipo==="grupo"&&c.equipe_id===null));
  const lista=await fixadosSetoriais(banco,a,[{id:r.id,nao_lidas:2,ultima:{texto:"Resposta"}}]);
  assert.equal(lista.length,10);assert.equal(lista.find(s=>s.id==="financeiro").conversa_id,r.id);assert.equal(lista.find(s=>s.id==="financeiro").nao_lidas,2);
});
