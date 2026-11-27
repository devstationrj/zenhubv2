import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio-web.js";
import { HIERARQUIA_DEMO, organizarDemo } from "../backend/banco/hierarquia-demo.js";
import { arvoreDeEquipes, listarEquipes, niveisDaArvore } from "../backend/dominio/equipes.js";

test("hierarquia fictícia é idempotente, tem líderes e não altera contas nem equipes externas",async t=>{
  const s=await subir({equipeAutomatica:false});t.after(()=>s.encerrar());
  const marca="Equipe fictícia criada pelo comando usuarios-demo.";
  const stamp="2026-11-27 12:00:00.000000";
  const id=await s.criarConta("demo.admin","Administracao",{superusuario:true,pessoa:"Admin de teste",email:"demo.admin@example.invalid"});
  for(const [nome] of HIERARQUIA_DEMO.filter(x=>x[0]!=="Fundadores")){
    await s.banco.inserir("core_equipe",{nome:"Demo — "+nome,cor:"cinza",descricao:marca,sem_lider:1,pai_id:null,posicao:0,lider_id:null,atualizado_em:stamp});
  }
  const externa=await s.banco.inserir("core_equipe",{nome:"Externa",cor:"rosa",descricao:"Não pertence à demo",sem_lider:1,pai_id:null,posicao:55,lider_id:null,atualizado_em:stamp});
  const adminAntes=await s.banco.um("SELECT password,is_superuser FROM auth_user WHERE id=?",[id]);
  await s.banco.transacao(organizarDemo);
  const primeira=await listarEquipes(s.banco);
  await s.banco.transacao(organizarDemo);
  const segunda=await listarEquipes(s.banco);
  const resumo=lista=>lista.map(e=>[e.nome,e.pai_id,e.lider_id,e.total,e.cor,e.posicao]);
  assert.deepEqual(resumo(primeira),resumo(segunda));
  assert.equal(segunda.length,14);
  const mapa=new Map(segunda.map(e=>[e.nome,e]));
  for(const [nome,pai] of HIERARQUIA_DEMO){
    const equipe=mapa.get("Demo — "+nome);
    assert.equal(equipe.pai_id,pai?mapa.get("Demo — "+pai).id:null);
    if(nome==="Fundadores"){assert.equal(equipe.sem_lider,true);assert.equal(equipe.total,2);}
    else{assert.ok(equipe.lider);assert.equal(equipe.sem_lider,false);}
  }
  assert.equal(mapa.get("Externa").id,externa);assert.equal(mapa.get("Externa").posicao,55);
  assert.deepEqual(await s.banco.um("SELECT password,is_superuser FROM auth_user WHERE id=?",[id]),adminAntes);
  const niveis=niveisDaArvore(arvoreDeEquipes(segunda));
  assert.equal(niveis.length,4);
  const admin=s.navegador();await admin.entrar("demo.admin");
  const tela=await admin.get("/equipe/?ver=empresa");
  assert.equal(tela.status,200);
  assert.equal((tela.texto.match(/class="org-no org-admin org-empresa"/g)||[]).length,1);
  assert.match(tela.texto,/Corporativo \/ Diretoria/);
  assert.match(tela.texto,/data-org-fios/);
});
