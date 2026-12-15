import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {salvarEquipe} from "../backend/dominio/equipes.js";
import {vincularSetorOficial} from "../backend/dominio/governanca.js";
import {listar as listarAvisos} from "../backend/dominio/notificacoes.js";
import {criarAvisosWiki} from "../backend/dominio/wiki-avisos.js";

test("11.04: snapshot editorial, devolução, reenvio e aprovação única com isolamento",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const n={},ids={},pessoas={};
 for(const [login,papel,setor,sup] of [
  ["rev-sup",null,null,true],["rev-dir","diretoria",null,false],["rev-lider","colaborador","financeiro",false],["rev-editor","colaborador","financeiro",false],["rev-leitor","colaborador","financeiro",false],["rev-fora","gestor","cadastro",false]
 ]){
  const id=ids[login]=await s.criarConta(login,sup?"Administracao":"Marketing",{superusuario:sup,pessoa:login});
  if(papel)await s.banco.inserir("core_corp_perfil",{usuario_id:id,papel,setor},{retorno:null});
  pessoas[login]=(await s.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[id])).id;
  n[login]=s.navegador();await n[login].entrar(login);assert.equal((await n[login].get("/conhecimento/")).status,200);
 }
 const sup=n["rev-sup"],dir=n["rev-dir"],lider=n["rev-lider"],editor=n["rev-editor"],leitor=n["rev-leitor"],fora=n["rev-fora"];
 const e=(await salvarEquipe(s.banco,{nome:"Financeiro de revisão",cor:"azul",lider:pessoas["rev-lider"],membros:[pessoas["rev-lider"],pessoas["rev-editor"],pessoas["rev-leitor"]]})).id;
 await vincularSetorOficial(s.banco,"financeiro",e);
 const grant={setor:"financeiro",usuario_id:String(ids["rev-editor"]),acao:"conceder",confirmar:"1"};
 assert.equal((await lider.post("/conhecimento/editores/",grant)).status,303);
 const rota="/conhecimento/revisoes/",envio=rota+"enviar/",doc={setor:"todos",categoria:"procedimento",titulo:"Manual sintético revisao1104",conteudo:"## Instruções\n\nConteúdo inicial sintético revisao1104.",confirmar:"1"};
 assert.equal((await leitor.post(envio,doc)).status,403);
 assert.equal((await editor.post(envio,doc,{comCsrf:false})).status,403);
 const r=await editor.post(envio,doc);assert.equal(r.status,303);
 const id=Number(r.local.split("/").filter(Boolean).at(-1));
 const avisos=uid=>listarAvisos(s.banco,uid,{tipos:["wiki_revisao"]});
 assert.equal((await avisos(ids["rev-lider"])).filter(x=>x.link===r.local).length,1);
 assert.equal((await avisos(ids["rev-dir"])).filter(x=>x.link===r.local).length,1);
 assert.equal((await avisos(ids["rev-leitor"])).length,0);
 assert.equal((await avisos(ids["rev-fora"])).length,0);
 assert.equal((await editor.post(envio,doc)).status,409);
 assert.equal((await editor.post("/conhecimento/rascunho/",{...doc,conteudo:"Alteração privada sem efeito na submissão."})).status,303);
 assert.match((await lider.get(r.local)).texto,/Conteúdo inicial sintético/);
 assert.doesNotMatch((await lider.get(r.local)).texto,/Alteração privada sem efeito/);
 for(const nav of [sup,leitor,fora]){
  assert.equal((await nav.get(r.local)).status,404);
  assert.equal((await nav.get(rota)).status,403);
  assert.equal((await nav.post(r.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,404);
 }
 assert.deepEqual(JSON.parse((await leitor.get("/busca/?q=revisao1104&modulo=wiki&formato=json")).texto).grupos,[]);
 assert.equal((await editor.post(r.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,403);
 assert.equal((await lider.post(r.local+"decidir/",{acao:"devolver",motivo:"curto",confirmar:"1"})).status,422);
 assert.equal((await lider.post(r.local+"decidir/",{acao:"devolver",motivo:"Corrigir as etapas descritas.",confirmar:"1"})).status,303);
 assert.match((await editor.get(r.local)).texto,/Corrigir as etapas descritas/);
 assert.equal((await avisos(ids["rev-lider"])).filter(x=>x.link===r.local).length,0);
 assert.equal((await avisos(ids["rev-editor"])).filter(x=>x.link===r.local).length,1);
 const corrigido={...doc,titulo:"Manual corrigido revisao1104",conteudo:"## Etapas\n\nConteúdo final sintético revisao1104."};
 const rr=await editor.post(r.local+"reenviar/",corrigido);assert.equal(rr.status,303);
 assert.equal((await editor.post(r.local+"reenviar/",corrigido)).status,409);
 assert.equal((await lider.post("/conhecimento/editores/",{...grant,acao:"revogar"})).status,303);
 assert.equal((await dir.post(rr.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,409);
 assert.equal((await editor.get(rr.local)).status,404);
 assert.equal((await avisos(ids["rev-editor"])).length,0);
 assert.equal((await lider.post("/conhecimento/editores/",grant)).status,303);
 assert.equal((await dir.post(rr.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,303);
 assert.equal((await avisos(ids["rev-editor"])).filter(x=>x.link===rr.local).length,1);
 assert.equal((await lider.post(rr.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,409);
 const rev=await s.banco.um("SELECT * FROM core_wiki_revisao WHERE anterior_id=?",[id]);
 assert.equal(rev.estado,"publicado");assert.equal(Number(rev.decisor_id),Number(ids["rev-dir"]));
 assert.equal((await s.banco.um("SELECT estado FROM core_wiki_revisao WHERE id=?",[id])).estado,"devolvido");
 const a=await s.banco.um("SELECT * FROM core_zen_conhecimento WHERE id=?",[rev.artigo_id]);
 assert.equal(a.setor,"financeiro");
 const v=await s.banco.um("SELECT * FROM core_zen_conhecimento_versao WHERE artigo_id=?",[a.id]);
 assert.equal(v.conteudo,corrigido.conteudo);assert.equal(Number(v.autor_id),Number(ids["rev-editor"]));
 assert.equal((await leitor.get("/conhecimento/"+a.id+"/")).status,200);
 assert.equal((await fora.get("/conhecimento/"+a.id+"/")).status,404);
 assert.equal((await editor.post("/conhecimento/"+a.id+"/editar/",{...doc,versao:"1"})).status,403);
 assert.equal(Number((await s.banco.um("SELECT COUNT(*) AS n FROM core_zen_conhecimento WHERE id=?",[a.id])).n),1);
 // 11.05: paginação, contadores e escopo não se confundem com publicações.
 const stamp=new Date().toISOString();
 for(let k=0;k<32;k++)await s.banco.inserir("core_wiki_revisao",{setor:"financeiro",equipe_id:e,autor_id:ids["rev-editor"],categoria:"procedimento",titulo:"Tentativa histórica "+k,conteudo:"Fixture editorial de paginação.",estado:"devolvido",criado_em:stamp});
 await s.banco.inserir("core_wiki_revisao",{setor:"financeiro",equipe_id:e,autor_id:ids["rev-leitor"],categoria:"procedimento",titulo:"Outro autor privado 1105",conteudo:"Fixture de escopo editorial.",estado:"pendente",criado_em:stamp});
 await s.banco.inserir("core_wiki_revisao",{setor:"cadastro",autor_id:ids["rev-fora"],categoria:"procedimento",titulo:"Outro setor privado 1105",conteudo:"Fixture de isolamento editorial.",estado:"pendente",criado_em:stamp});
 const own=await editor.get(rota);
 assert.equal(own.status,200);
 assert.match(own.texto,/data-wiki-contagem="pendente">0</);
 assert.match(own.texto,/data-wiki-contagem="devolvido">33</);
 assert.match(own.texto,/data-wiki-contagem="publicado">1</);
 assert.doesNotMatch(own.texto,/Outro autor privado 1105|Outro setor privado 1105/);
 assert.equal((own.texto.match(/data-wiki-revisao="/g)||[]).length,30);
 const cursor=own.texto.match(/data-wiki-seguinte href="([^"]+)"/);
 assert.ok(cursor);const next=await editor.get(cursor[1].replaceAll("&amp;","&"));
 assert.equal(next.status,200);assert.equal((next.texto.match(/data-wiki-revisao="/g)||[]).length,4);
 assert.match(next.texto,/data-wiki-contagem="devolvido">33</);
 const liderTela=await lider.get(rota+"?estado=pendente");
 assert.equal(liderTela.status,200);assert.match(liderTela.texto,/Outro autor privado 1105/);
 assert.doesNotMatch(liderTela.texto,/Outro setor privado 1105/);
 assert.match(liderTela.texto,/data-wiki-contagem="pendente">1</);
 const dirTela=await dir.get(rota+"?setor=cadastro&estado=pendente");
 assert.equal(dirTela.status,200);assert.match(dirTela.texto,/Outro setor privado 1105/);
 assert.doesNotMatch(dirTela.texto,/Outro autor privado 1105/);
 assert.equal((await editor.get(rota+"?setor=cadastro")).status,403);
 assert.equal((await lider.get(rota+"?estado=invalido")).status,400);
 assert.equal((await dir.get(rota+"?antes=abc")).status,400);
 assert.equal((await leitor.get(rota+"?setor=financeiro")).status,403);
 // 11.06: atualização do mesmo artigo, histórico, restauração e concorrência.
 const artigoRota="/conhecimento/"+a.id+"/";
 const proposta={...doc,alvo_id:String(a.id),versao_base:"1",titulo:"Manual atualizado 1106",conteudo:"Conteúdo atualizado para validação editorial 1106."};
 assert.match((await editor.get(artigoRota)).texto,/Propor atualização/);
 assert.equal((await leitor.post(envio,proposta)).status,403);
 assert.equal((await editor.post(envio,proposta,{comCsrf:false})).status,403);
 const pr=await editor.post(envio,proposta);assert.equal(pr.status,303);
 assert.match((await lider.get(pr.local)).texto,/Versão base 1/);
 assert.doesNotMatch((await leitor.get(artigoRota)).texto,/Conteúdo atualizado para validação/);
 assert.equal((await fora.get(pr.local)).status,404);
 assert.equal((await editor.post(pr.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,403);
 assert.equal((await lider.post(pr.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,303);
 assert.match((await leitor.get(artigoRota)).texto,/Conteúdo atualizado para validação/);
 assert.match((await leitor.get(artigoRota+"?versao=1")).texto,/Conteúdo final sintético/);
 assert.equal(Number((await s.banco.um("SELECT versao FROM core_zen_conhecimento WHERE id=?",[a.id])).versao),2);
 assert.equal((await editor.post(envio,proposta)).status,409);
 const outra=await editor.post(envio,{...proposta,versao_base:"2",titulo:"Proposta concorrente 1106"});assert.equal(outra.status,303);
 const restaurar={origem:"1",versao:"2",confirmar:"1"};
 assert.equal((await editor.post(artigoRota+"restaurar/",restaurar)).status,403);
 assert.equal((await lider.post(artigoRota+"restaurar/",restaurar,{comCsrf:false})).status,403);
 assert.equal((await lider.post(artigoRota+"restaurar/",restaurar)).status,303);
 assert.equal((await lider.post(outra.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,409);
 assert.match((await leitor.get(artigoRota)).texto,/Conteúdo final sintético/);
 assert.equal(Number((await s.banco.um("SELECT restaurada_de FROM core_zen_conhecimento_versao WHERE artigo_id=? AND versao=3",[a.id])).restaurada_de),1);
 await assert.rejects(s.banco.executar("UPDATE core_zen_conhecimento_versao SET restaurada_de=0 WHERE artigo_id=? AND versao=3",[a.id]),/check constraint|CHECK constraint/i);
 assert.equal(Number((await s.banco.um("SELECT restaurada_de FROM core_zen_conhecimento_versao WHERE artigo_id=? AND versao=3",[a.id])).restaurada_de),1);
 assert.equal((await avisos(ids["rev-leitor"])).filter(x=>x.link===artigoRota).length,1);
 assert.equal((await avisos(ids["rev-fora"])).filter(x=>x.link===artigoRota).length,0);
 assert.equal((await leitor.post(artigoRota+"leitura/",{versao:"3"})).status,303);
 assert.equal((await avisos(ids["rev-leitor"])).filter(x=>x.link===artigoRota).length,0);
 const novaDireta=await lider.post("/conhecimento/novo/",{...doc,setor:"financeiro",titulo:"Manual direto 1107"});assert.equal(novaDireta.status,303);
 assert.equal((await avisos(ids["rev-leitor"])).filter(x=>x.link===novaDireta.local).length,1);
 assert.equal((await avisos(ids["rev-fora"])).filter(x=>x.link===novaDireta.local).length,0);
 // 11.08: apenas o setor atual e as versões vigentes entram na taxa.
 const conformidade="/conhecimento/conformidade/";
 for(const nav of [sup,editor,leitor,fora])assert.equal((await nav.get(conformidade)).status,403);
 assert.equal((await lider.get(conformidade+"?setor=cadastro")).status,403);
 assert.equal((await dir.get(conformidade+"?setor=cadastro")).status,200);
 const painel=await lider.get(conformidade);assert.equal(painel.status,200);
 assert.match(painel.texto,/data-wiki-conformidade="pessoas">3</);
 assert.match(painel.texto,/data-wiki-conformidade="documentos">2</);
 assert.match(painel.texto,/data-wiki-conformidade="esperadas">6</);
 assert.match(painel.texto,/data-wiki-conformidade="lidas">1</);
 assert.match(painel.texto,/data-wiki-conformidade="pendentes">5</);
 assert.doesNotMatch(painel.texto,/rev-fora/);
 assert.match(painel.texto,/rev-leitor/);
 assert.equal((await leitor.post(novaDireta.local+"leitura/",{versao:"1"})).status,303);
 assert.match((await lider.get(conformidade)).texto,/data-wiki-conformidade="lidas">2</);
 assert.equal((await lider.post(novaDireta.local+"editar/",{...doc,versao:"1",titulo:"Manual direto revisado 1108"})).status,303);
 assert.match((await lider.get(conformidade)).texto,/data-wiki-conformidade="lidas">1</);
 // 11.09: ranking institucional, diagnóstico isolado e base insuficiente.
 const maturidade="/conhecimento/maturidade/";
 for(const nav of [sup,editor,leitor,fora])assert.equal((await nav.get(maturidade)).status,403);
 const diagnostico=await lider.get(maturidade);assert.equal(diagnostico.status,200);
 assert.match(diagnostico.texto,/data-wiki-nota="financeiro">20</);
 assert.doesNotMatch(diagnostico.texto,/data-wiki-setor="cadastro"/);
 assert.doesNotMatch(diagnostico.texto,/rev-leitor|rev-fora/);
 const ranking=await dir.get(maturidade);assert.equal(ranking.status,200);
 assert.match(ranking.texto,/data-wiki-nota="financeiro">20</);
 assert.match(ranking.texto,/data-wiki-nota="cadastro">—</);
 assert.doesNotMatch(ranking.texto,/rev-leitor|rev-fora/);
 // 11.10: regressões de leitura idempotente, público institucional e revogação.
 assert.equal((await leitor.post(artigoRota+"leitura/",{versao:"2"})).status,409);
 assert.equal((await leitor.post(artigoRota+"leitura/",{versao:"3"})).status,303);
 assert.equal(Number((await s.banco.um("SELECT COUNT(*) AS n FROM core_zen_conhecimento_leitura WHERE artigo_id=? AND versao=3 AND usuario_id=?",[a.id,ids["rev-leitor"]])).n),1);
 const geral=await dir.post("/conhecimento/novo/",{...doc,setor:"todos",categoria:"politica",titulo:"Política institucional 1110"});assert.equal(geral.status,303);
 assert.equal((await fora.get(geral.local)).status,200);
 assert.match((await lider.get(maturidade)).texto,/data-wiki-nota="financeiro">20</);
 assert.match((await lider.get(conformidade)).texto,/data-wiki-conformidade="documentos">3</);
 const outro=await dir.post("/conhecimento/novo/",{...doc,setor:"cadastro",titulo:"Manual cadastro 1110"});assert.equal(outro.status,303);
 assert.equal((await fora.post(outro.local+"leitura/",{versao:"1"})).status,303);
 assert.match((await dir.get(maturidade)).texto,/data-wiki-nota="cadastro">70</);
 assert.equal((await leitor.get(outro.local)).status,404);
 await vincularSetorOficial(s.banco,"financeiro",null);
 assert.equal((await lider.get(maturidade)).status,403);
 assert.equal((await lider.get(conformidade)).status,403);
 assert.equal((await lider.post(artigoRota+"editar/",{...doc,versao:"3"})).status,403);
 assert.equal((await lider.post(artigoRota+"restaurar/",{origem:"1",versao:"3",confirmar:"1"})).status,403);
 assert.equal((await editor.get(outra.local)).status,404);
 assert.equal((await dir.get(maturidade)).status,200);



});

test("o sino lê o perfil da conta na WikiZen uma vez, e não a cada aviso",async t=>{
 // Cada aviso da wiki relia a conta, as abas, o setor oficial e o líder: umas oito consultas por linha do sino.
 const s=await subir();t.after(()=>s.encerrar());
 const ids={},pessoas={};
 for(const login of ["sino-lider","sino-autor"]){
  ids[login]=await s.criarConta(login,"Marketing",{pessoa:login});
  await s.banco.inserir("core_corp_perfil",{usuario_id:ids[login],papel:"colaborador",setor:"financeiro"},{retorno:null});
  pessoas[login]=(await s.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[ids[login]])).id;
 }
 const e=(await salvarEquipe(s.banco,{nome:"Financeiro do sino",cor:"azul",lider:pessoas["sino-lider"],membros:Object.values(pessoas)})).id;
 await vincularSetorOficial(s.banco,"financeiro",e);
 const contar=async()=>{
  let n=0;
  const banco=new Proxy(s.banco,{get:(alvo,nome)=>{const v=alvo[nome];if(typeof v!=="function")return v;return (...a)=>{if(nome==="um"||nome==="consultar")n++;return v.apply(alvo,a);};}});
  const linhas=await listarAvisos(banco,ids["sino-lider"],{tipos:["wiki_revisao"]});
  return {avisos:linhas.length,consultas:n};
 };
 const submeter=async k=>{
  const id=await s.banco.inserir("core_wiki_revisao",{setor:"financeiro",equipe_id:e,autor_id:ids["sino-autor"],categoria:"procedimento",titulo:"Submissão do sino "+k,conteudo:"Fixture do sino.",estado:"pendente",criado_em:"2026-12-15 10:00:0"+k});
  assert.deepEqual(await criarAvisosWiki(s.banco,id,"pendente"),[ids["sino-lider"]]);
 };
 for(let k=0;k<2;k++)await submeter(k);
 const poucos=await contar();
 for(let k=2;k<8;k++)await submeter(k);
 const muitos=await contar();
 assert.deepEqual([poucos.avisos,muitos.avisos],[2,8],"a líder vê todos os avisos do setor");
 const porAviso=(muitos.consultas-poucos.consultas)/6;
 assert.ok(porAviso<=2,"cada aviso a mais custou "+porAviso+" consultas (de "+poucos.consultas+" para "+muitos.consultas+")");
});
