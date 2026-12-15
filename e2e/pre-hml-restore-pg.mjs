// CI-only restore on the disposable PostgreSQL service. Never accepts a user DB URL.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomBytes,createHash,randomUUID} from "node:crypto";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {BancoPostgres} from "../backend/banco/postgres.js";
import {criarManifesto,verificarManifesto} from "../scripts/backup-conjunto.mjs";
import {migrar} from "../backend/banco/migracoes.js";
import {popularDemoCorporativa} from "../backend/banco/popular-demo-corporativa.js";
import {criarRegra,simularRegra} from "../backend/dominio/automacoes.js";
import {criarSessao,localizarSessao} from "../backend/dominio/contas.js";
import {mudarEstadoDaConta,revogarTodosAcessos} from "../backend/dominio/gestao-sessoes.js";
import {dadosProprios} from "../backend/dominio/privacidade.js";
import {preverRetencao} from "../backend/dominio/retencao.js";
import {criarRecorrencia,processarRecorrencias} from "../backend/dominio/recorrencias.js";
import {processarLembretesCorporativos} from "../backend/dominio/lembretes-corporativos.js";
import {auditoriaAutomacoes} from "../backend/dominio/automacoes-auditoria.js";
import {hojeNoFuso,somarDias} from "../backend/dominio/tempo.js";
const id=process.env.ZEN_CI_POSTGRES_CONTAINER||"";
if(process.env.GITHUB_ACTIONS!=="true"||! /^[a-f0-9]{12,64}$/.test(id)||process.env.TESTE_DATABASE_URL!=="postgres://central:so-para-o-ci@localhost:5432/central_teste")throw Error("Somente serviço PostgreSQL descartável do CI.");
const call=(args,input)=>execFileSync("docker",["exec","-i",id,...args],{input,maxBuffer:32*1024*1024});
const src="zen_hml_origem",dst="zen_hml_restore",connect=db=>new BancoPostgres("postgres://central:so-para-o-ci@localhost:5432/"+db);
const dir=await mkdtemp(path.join(tmpdir(),"zen-pg-restore-"));const key=randomBytes(32);
const hash=b=>createHash("sha256").update(b).digest("hex");
const arquivo=(modo,source,dest,senha=key.toString("base64url"))=>execFileSync(process.execPath,["scripts/backup-arquivo-seguro.mjs",modo,source,dest],{env:{...process.env,ZEN_BACKUP_KEY:senha},stdio:"pipe"});
const configSessao={segredo:randomBytes(48).toString("hex"),diasDeSessao:7};
let origin,restored;
const start=Date.now();
try{
 for(const db of [src,dst])call(["createdb","-U","central",db]);
 // Senhas descartáveis, independentes dos nomes das contas (inclusive admin).
 // A parte aleatória decimal evita coincidência com palavras de logins/nomes.
 const senhaFixture=()=>"Q!7"+BigInt("0x"+randomBytes(24).toString("hex")).toString(10)+"z";
 origin=connect(src);await migrar(origin);await popularDemoCorporativa(origin,{senha:senhaFixture(),senhaAdmin:senhaFixture(),umaVez:true});
 const fuso="America/Sao_Paulo",instante=Date.now(),hoje=hojeNoFuso(fuso,new Date(instante));
 const admin=Number((await origin.um("SELECT id FROM auth_user WHERE username='demo.admin'")).id),membro=Number((await origin.um("SELECT id FROM auth_user WHERE username='demo.ti'")).id);
 const regra=await criarRegra(origin,admin,{nome:"Regra sintética de restauração",gatilho:"chamado_aberto",campo:"categoria",valor:"internet",acao:"sugerir_fila",alvo:"infraestrutura"});assert.ok(regra.ok);
 const simulacao=randomUUID();assert.ok((await simularRegra(origin,admin,regra.id,simulacao,"internet")).ok);
 const rotina=randomUUID();
 assert.ok((await criarRecorrencia(origin,admin,{chave:rotina,titulo:"Rotina sintética de restauração",descricao:"Conferir recuperação das automações após restauração.",categoria:"Manutenção",setor:"ti",responsavel_id:String(membro),prioridade:"normal",frequencia:"diaria",inicio:hoje,dias_prazo:"2",confirmar:"1"},fuso)).ok);
 assert.equal((await processarRecorrencias({banco:origin,fuso,agora:instante})).criadas,1);
 await processarLembretesCorporativos({banco:origin,fuso,agora:instante});
 const ocorrencia=await origin.um("SELECT * FROM core_automacao_ocorrencia WHERE rotina_id=? AND data=?",[rotina,hoje]);
 assert.ok(ocorrencia.demanda_id);
 const lembrete=await origin.um("SELECT * FROM core_corp_lembrete WHERE demanda_id=? AND usuario_id=?",[ocorrencia.demanda_id,membro]);assert.ok(lembrete.notificacao_id);
 // Fixtures da fase 09: auditoria, privacidade, sessão e atendimento preservados.
 const stamp=new Date(instante).toISOString();
 await origin.inserir("core_auditoria",{categoria:"administracao",evento:"acesso_bloqueado",usuario_id:admin,alvo_id:membro,criado_em:new Date(instante-400*86400000).toISOString()});
 await origin.executar("INSERT INTO core_perfil_aniversario(usuario_id,dia,mes,compartilhar) VALUES (?,?,?,?) ON CONFLICT(usuario_id) DO UPDATE SET dia=excluded.dia,mes=excluded.mes,compartilhar=excluded.compartilhar",[membro,7,11,0]);
 const protocolo=await origin.inserir("core_ti_chamado",{tipo:"incidente",setor:"infraestrutura",titulo:"Incidente sintético de recuperação",descricao:"Fixture de continuidade.",solicitante_id:admin,responsavel_id:membro,status:"em_atendimento",criado_em:stamp,atualizado_em:stamp,prazo_resposta:stamp});
 assert.ok(await mudarEstadoDaConta(origin,membro,false,admin));
 const chamado=await origin.um("SELECT * FROM core_ti_chamado WHERE id=?",[protocolo]);
 assert.equal(chamado.status,"triagem");assert.equal(chamado.responsavel_id,null);
 // Dados das fases 09.12–09.16: artigo versionado, leitura, vínculo, preferências e progresso.
 const artigo=await origin.inserir("core_zen_conhecimento",{setor:"ti",categoria:"onboarding",versao:2,criado_por:admin});
 for(const versao of [1,2])await origin.inserir("core_zen_conhecimento_versao",{artigo_id:artigo,versao,titulo:"Orientação sintética v"+versao,conteudo:"Conteúdo fictício versionado para restauração.",autor_id:admin,publicado_em:stamp},{retorno:null});
 await origin.inserir("core_zen_conhecimento_leitura",{artigo_id:artigo,versao:1,usuario_id:admin,lido_em:stamp},{retorno:null});
 await origin.executar("UPDATE core_ti_chamado SET artigo_conhecimento_id=? WHERE id=?",[artigo,protocolo]);
 const chamadoComVinculo=await origin.um("SELECT * FROM core_ti_chamado WHERE id=?",[protocolo]);
 await origin.inserir("core_onboarding_pessoal",{usuario_id:admin,etapa:"perfil"},{retorno:null});
 await origin.inserir("core_notificacao_preferencia",{usuario_id:admin,silencio_ate:instante+3600000,agrupar:0},{retorno:null});
 const aviso=await origin.inserir("core_notificacao",{usuario_id:admin,tipo:"agenda",texto:"Aviso sintético adiado",link:"/agenda/",lida:0,criado_em:stamp,adiada_ate:instante+3600000});
 const revisao=await origin.inserir("core_wiki_revisao",{setor:"ti",autor_id:admin,categoria:"procedimento",titulo:"Submissão sintética de recuperação",conteudo:"Snapshot editorial fictício para restaurar.",estado:"devolvido",criado_em:stamp,decisor_id:membro,decidido_em:stamp,motivo:"Revisar conteúdo sintético."});
 const dadosNovos=async b=>Promise.all([
  b.um("SELECT * FROM core_zen_conhecimento WHERE id=?",[artigo]),
  b.consultar("SELECT * FROM core_zen_conhecimento_versao WHERE artigo_id=? ORDER BY versao",[artigo]),
  b.consultar("SELECT * FROM core_zen_conhecimento_leitura WHERE artigo_id=? ORDER BY versao,usuario_id",[artigo]),
  b.um("SELECT * FROM core_onboarding_pessoal WHERE usuario_id=? AND etapa='perfil'",[admin]),
  b.um("SELECT * FROM core_notificacao_preferencia WHERE usuario_id=?",[admin]),
  b.um("SELECT * FROM core_notificacao WHERE id=?",[aviso]),
  b.um("SELECT * FROM core_wiki_revisao WHERE id=?",[revisao])
 ]);
 const estadoNovos=await dadosNovos(origin);
 assert.equal(estadoNovos[1].length,2);assert.equal(estadoNovos[2].length,1);assert.ok(estadoNovos.every(Boolean));
 const perfil=await dadosProprios(origin,admin);
 const sessao=await criarSessao(origin,configSessao,admin,"CI sintético");
 const tabelas=["auth_user","core_corp_demanda","core_corp_perfil","migracoes_node","core_automacao_regra","core_automacao_simulacao","core_automacao_recorrencia","core_automacao_ocorrencia","core_corp_lembrete","core_notificacao","core_auditoria","core_perfil_aniversario","core_ti_chamado","core_ti_evento","sessoes","core_zen_conhecimento","core_zen_conhecimento_versao","core_zen_conhecimento_leitura","core_zen_conhecimento_rascunho","core_cartao_dependencia","core_notificacao_preferencia","core_onboarding_pessoal","core_org_setor_oficial","core_wiki_editor","core_wiki_revisao"];
 const count=async b=>Promise.all(tabelas.map(async table=>Number((await b.um("SELECT COUNT(*) AS n FROM "+table)).n)));
 const expected=await count(origin);assert.equal(expected[1],51);assert.ok(expected[0]>=10);await origin.fechar();origin=null;
 const dump=call(["pg_dump","-U","central","--format=custom","--no-owner","--no-acl",src]);const attachment=Buffer.from("Anexo sintético independente para verificar integridade.");
 const dumpRaw=path.join(dir,"db.dump"),mediaRaw=path.join(dir,"media.fixture");
 await writeFile(dumpRaw,dump,{mode:0o600});await writeFile(mediaRaw,attachment,{mode:0o600});
 const dbOut=path.join(dir,"db"),mediaOut=path.join(dir,"media");
 arquivo("selar",dumpRaw,dbOut);arquivo("selar",mediaRaw,mediaOut);
 const dumpFile=path.join(dbOut,"arquivo.zenbackup"),mediaFile=path.join(mediaOut,"arquivo.zenbackup");
 const conjunto={pasta:dir,ambiente:"hml",commit:process.env.GITHUB_SHA,env:{ZEN_BACKUP_KEY:key.toString("base64url")}};
 const manifesto=await criarManifesto({...conjunto,confirmacao:"--captura-coordenada"});
 assert.deepEqual(await verificarManifesto(conjunto),manifesto);
 await assert.rejects(verificarManifesto({...conjunto,ambiente:"prod"}));
 const damaged=Buffer.from(await readFile(dumpFile));damaged[25]^=1;
 const bad=path.join(dir,"adulterado");await writeFile(bad,damaged,{mode:0o600});
 assert.throws(()=>arquivo("abrir",bad,path.join(dir,"falha")));
 assert.throws(()=>arquivo("abrir",dumpFile,path.join(dir,"chave-errada"),randomBytes(32).toString("base64url")));
 assert.throws(()=>arquivo("selar",dumpRaw,dbOut));
 const dbRest=path.join(dir,"db-restaurado"),mediaRest=path.join(dir,"media-restaurada");
 arquivo("abrir",dumpFile,dbRest);arquivo("abrir",mediaFile,mediaRest);
 const plain=await readFile(path.join(dbRest,"arquivo.restaurado"));assert.equal(hash(plain),hash(dump));
 call(["pg_restore","-U","central","--exit-on-error","--no-owner","--no-acl","--dbname="+dst],plain);
 restored=connect(dst);assert.deepEqual(await count(restored),expected);assert.deepEqual(await migrar(restored),[]);
 assert.equal(hash(await readFile(path.join(mediaRest,"arquivo.restaurado"))),hash(attachment));
 assert.deepEqual(await restored.um("SELECT * FROM core_ti_chamado WHERE id=?",[protocolo]),chamadoComVinculo);
 assert.deepEqual(await dadosNovos(restored),estadoNovos);
 assert.equal(Number(estadoNovos[0].versao),2);assert.equal(Number(estadoNovos[2][0].versao),1);
 assert.equal(Number(estadoNovos[4].silencio_ate),instante+3600000);
 assert.equal(Number(estadoNovos[5].adiada_ate),instante+3600000);
 assert.equal(Boolean((await restored.um("SELECT is_active FROM auth_user WHERE id=?",[membro])).is_active),false);
 assert.ok((await preverRetencao(restored,365,instante)).auditoria>=1);
 const dados=await dadosProprios(restored,admin);assert.deepEqual(dados.conta,perfil.conta);assert.deepEqual(dados.registros,perfil.registros);
 assert.ok(await localizarSessao(restored,configSessao,sessao.cookie));
 // O cursor e as chaves idempotentes devem sobreviver ao dump/restore.
 assert.deepEqual(await restored.um("SELECT * FROM core_automacao_ocorrencia WHERE rotina_id=? AND data=?",[rotina,hoje]),ocorrencia);
 assert.deepEqual(await restored.um("SELECT * FROM core_corp_lembrete WHERE demanda_id=? AND usuario_id=?",[ocorrencia.demanda_id,membro]),lembrete);
 assert.equal((await restored.um("SELECT proxima FROM core_automacao_recorrencia WHERE id=?",[rotina])).proxima,somarDias(hoje,1));
 assert.ok((await simularRegra(restored,admin,regra.id,simulacao,"internet")).repetido);
 assert.equal((await processarRecorrencias({banco:restored,fuso,agora:instante})).criadas,0);
 assert.equal(await processarLembretesCorporativos({banco:restored,fuso,agora:instante}),0);
 assert.deepEqual(await count(restored),expected);
 const audit=await auditoriaAutomacoes(restored,admin,"todos",fuso);
 assert.ok(audit.linhas.some(r=>r.tipo==="simulacao"&&r.referencia==="Regra "+regra.id));
 assert.ok(audit.linhas.some(r=>r.tipo==="ocorrencia"&&r.referencia==="Rotina "+rotina));
 assert.ok(audit.linhas.some(r=>r.tipo==="lembrete"&&r.referencia==="Demanda #"+ocorrencia.demanda_id));

 // Uma restauração recupera sessões antigas; revogá-las antes de disponibilizar.
 assert.ok(await revogarTodosAcessos(restored,admin));
 assert.equal(await localizarSessao(restored,configSessao,sessao.cookie),null);
 const profiles=await restored.consultar("SELECT papel,COUNT(*) AS n FROM core_corp_perfil GROUP BY papel ORDER BY papel");assert.ok(profiles.some(r=>r.papel==="diretoria"));
 console.log("[hml-restore] "+JSON.stringify({scope:"PostgreSQL 16 descartável, dump/restore de esquema e fixtures ZenHub + anexo sintético independente; não é backup operacional",counts:expected,tables:tabelas,automationsReplay:true,phase09Recovery:true,phase0910to0918Recovery:true,phase1005Manifesto:true,encryptedFileTool:true,sessionRevocation:true,dumpBytes:dump.length,elapsedMs:Date.now()-start,integrity:true}));
}finally{await origin?.fechar();await restored?.fechar();key.fill(0);await rm(dir,{recursive:true,force:true});}
