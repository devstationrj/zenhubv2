import { validarAmbiente } from "../ambiente.js";
// Exclusivo para a demonstração local. Nenhuma credencial de teste no Git.
import { abrirBanco } from "./index.js";
import { migrar } from "./migracoes.js";
import { RAIZ } from "../config.js";
import * as contas from "../dominio/contas.js";
import { validarSenha } from "../dominio/senhas.js";
import { agoraParaBanco } from "../dominio/tempo.js";

const PERFIS = [
  {login:"demo.admin",nome:"Demo Administrador",equipe:"Administração",grupo:"Administracao",superusuario:true,acessos:[]},
  {login:"demo.financeiro",nome:"Demo Financeiro",equipe:"Financeiro",grupo:"Diretoria",acessos:[]},
  {login:"demo.comercial",nome:"Demo Comercial",equipe:"Comercial",grupo:"Diretoria",acessos:[]},
  {login:"demo.suporte",nome:"Demo Suporte",equipe:"Suporte técnico",grupo:"Marketing",acessos:["suporte"]},
  {login:"demo.dev",nome:"Demo Desenvolvedor",equipe:"Desenvolvimento",grupo:"Marketing",acessos:["desenvolvimento"]},
  {login:"demo.infra",nome:"Demo Infraestrutura",equipe:"Infraestrutura",grupo:"Marketing",acessos:["infraestrutura"]},
  {login:"demo.seguranca",nome:"Demo Segurança",equipe:"Segurança da informação",grupo:"Marketing",acessos:["seguranca"]},
  {login:"demo.gestor",nome:"Demo Gestor TI",equipe:"Gestão de TI",grupo:"Marketing",acessos:["gestao_ti"]}
];
const MARCA="Equipe fictícia criada pelo comando usuarios-demo.";
const BANCO="sqlite:///demo-atual.sqlite3";
validarAmbiente(process.env,null,{entrada:"demo"});
const emailDe=p=>p.login+"@example.invalid";

// Não carregar .env: exige a indicação explícita do ambiente local e do banco
// de demonstração. Nunca abre DATABASE_URL de produção, nem outro SQLite.
if(process.env.NODE_ENV==="production"||process.env.RENDER||!["true","1"].includes(String(process.env.DEBUG).toLowerCase())||
    process.env.DATABASE_URL!==BANCO||!["127.0.0.1","localhost"].includes(process.env.HOST??"127.0.0.1")){
  throw new Error("Comando bloqueado: use DEBUG=True, HOST=127.0.0.1 e DATABASE_URL="+BANCO+" em ambiente local.");
}
const senha=process.env.DEMO_PASSWORD;
if(!senha||PERFIS.some(p=>validarSenha(senha,{usuario:p.login,email:emailDe(p),nome:p.nome}).length)){
  throw new Error("Informe DEMO_PASSWORD com uma senha de teste válida (mínimo de 8 caracteres).");
}
const banco=abrirBanco(BANCO,RAIZ);
try {
  await migrar(banco);
  await banco.transacao(async tx=>{
    for(const p of PERFIS){
      const email=emailDe(p);
      const existente=await contas.buscarPorUsername(tx,p.login);
      if(existente&&existente.email!==email)throw new Error("Login em uso por conta que não é de demonstração: "+p.login);
      if(!existente&&await contas.loginEmUso(tx,p.login))throw new Error("Login em uso: "+p.login);
      const id=existente?.id??await contas.criarUsuario(tx,{username:p.login,email,senha,senhaProvisoria:false,superusuario:Boolean(p.superusuario),grupo:p.grupo});
      if(existente){
        await contas.definirSenha(tx,id,senha);
        await contas.definirAtivo(tx,id,true);
        await contas.definirGrupo(tx,id,p.grupo);
        await tx.executar("UPDATE auth_user SET is_superuser=? WHERE id=?",[Boolean(p.superusuario),id]);
        await contas.destruirSessoesDoUsuario(tx,id);
      }
      let pessoa=await tx.um("SELECT id,nome FROM core_responsavel WHERE usuario_id=?",[id]);
      if(!pessoa){
        const pessoaId=await tx.inserir("core_responsavel",{nome:p.nome,area:p.equipe,ativo:true,atualizado_em:agoraParaBanco(),usuario_id:id});
        pessoa={id:pessoaId};
      }
      const nomeEquipe="Demo — "+p.equipe;
      let equipe=await tx.um("SELECT id,descricao FROM core_equipe WHERE nome=?",[nomeEquipe]);
      if(equipe&&equipe.descricao!==MARCA)throw new Error("Equipe existente não pertence à demonstração: "+nomeEquipe);
      if(!equipe){
        const equipeId=await tx.inserir("core_equipe",{nome:nomeEquipe,cor:"cinza",descricao:MARCA,lider_id:null,sem_lider:1,pai_id:null,posicao:0,atualizado_em:agoraParaBanco()});
        equipe={id:equipeId};
      }
      await tx.executar("INSERT INTO core_equipemembro(equipe_id,pessoa_id) VALUES (?,?) ON CONFLICT(equipe_id,pessoa_id) DO NOTHING",[equipe.id,pessoa.id]);
      // Restaura a autorização esperada apenas das contas fictícias deste comando.
      await tx.executar("DELETE FROM core_ti_acesso WHERE usuario_id=?",[id]);
      for(const setor of p.acessos)await tx.executar("INSERT INTO core_ti_acesso(usuario_id,setor) VALUES (?,?)",[id,setor]);
    }
  });
  console.log("8 contas de demonstração prontas em demo-atual.sqlite3:");
  for(const p of PERFIS)console.log(p.login+" — "+p.equipe+(p.acessos.length?" (prestador autorizado)":" (sem fila operacional)"));
}finally{
  await banco.fechar();
}
