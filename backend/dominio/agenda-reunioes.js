// Projeção de uma única reunião nas agendas pessoais e setoriais.
export async function guardarReuniao(tx,{id,titulo,host,inicio,fim,limite,ids,ampliavel=false}){
  await tx.executar("INSERT INTO core_meet_agenda(id,titulo,host_id,inicio,fim,limite,encerrada) VALUES (?,?,?,?,?,?,0)",[id,titulo,host,inicio,fim,limite]);
  if(ampliavel)await tx.executar("INSERT INTO core_meet_ampliavel(reuniao_id) VALUES (?)",[id]);
  for(const uid of ids)await tx.executar("INSERT INTO core_meet_convite(reuniao_id,usuario_id) VALUES (?,?)",[id,uid]);
  await tx.executar("INSERT INTO core_meet_equipe(reuniao_id,equipe_id) SELECT DISTINCT c.reuniao_id,m.equipe_id FROM core_meet_convite c JOIN core_responsavel r ON r.usuario_id=c.usuario_id JOIN core_equipemembro m ON m.pessoa_id=r.id WHERE c.reuniao_id=?",[id]);
}
export async function reunioesEntre(banco,inicio,fim,alcance){
  if(!alcance?.conta)return [];
  const conta=alcance.conta,pessoa=alcance.pessoa||0,modo=alcance.modo||"conjunta",selecionadas=alcance.equipes||[];
  const inicial=Date.parse(inicio+"T00:00:00-03:00"),final=Date.parse(fim+"T00:00:00-03:00")+86400000;
  const convite="EXISTS (SELECT 1 FROM core_meet_convite c WHERE c.reuniao_id=a.id AND c.usuario_id=?)";
  const equipe=alcance.todasAsEquipes?"EXISTS (SELECT 1 FROM core_meet_equipe e WHERE e.reuniao_id=a.id)":"EXISTS (SELECT 1 FROM core_meet_equipe e JOIN core_equipemembro m ON m.equipe_id=e.equipe_id WHERE e.reuniao_id=a.id AND m.pessoa_id=?)";
  let filtro=modo==="pessoal"?"(a.host_id=? OR ("+convite+" AND EXISTS (SELECT 1 FROM core_meet_confirmacao cf WHERE cf.reuniao_id=a.id AND cf.usuario_id=? AND cf.estado='aceito')))":"("+convite+" OR "+equipe+")";
  const args=modo==="pessoal"?[conta,conta,conta]:[conta,...(alcance.todasAsEquipes?[]:[pessoa])];
  if(modo==="equipe"||modo==="conjunta"&&selecionadas.length){
    if(!selecionadas.length)return [];
    filtro+=" AND EXISTS (SELECT 1 FROM core_meet_equipe e WHERE e.reuniao_id=a.id AND e.equipe_id IN ("+selecionadas.map(()=>"?").join(",")+"))";args.push(...selecionadas);
  }
  const pessoas=alcance.colaboradores||[];
  if(modo==="conjunta"&&pessoas.length){filtro+=" AND EXISTS (SELECT 1 FROM core_meet_convite c WHERE c.reuniao_id=a.id AND c.usuario_id IN ("+pessoas.map(()=>"?").join(",")+"))";args.push(...pessoas);}
  const rows=await banco.consultar("SELECT a.*, CASE WHEN "+convite+" THEN 1 ELSE 0 END AS convidado FROM core_meet_agenda a WHERE a.oculta_agenda=0 AND a.inicio>=? AND a.inicio<? AND "+filtro+" ORDER BY a.inicio",[conta,inicial,final,...args]);
  const local=ms=>new Date(Number(ms)-10800000).toISOString();
  return rows.map(a=>{
    const inicio=local(a.inicio),fim=local(a.fim),convidado=Number(a.convidado)===1||Number(a.host_id)===Number(conta),encerrada=Number(a.encerrada)===1;
    return {id:"reuniao-"+a.id,reuniao:true,reuniao_agenda_href:Number(a.host_id)===Number(conta)?"/agenda/reuniao/"+a.id+"/gerenciar/":null,reuniao_href:convidado&&!encerrada&&Number(a.fim)>Date.now()?"/chat/reunioes/"+a.id+"/":null,titulo:(encerrada?"Encerrada · ":"")+(convidado?a.titulo:"Reunião interna · equipe ocupada"),data:inicio.slice(0,10),hora:inicio.slice(11,16),tipo:"reuniao",tipo_rotulo:"Reunião",canal:"",canal_rotulo:"",visibilidade:"reuniao",observacoes:"Até "+fim.slice(11,16)+" (Brasília)",imagem:"",anexos:0,responsavel:"",equipes_compartilhadas:[],encerrada};
  });
}
