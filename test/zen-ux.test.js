import test from "node:test";
import assert from "node:assert/strict";
import { corresponde, registrarZenUx } from "../backend/web/visoes/zen-ux.js";
import { ROTAS } from "../backend/web/rotas.js";

test("busca normaliza acentos, combina palavras e recusa termo vazio",()=>{
  assert.equal(corresponde("reuniao financeiro","Reunião","Financeiro"),true);
  assert.equal(corresponde("TI-00042","TI-00042","Em triagem"),true);
  assert.equal(corresponde("reuniao comercial","Reunião","Financeiro"),false);
  assert.equal(corresponde("   ","Reunião"),false);
});

function preparar(banco){
  const rotas=new Map();
  registrarZenUx({get:(rota,_auth,handler)=>rotas.set(rota,handler),post:()=>{}},{banco,config:{fuso:"America/Sao_Paulo"}});
  return rotas;
}
async function buscar(rotas,req){
  let dados;
  await rotas.get(ROTAS.zen_busca)(req,{set:()=>{},renderizar:(_pagina,d)=>{dados=d;}});
  return dados;
}
test("busca sem permissões não consulta banco de outros módulos",async()=>{
  const banco={consultar:()=>{throw Error("consulta indevida");}};
  const dados=await buscar(preparar(banco),{query:{q:"sigilo"},usuario:{id:1},veAba:()=>false,corp:null});
  assert.deepEqual(dados.grupos,[]);
});
test("busca corporativa filtra setor mesmo se o repositório retornar registros indevidos",async()=>{
  const banco={consultar:async(sql,args)=>{
    assert.match(sql,/WHERE origem=\? OR destino=\?/);
    assert.deepEqual(args,["financeiro","financeiro"]);
    return [
      {id:1,titulo:"Conferência fiscal",origem:"financeiro",destino:"ti",estado:"recebida"},
      {id:2,titulo:"Conferência sigilosa",origem:"marketing",destino:"ti",estado:"recebida"}
    ];
  }};
  const dados=await buscar(preparar(banco),{query:{q:"conferencia"},usuario:{id:1,is_superuser:true},veAba:()=>false,corp:{setor:"financeiro",papel:"colaborador"}});
  assert.equal(dados.grupos.length,1);
  assert.deepEqual(dados.grupos[0].itens.map(i=>i.titulo),["Conferência fiscal"]);
});

test("filtro de módulo não consulta outros módulos e wiki aplica isolamento mesmo com resposta indevida",async()=>{
 const banco={consultar:async(sql,args)=>{
   assert.match(sql,/core_zen_conhecimento/);assert.deepEqual(args,["financeiro"]);
   return [{id:1,titulo:"Manual fiscal",setor:"financeiro",categoria:"procedimento",conteudo:"Conferência mensal",versao:1},{id:2,titulo:"Manual sigiloso",setor:"marketing",categoria:"procedimento",conteudo:"Conferência mensal",versao:1}];
 }};
 const dados=await buscar(preparar(banco),{query:{q:"conferencia",modulo:"wiki"},usuario:{id:1},veAba:()=>true,corp:{setor:"financeiro",papel:"colaborador"}});
 assert.equal(dados.grupos.length,1);assert.equal(dados.grupos[0].id,"wiki");assert.deepEqual(dados.grupos[0].itens.map(x=>x.titulo),["Manual fiscal"]);
 assert.equal(Object.hasOwn(dados.grupos[0].itens[0],"conteudo"),false);
});
test("filtro oculto não consulta banco, mesmo com formato JSON",async()=>{
 const banco={consultar:()=>{throw Error("consulta indevida");}};
 const req={query:{q:"sigilo",modulo:"wiki",formato:"json"},usuario:{id:1},veAba:()=>false,corp:null};
 let dados;await preparar(banco).get(ROTAS.zen_busca)(req,{set:(k,v)=>assert.equal(v,"private, no-store"),json:d=>{dados=d;}});
 assert.deepEqual(dados.grupos,[]);
});
