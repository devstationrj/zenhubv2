import {perfilCorporativo,setorValido} from "../dominio/corporativo.js";
const tables={quadro:{table:"core_meet_quadro_salvo",grants:"core_meet_quadro_acesso",count:"objetos"},deck:{table:"core_meet_deck_salvo",grants:"core_meet_deck_acesso",count:"paginas"},original:{table:"core_meet_original_salvo",grants:"core_meet_original_acesso",count:"versoes"}};
const err=(erro,status=400)=>({erro,status});
const validId=id=>typeof id==="string"&&/^[0-9a-f-]{36}$/.test(id);
export async function acessosIndividuais(banco,tipo,uid){
 const t=tables[tipo];
 return banco.consultar("SELECT a.id,a.owner_id,a.titulo,a.setor,a.tamanho,a."+t.count+",a.criado FROM "+t.table+" a JOIN "+t.grants+" g ON g.item_id=a.id JOIN auth_user u ON u.id=g.usuario_id WHERE g.usuario_id=? AND u.is_active=1 ORDER BY a.criado DESC LIMIT 100",[uid]);
}
export async function temAcessoIndividual(banco,tipo,id,uid){
 const t=tables[tipo];
 return !!await banco.um("SELECT g.usuario_id FROM "+t.grants+" g JOIN auth_user u ON u.id=g.usuario_id WHERE g.item_id=? AND g.usuario_id=? AND u.is_active=1",[id,uid]);
}
export function combinarBiblioteca(own,shared,direct){
 const result=new Map();
 for(const [items,key] of [[own,"proprio"],[shared,"porSetor"],[direct,"individual"]])for(const row of items){
  const old=result.get(row.id)||{...row};old[key]=true;result.set(row.id,old);
 }
 return [...result.values()];
}
export async function listarBibliotecaCentral(banco,uid,originais=false){
 const perfil=await perfilCorporativo(banco,uid),setor=setorValido(perfil?.setor)?perfil.setor:null;
 const grupos=[];
 for(const [tipo,t] of Object.entries(tables)){
  if(tipo==="original"&&!originais)continue;
  const fields="id,owner_id,titulo,setor,tamanho,"+t.count+",criado";
  const own=await banco.consultar("SELECT "+fields+" FROM "+t.table+" WHERE owner_id=? ORDER BY criado DESC",[uid]);
  const shared=setor?await banco.consultar("SELECT "+fields+" FROM "+t.table+" WHERE setor=? AND owner_id<>? ORDER BY criado DESC LIMIT 100",[setor,uid]):[];
  const direct=await acessosIndividuais(banco,tipo,uid);
  const grants=await banco.consultar("SELECT g.item_id,g.usuario_id,u.username,r.nome AS nome,u.is_active FROM "+t.grants+" g JOIN "+t.table+" a ON a.id=g.item_id JOIN auth_user u ON u.id=g.usuario_id LEFT JOIN core_responsavel r ON r.usuario_id=u.id WHERE a.owner_id=? ORDER BY g.item_id,u.username",[uid]);
  grupos.push({tipo,nome:tipo==="quadro"?"Quadros brancos":tipo==="deck"?"Apresentações rasterizadas":"Documentos originais",limite:tipo==="quadro"?20:tipo==="deck"?5:3,itens:combinarBiblioteca(own,shared,direct).map(x=>({...x,proprio:Number(x.owner_id)===uid,acessos:grants.filter(g=>g.item_id===x.id)}))});
 }
 return {grupos,setor};
}
export async function gerirBibliotecaCentral(banco,uid,tipo,d){
 if(!Object.hasOwn(tables,tipo)||!validId(d.id))return err("Material indisponível.",404);
 const t=tables[tipo],item=await banco.um("SELECT id,owner_id,setor FROM "+t.table+" WHERE id=? AND owner_id=?",[d.id,uid]);
 if(!item)return err("Material indisponível.",404);
 if(d.acao==="excluir"){
  const r=await banco.executar("DELETE FROM "+t.table+" WHERE id=? AND owner_id=?",[d.id,uid]);return r.alterados===1?{ok:true}:err("Material indisponível.",404);
 }
 if(d.acao==="setor"){
  if(!["privado","setor"].includes(d.acesso))return err("Acesso inválido.");
  const p=await perfilCorporativo(banco,uid);
  if(d.acesso==="setor"&&!setorValido(p?.setor))return err("Perfil sem setor válido.",403);
  const r=await banco.executar("UPDATE "+t.table+" SET setor=? WHERE id=? AND owner_id=?",[d.acesso==="setor"?p.setor:null,d.id,uid]);return r.alterados===1?{ok:true}:err("Material indisponível.",404);
 }
 const recipient=Number(d.usuario);
 if(!Number.isSafeInteger(recipient)||recipient<=0||recipient===uid)return err("Colaborador inválido.");
 if(d.acao==="revogar"){
  await banco.executar("DELETE FROM "+t.grants+" WHERE item_id=? AND usuario_id=? AND EXISTS (SELECT 1 FROM "+t.table+" a WHERE a.id=? AND a.owner_id=?)",[d.id,recipient,d.id,uid]);return {ok:true};
 }
 if(d.acao!=="conceder")return err("Ação inválida.");
 if(!await banco.um("SELECT id FROM auth_user WHERE id=? AND is_active=1",[recipient]))return err("Colaborador indisponível.",404);
 for(let i=0;i<3;i++){
  const rows=await banco.consultar("SELECT usuario_id,slot FROM "+t.grants+" WHERE item_id=?",[d.id]);
  if(rows.some(x=>Number(x.usuario_id)===recipient))return {ok:true};
  const used=new Set(rows.map(x=>Number(x.slot))),slot=Array.from({length:20},(_,j)=>j+1).find(j=>!used.has(j));
  if(!slot)return err("Limite de 20 compartilhamentos individuais por material.",409);
  const result=await banco.executar("INSERT INTO "+t.grants+" (item_id,usuario_id,slot) SELECT a.id,u.id,? FROM "+t.table+" a JOIN auth_user u ON u.id=? AND u.is_active=1 WHERE a.id=? AND a.owner_id=? ON CONFLICT DO NOTHING",[slot,recipient,d.id,uid]);
  if(result.alterados===1)return {ok:true};
 }
 return err("Não foi possível conceder acesso. Tente novamente.",409);
}
