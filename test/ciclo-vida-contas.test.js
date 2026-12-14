import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio-web.js";
import { selarPasse,passeVale } from "../backend/dominio/contas.js";

test("09.3: suspensão revoga credenciais, devolve chamados e reativação não ressuscita acessos",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const adminId=await s.criarConta("admin-ciclo","Administracao",{superusuario:true,pessoa:"Admin ciclo"});
 const tecId=await s.criarConta("tec-ciclo","Marketing",{pessoa:"Técnico ciclo"});
 await s.criarConta("sol-ciclo","Marketing",{pessoa:"Solicitante ciclo"});
 await s.banco.inserir("core_ti_acesso",{usuario_id:tecId,setor:"infraestrutura"},{retorno:null});
 const admin=s.navegador(),tec=s.navegador(),sol=s.navegador();
 for(const [n,login] of [[admin,"admin-ciclo"],[tec,"tec-ciclo"],[sol,"sol-ciclo"]]){await n.entrar(login);await n.get("/chamados/");}
 const pessoa=await s.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[tecId]);
 const rota="/administracao/"+pessoa.id+"/acesso/";
 const conta=()=>s.banco.um("SELECT * FROM auth_user WHERE id=?",[tecId]);
 const antes=await conta();
 const passe=selarPasse({id:tecId,hashDaSenha:antes.password,versaoPasse:antes.versao_passe},s.config.segredo,Date.now());
 const ids=[];
 for(const estado of ["aberto","resolvido","fechado"]){
  const criado=await sol.post("/chamados/novo/",{tipo:"incidente",categoria:"internet",titulo:"Chamado "+estado+" ciclo",descricao:"Registro sintético de teste de desligamento."});
  assert.equal(criado.status,302);
  const id=Number(criado.local.match(/\d+/)[0]);ids.push(id);
  const acao=criado.local+"atualizar/";
  assert.equal((await tec.post(acao,{acao:"assumir"})).status,302);
  if(estado!=="aberto")assert.equal((await tec.post(acao,{acao:"status",status:"resolvido",solucao:"Solução registrada para teste de ciclo."})).status,302);
  if(estado==="fechado")assert.equal((await sol.post(acao,{acao:"confirmar"})).status,302);
 }
 assert.equal((await sol.post(rota,{acao:"bloquear"})).status,403);
 assert.equal((await admin.post(rota,{acao:"invalida"})).status,400);
 assert.equal((await admin.post(rota,{acao:"bloquear"})).status,302);
 assert.equal((await tec.get("/sessao/status/")).status,401);
 const bloqueada=await conta();assert.equal(Boolean(bloqueada.is_active),false);
 assert.equal(Number(bloqueada.versao_passe),Number(antes.versao_passe)+1);
 assert.equal(bloqueada.password,antes.password);
 assert.equal((await admin.post(rota,{acao:"bloquear"})).status,302);
 assert.equal(Number((await conta()).versao_passe),Number(bloqueada.versao_passe));
 const registros=await Promise.all(ids.map(id=>s.banco.um("SELECT status,responsavel_id,solucao FROM core_ti_chamado WHERE id=?",[id])));
 assert.equal(registros[0].status,"triagem");assert.equal(registros[0].responsavel_id,null);
 assert.equal(registros[1].status,"resolvido");assert.equal(registros[1].responsavel_id,null);assert.match(registros[1].solucao,/Solução registrada/);
 assert.equal(registros[2].status,"fechado");assert.equal(Number(registros[2].responsavel_id),tecId);
 const evento=await s.banco.um("SELECT autor_id,interno FROM core_ti_evento WHERE chamado_id=? AND mensagem LIKE ?",[ids[0],"Responsável teve%"]);
 assert.equal(Number(evento.autor_id),adminId);assert.equal(Boolean(evento.interno),true);
 assert.equal((await admin.post(rota,{acao:"liberar"})).status,302);
 const liberada=await conta();assert.equal(Boolean(liberada.is_active),true);
 assert.equal(passeVale(passe,{id:tecId,hashDaSenha:liberada.password,versaoPasse:liberada.versao_passe},s.config.segredo),false);
 assert.equal((await tec.get("/sessao/status/")).status,401);
 await tec.entrar("tec-ciclo");assert.equal((await tec.get("/sessao/status/")).status,200);
 assert.equal((await admin.post(rota,{acao:"liberar"})).status,302);
 assert.equal((await tec.get("/sessao/status/")).status,200);
});
