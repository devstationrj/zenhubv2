import { agoraParaBanco } from "../dominio/tempo.js";

// Hierarquia exclusivamente ilustrativa. O organograma usa as relações do banco,
// não uma lista de setores fixada no template. A ordem não concede permissões.
export const HIERARQUIA_DEMO=[
  ["Fundadores",null,0,"azul"],
  ["Diretoria","Fundadores",0,"laranja"],
  ["Sucesso do Cliente","Diretoria",0,"ciano"],
  ["Financeiro","Diretoria",1,"verde"],
  ["Marketing","Diretoria",2,"azul"],
  ["Comercial","Diretoria",3,"roxo"],
  ["TI","Diretoria",4,"ciano"],
  ["Administração","Diretoria",5,"cinza"],
  ["Cadastro","Sucesso do Cliente",0,"azul"],
  ["CAC","Sucesso do Cliente",1,"roxo"],
  ["Sinistro","Financeiro",0,"verde"],
  ["Faturas","Financeiro",1,"azul"],
  ["Rastreamento","Financeiro",2,"rosa"]
];
const MARCA="Equipe fictícia criada pelo comando usuarios-demo.";
const PESSOA_MARCA="Pessoa fictícia criada pelo comando demo:organograma.";
export const CHAVE_ORG="demo_organograma_v1";

export async function organizarDemo(tx){
  const stamp=agoraParaBanco(), equipes=new Map();
  // Nunca reutilizar um setor de verdade ou uma pessoa de outro ambiente.
  for(const [nome] of HIERARQUIA_DEMO){
    const e=await tx.um("SELECT id,descricao,lider_id FROM core_equipe WHERE nome=?",["Demo — "+nome]);
    if(e&&e.descricao!==MARCA)throw new Error("Equipe não fictícia: "+nome);
    if(!e&&nome!=="Fundadores")throw new Error("Execute demo:corporativa antes de organizar as equipes.");
    if(e)equipes.set(nome,e);
  }
  if(!equipes.has("Fundadores")){
    const id=await tx.inserir("core_equipe",{nome:"Demo — Fundadores",cor:"azul",descricao:MARCA,lider_id:null,sem_lider:1,pai_id:null,posicao:0,atualizado_em:stamp});
    equipes.set("Fundadores",{id,lider_id:null});
  }
  async function vincular(e,pessoa){
    await tx.executar("INSERT INTO core_equipemembro(equipe_id,pessoa_id) VALUES (?,?) ON CONFLICT(equipe_id,pessoa_id) DO NOTHING",[e.id,pessoa]);
  }
  async function ficticia(nome,area){
    const p=await tx.um("SELECT id,bio,usuario_id FROM core_responsavel WHERE nome=?",[nome]);
    if(p){if(p.bio!==PESSOA_MARCA||p.usuario_id)throw new Error("Pessoa não fictícia: "+nome);return p.id;}
    return tx.inserir("core_responsavel",{nome,area,ativo:1,bio:PESSOA_MARCA,atualizado_em:stamp,usuario_id:null});
  }
  async function conta(login,e){
    const p=await tx.um("SELECT r.id FROM core_responsavel r JOIN auth_user u ON u.id=r.usuario_id JOIN core_equipemembro m ON m.pessoa_id=r.id WHERE u.username=? AND u.email=? AND m.equipe_id=?",[login,login+"@example.invalid",e.id]);
    return p?.id??null;
  }
  for(const [nome,pai,posicao,cor] of HIERARQUIA_DEMO){
    const e=equipes.get(nome);
    await tx.executar("UPDATE core_equipe SET pai_id=?,posicao=?,cor=?,atualizado_em=? WHERE id=?",[pai?equipes.get(pai).id:null,posicao,cor,stamp,e.id]);
    if(nome==="Fundadores"){
      for(const n of ["Fundador A (demo)","Fundador B (demo)"])await vincular(e,await ficticia(n,"Fundadores"));
      await tx.executar("UPDATE core_equipe SET sem_lider=1,lider_id=NULL WHERE id=?",[e.id]);
      continue;
    }
    let lider=e.lider_id;
    if(!lider){
      lider=nome==="Diretoria"?await conta("demo.diretoria",e):nome==="TI"?await conta("demo.gestor",e):nome==="Administração"?await conta("demo.admin",e):null;
      if(!lider)lider=await ficticia("Liderança demo · "+nome,nome);
      await vincular(e,lider);
    }
    await tx.executar("UPDATE core_equipe SET lider_id=?,sem_lider=0 WHERE id=?",[lider,e.id]);
    if(!["Diretoria","Administração","TI"].includes(nome)){
      await vincular(e,await ficticia("Membro A demo · "+nome,nome));
      await vincular(e,await ficticia("Membro B demo · "+nome,nome));
    }
  }
  await tx.executar("INSERT INTO core_configuracao(chave,valor,atualizado_em) VALUES (?,?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_em=excluded.atualizado_em",[CHAVE_ORG,"1",stamp]);
}
