// Exclusivo para a demonstração local. Nenhuma credencial de teste no Git.
import { abrirBanco } from "./index.js";
import { migrar } from "./migracoes.js";
import { RAIZ } from "../config.js";
import * as contas from "../dominio/contas.js";
import { validarSenha } from "../dominio/senhas.js";
import { agoraParaBanco } from "../dominio/tempo.js";
import { SETORES } from "../dominio/corporativo.js";
import { organizarDemo, CHAVE_ORG } from "./hierarquia-demo.js";

const PERFIS = [
  {login:"demo.admin",nome:"Demo Administrador",equipe:"Administração",grupo:"Administracao",papel:"administracao",superusuario:true,acessos:[]},
  ...SETORES.map(s=>({login:"demo."+s.id,nome:"Demo "+s.nome,equipe:s.nome,setor:s.id,papel:"colaborador",grupo:"Marketing",acessos:s.id==="ti"?["suporte"]:[]})),
  {login:"demo.diretoria",nome:"Demo Diretoria",equipe:"Diretoria",papel:"diretoria",grupo:"Administracao",superusuario:true,acessos:[]},
  {login:"demo.dev",nome:"Demo Desenvolvimento",equipe:"TI",setor:"ti",papel:"desenvolvimento",grupo:"Administracao",superusuario:true,acessos:["desenvolvimento"]},
  {login:"demo.suporte",nome:"Demo Suporte",equipe:"TI",setor:"ti",papel:"colaborador",grupo:"Marketing",acessos:["suporte"]},
  {login:"demo.infra",nome:"Demo Infraestrutura",equipe:"TI",setor:"ti",papel:"colaborador",grupo:"Marketing",acessos:["infraestrutura"]},
  {login:"demo.seguranca",nome:"Demo Segurança",equipe:"TI",setor:"ti",papel:"colaborador",grupo:"Marketing",acessos:["seguranca"]},
  {login:"demo.gestor",nome:"Demo Gestor TI",equipe:"TI",setor:"ti",papel:"gestor",grupo:"Marketing",acessos:["gestao_ti"]}
];
const MARCA="Equipe fictícia criada pelo comando usuarios-demo.";
const BANCO="sqlite:///demo-corporativa.sqlite3";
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
      await tx.executar("INSERT INTO core_corp_perfil(usuario_id,setor,papel) VALUES (?,?,?) ON CONFLICT(usuario_id) DO UPDATE SET setor=excluded.setor,papel=excluded.papel",[id,p.setor??null,p.papel]);
      // Restaura a autorização esperada apenas das contas fictícias deste comando.
      await tx.executar("DELETE FROM core_ti_acesso WHERE usuario_id=?",[id]);
      for(const setor of p.acessos)await tx.executar("INSERT INTO core_ti_acesso(usuario_id,setor) VALUES (?,?)",[id,setor]);
    }
    if(!await tx.um("SELECT chave FROM core_configuracao WHERE chave=?",[CHAVE_ORG]))await organizarDemo(tx);
    // Registros sintéticos de trabalho, sem carteira, CRM, dados de segurados ou SGA.
    const data=d=>new Date(Date.now()+d*86400000).toISOString();
    const hoje=d=>data(d).slice(0,10);
    const exemplos=[
      ["sucesso","Retorno interno","Revisar retorno de pendência interna"],
      ["marketing","Peças e materiais","Preparar material de apoio às equipes"],
      ["financeiro","Conferência","Conferir solicitação administrativa"],
      ["comercial","Treinamento","Organizar treinamento de consultores"],
      ["cadastro","Correção","Revisar procedimento de correção cadastral"],
      ["cac","Procedimento","Atualizar orientação aos consultores"],
      ["sinistro","Pendência interna","Conferir pendência de documentação"],
      ["faturas","Verificação de cobrança","Alinhar procedimento de verificação"],
      ["rastreamento","Equipamento","Conferir pedido interno de equipamento"],
      ["ti","Teste e manutenção","Validar melhoria do ambiente de testes"]
    ];
    const origem=["faturas","comercial","sinistro","cac","cac","comercial","financeiro","sucesso","cadastro","marketing"];
    for(let i=0;i<exemplos.length;i++){
      const [destino,categoria,titulo]=exemplos[i];
      const responsavel=(await contas.buscarPorUsername(tx,"demo."+destino)).id;
      for(let j=0;j<5;j++){
        const chave="corp-"+destino+"-"+j;
        if(await tx.um("SELECT id FROM core_corp_demanda WHERE demo_chave=?",[chave]))continue;
        const de=j===0||j===3?origem[i]:destino;
        const autor=(await contas.buscarPorUsername(tx,"demo."+de)).id;
        const estado=["recebida","execucao","dependencia","concluida","concluida"][j];
        const criado=data(-12+j),concluido=estado==="concluida"?data(-2-j):null;
        const id=await tx.inserir("core_corp_demanda",{demo_chave:chave,origem:de,destino,autor_id:autor,responsavel_id:j?responsavel:null,titulo:titulo+" — exemplo "+(j+1),descricao:"Registro fictício para homologação do trabalho interno. Não contém dados de clientes ou transações reais.",categoria,prioridade:j===0?"alta":"normal",estado,prazo:j===2?null:hoje(j===1?-2:j===3?-8:j===4?-1:4),criado_em:criado,atualizado_em:concluido??criado,concluido_em:concluido,devolucoes:j===4?1:0});
        await tx.inserir("core_corp_evento",{demanda_id:id,autor_id:autor,tipo:"criacao",mensagem:"Demanda fictícia registrada.",criado_em:criado});
        if(j)await tx.inserir("core_corp_evento",{demanda_id:id,autor_id:responsavel,tipo:"estado",mensagem:"Estado inicial de demonstração: "+estado,criado_em:concluido??criado});
      }
    }
    const chat=await tx.um("SELECT chave FROM core_configuracao WHERE chave=?",["aba_chat_visivel"]);
    if(!chat)await tx.inserir("core_configuracao",{chave:"aba_chat_visivel",valor:"1",atualizado_em:agoraParaBanco()},{retorno:null});
  });
  console.log(PERFIS.length+" contas e 50 exemplos setoriais preparados em demo-corporativa.sqlite3:");
  for(const p of PERFIS)console.log(p.login+" — "+p.equipe+(p.acessos.length?" (prestador autorizado)":" (sem fila operacional)"));
}finally{
  await banco.fechar();
}
