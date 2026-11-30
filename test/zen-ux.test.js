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
  registrarZenUx({get:(rota,_auth,handler)=>rotas.set(rota,handler)},{banco,config:{fuso:"America/Sao_Paulo"}});
  return rotas;
}
async function buscar(rotas,req){
  let dados;
  await rotas.get(ROTAS.zen_busca)(req,{renderizar:(_pagina,d)=>{dados=d;}});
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
