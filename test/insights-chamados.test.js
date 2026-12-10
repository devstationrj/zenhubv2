import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio-web.js";

test("Insights agrega chamados sem duplicar problemas e respeita o escopo de leitura",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const ids={},b={};
 for(const [login,setor,papel] of [["fin","financeiro","colaborador"],["cad","cadastro","colaborador"],["gestor","financeiro","gestor"],["diretor",null,"diretoria"],["prestador","ti","colaborador"],["dev","ti","desenvolvimento"]]){
  const nome="insights-ti-"+login;
  ids[login]=await s.criarConta(nome,"Marketing",{pessoa:nome});
  await s.banco.inserir("core_corp_perfil",{usuario_id:ids[login],setor,papel},{retorno:null});
  b[login]=s.navegador();await b[login].entrar(nome);
 }
 await s.banco.inserir("core_ti_acesso",{usuario_id:ids.prestador,setor:"infraestrutura"},{retorno:null});
 const registros=[["fin","incidente","infraestrutura","triagem","2026-12-01"],["fin","solicitacao","suporte","resolvido","2026-12-02"],["cad","incidente","infraestrutura","fechado","2026-12-03"],["cad","solicitacao","suporte","cancelado","2026-12-04"],["cad","problema","infraestrutura","triagem","2026-12-04"],["cad","incidente","infraestrutura","triagem","2026-11-30"]];
 for(const [i,[quem,tipo,setor,status,dia]] of registros.entries()){
  const stamp=dia+"T12:00:00.000Z";
  await s.banco.inserir("core_ti_chamado",{solicitante_id:ids[quem],tipo,setor,status,titulo:"Título privado da fixture "+i,descricao:"Descrição privada da fixture "+i,categoria:"internet",prioridade:"P2",criado_em:stamp,atualizado_em:stamp,prazo_resposta:stamp});
 }
 const periodo="/insights/?inicio=2026-12-01&fim=2026-12-31";
 const conferir=async(quem,esperado,path=periodo)=>{
  const r=await b[quem].get(path);assert.equal(r.status,200);
  assert.match(r.texto,/data-insights-chamados/);
  for(const [k,n] of Object.entries(esperado))assert.ok(r.texto.includes('data-ti-kpi="'+k+'">'+n+'</strong>'),quem+" "+k+" deveria ser "+n);
  assert.doesNotMatch(r.texto,/Título privado da fixture|Descrição privada da fixture/);
 };
 await conferir("fin",{total:2,ativos:1,resolvidos:1,fechados:0,cancelados:0});
 await conferir("gestor",{total:2,ativos:1,resolvidos:1});
 await conferir("cad",{total:2,fechados:1,cancelados:1});
 await conferir("diretor",{total:4,ativos:1,resolvidos:1,fechados:1,cancelados:1});
 await conferir("diretor",{total:2},periodo+"&setor=cadastro");
 await conferir("prestador",{total:2,ativos:1,fechados:1,cancelados:0});
 await conferir("dev",{total:0});
 assert.equal((await b.gestor.get(periodo+"&setor=cadastro")).status,404);
 assert.equal((await b.diretor.get("/chamados/?aba=pendentes")).status,403);
 assert.equal((await b.prestador.get("/chamados/?aba=pendentes")).status,200);
 await s.banco.executar("DELETE FROM core_ti_acesso WHERE usuario_id=?",[ids.prestador]);
 await conferir("prestador",{total:0});
});
