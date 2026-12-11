// CI-only restore on the disposable PostgreSQL service. Never accepts a user DB URL.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createCipheriv,createDecipheriv,randomBytes,createHash,randomUUID} from "node:crypto";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {BancoPostgres} from "../backend/banco/postgres.js";
import {migrar} from "../backend/banco/migracoes.js";
import {popularDemoCorporativa} from "../backend/banco/popular-demo-corporativa.js";
import {criarRegra,simularRegra} from "../backend/dominio/automacoes.js";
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
const seal=(data,kind)=>{const nonce=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,nonce);cipher.setAAD(Buffer.from(kind));return Buffer.concat([nonce,cipher.update(data),cipher.final(),cipher.getAuthTag()]);};
const unseal=(data,kind)=>{const d=createDecipheriv("aes-256-gcm",key,data.subarray(0,12));d.setAAD(Buffer.from(kind));d.setAuthTag(data.subarray(-16));return Buffer.concat([d.update(data.subarray(12,-16)),d.final()]);};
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
 const tabelas=["auth_user","core_corp_demanda","core_corp_perfil","migracoes_node","core_automacao_regra","core_automacao_simulacao","core_automacao_recorrencia","core_automacao_ocorrencia","core_corp_lembrete","core_notificacao"];
 const count=async b=>Promise.all(tabelas.map(async table=>Number((await b.um("SELECT COUNT(*) AS n FROM "+table)).n)));
 const expected=await count(origin);assert.equal(expected[1],51);assert.ok(expected[0]>=10);await origin.fechar();origin=null;
 const dump=call(["pg_dump","-U","central","--format=custom","--no-owner","--no-acl",src]);const attachment=Buffer.from("Anexo sintético independente para verificar integridade.");
 const dumpFile=path.join(dir,"db.sealed"),mediaFile=path.join(dir,"media.sealed");
 await writeFile(dumpFile,seal(dump,"db"),{mode:0o600});await writeFile(mediaFile,seal(attachment,"media"),{mode:0o600});
 const damaged=Buffer.from(await readFile(dumpFile));damaged[15]^=1;assert.throws(()=>unseal(damaged,"db"));
 const plain=unseal(await readFile(dumpFile),"db");assert.equal(hash(plain),hash(dump));call(["pg_restore","-U","central","--exit-on-error","--no-owner","--no-acl","--dbname="+dst],plain);
 restored=connect(dst);assert.deepEqual(await count(restored),expected);assert.deepEqual(await migrar(restored),[]);
 assert.equal(hash(unseal(await readFile(mediaFile),"media")),hash(attachment));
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

 const profiles=await restored.consultar("SELECT papel,COUNT(*) AS n FROM core_corp_perfil GROUP BY papel ORDER BY papel");assert.ok(profiles.some(r=>r.papel==="diretoria"));
 console.log("[hml-restore] "+JSON.stringify({scope:"PostgreSQL 16 descartável, dump/restore de esquema e fixtures ZenHub + anexo sintético independente; não é backup operacional",counts:expected,tables:tabelas,automationsReplay:true,dumpBytes:dump.length,elapsedMs:Date.now()-start,integrity:true}));
}finally{await origin?.fechar();await restored?.fechar();key.fill(0);await rm(dir,{recursive:true,force:true});}
