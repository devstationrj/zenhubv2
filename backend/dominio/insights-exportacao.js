import { crc32 } from "node:zlib";

// Relatório exclusivamente agregado. Não recebe registros individuais.
function planilhas({k,chamados:c,paines,alertasDemandas=[],inicio,fim,setor,gerado}){
  const linhas=[["Indicador","Valor","Unidade"]];
  const incluir=(nome,valor,unidade="")=>linhas.push([nome,valor??null,unidade]);
  const resumo=(dados)=>[
    ["Abertas",dados.abertas,"demandas"],["Entregas no período",dados.entregas,"demandas"],["Vencidas",dados.vencidas,"demandas"],["Sem prazo",dados.semPrazo,"demandas"],["Vencem em até 3 dias",dados.aVencer,"demandas"],["Aprovações pendentes",dados.aprovacaoPendente,"demandas"],["Cumprimento de prazo",dados.prazo,"%"],["Mediana de resolução",dados.mediana,"dias"],["Retrabalho",dados.retrabalho,"%"],["Dependências ativas",dados.dependencias,"demandas"]
  ];
  for(const [nome,valor,unidade] of [["Chamados registrados",c.total,"chamados"],["Chamados ativos",c.ativos,"chamados"],["Fechados",c.fechados,"chamados"],["Aguardando fechamento",c.resolvidos,"chamados"],["Cancelados",c.cancelados,"chamados"],["Aguardando usuário",c.tempos.aguardando,"chamados"]])incluir(nome,valor,unidade);
  for(const [nome,v] of [["Primeiro atendimento",c.tempos.resposta],["Solução",c.tempos.solucao]]){
    incluir(nome+" · média",v.media,"horas");incluir(nome+" · no prazo",v.percentual,"%");incluir(nome+" · amostra de tempo",v.amostra);incluir(nome+" · avaliados com prazo",v.avaliados);incluir(nome+" · no prazo (quantidade)",v.noPrazo);incluir(nome+" · ativos vencidos",v.vencidos);
  }
  for(const [nome,valor,unidade] of [["CSAT",c.qualidade.csat,"%"],["Nota média",c.qualidade.notaMedia,"/5"],["Adesão",c.qualidade.adesao,"%"],["Avaliações válidas",c.qualidade.avaliados,""],["Taxa de reabertura",c.qualidade.taxaReabertura,"%"],["Chamados reabertos",c.qualidade.reabertos,""],["Eventos de reabertura",c.qualidade.reaberturas,""],["Base de reabertura",c.qualidade.baseReabertura,""],["Incidentes vinculados",c.qualidade.vinculados,""],["Incidentes registrados",c.qualidade.incidentes,""]])incluir(nome,valor,unidade);
  const grupos=[["Grupo","Categoria","Total"]];
  for(const s of [...(c.alertas?.sinais??[]),...alertasDemandas])grupos.push(["Alerta · "+s.nivel,s.titulo,s.total]);
  for(const f of c.alertas?.gargalos??[]){grupos.push(["Fila · ativos",f.nome,f.ativos]);grupos.push(["Fila · com atraso",f.nome,f.vencidos]);}
  for(const f of c.alertas?.concentracoes??[])grupos.push(["Incidentes · últimos 7 dias",f.nome,f.total]);
  for(const [nome,itens] of [["Estados",c.estados],["Tipos",c.tipos],["Prioridades",c.prioridades],["Categorias",c.categorias],["Filas",c.filas]])for(const v of itens)grupos.push([nome,v.nome,v.total]);
  const comparativos=[["Grupo","Área","Total","Ativos","Fechados","SLA solução (%)","CSAT (%)"]];
  for(const [nome,itens] of [["Setor solicitante",c.painel.setores],["Fila responsável",c.painel.filas]])for(const v of itens)comparativos.push([nome,v.nome,v.total,v.ativos,v.fechados,v.sla,v.csat]);
  const setores=[["Setor","Indicador","Valor","Unidade"]];
  for(const p of paines)for(const linha of resumo(p))setores.push([p.nome,...linha]);
  return [
    ["Contexto",[["Campo","Valor"],["Gerado (UTC)",gerado],["Setor de demandas / filtro explícito",setor],["Escopo chamados",c.escopo],["Início",inicio||"Sem limite"],["Fim",fim||"Sem limite"],["Chamados","Criação no período UTC, estado atual; setor do solicitante atual."],["Demandas","Abertas e pendências: fotografia atual. Entregas e prazo: conclusão no período. Retrabalho: criação no período."],["SLA","Horas corridas, metas internas atuais. Sem amostra = célula vazia."],["Reaberturas","Histórico estruturado desde implantação da medição."],["Série mensal","Últimos 12 meses com registros no recorte."]]],
    ["Demandas",[["Indicador","Valor","Unidade"],...resumo(k)]],
    ["Chamados",linhas],["Distribuições",grupos],["Volume mensal",[["Mês","Total"],...c.painel.serie.map(v=>[v.mes,v.total])]],["Avaliações",[["Nota","Total"],...c.painel.notas.map(v=>[v.nota,v.total])]],["Comparativos",comparativos],["Demandas por setor",setores]
  ];
}
// Excel interpreta textos iniciados por certos caracteres como fórmulas em CSV.
function campoCsv(v){
  if(v==null)return '""';
  if(typeof v==="number"&&Number.isFinite(v))return String(v).replace(".",",");
  let s=String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"");
  if(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
function csv(tabelas){
  // Um CSV tabular único, com colunas estáveis e seção explícita.
  return Buffer.from("\uFEFF"+[["Seção","Campo 1","Campo 2","Campo 3","Campo 4","Campo 5","Campo 6","Campo 7"],...tabelas.flatMap(([nome,rows])=>rows.map(row=>[nome,...row]))].map(row=>Array.from({length:8},(_,i)=>campoCsv(row[i])).join(";")).join("\r\n")+"\r\n","utf8");
}
const xml=v=>String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns="http://schemas.openxmlformats.org/spreadsheetml/2006/main",rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships",pkg="http://schemas.openxmlformats.org/package/2006/relationships";
function sheet(rows){
  const largura= Math.max(...rows.map(r=>r.length));
  return head+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+Array.from({length:largura},(_,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+(i===0?40:i===1?35:20)+'" customWidth="1"/>').join("")+'</cols><sheetData>'+rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>{
    if(v==null)return "";
    const ref=String.fromCharCode(65+j)+(i+1),style=i===0?' s="1"':"";
    return typeof v==="number"&&Number.isFinite(v)?'<c r="'+ref+'"'+style+'><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"'+style+'><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
  }).join("")+'</row>').join("")+'</sheetData></worksheet>';
}
// ZIP armazenado (sem compressão), somente pequenos documentos agregados.
// CRC e diretório central válidos; sem dependências adicionais no runtime.
function zip(entries){
  const local=[],central=[];let offset=0,tamanhoCentral=0;
  for(const [nome,conteudo] of entries){
    const n=Buffer.from(nome),v=Buffer.from(conteudo),crc=crc32(v);
    const l=Buffer.alloc(30);l.writeUInt32LE(0x04034b50,0);l.writeUInt16LE(20,4);l.writeUInt16LE(0x800,6);l.writeUInt16LE(33,12);l.writeUInt32LE(crc,14);l.writeUInt32LE(v.length,18);l.writeUInt32LE(v.length,22);l.writeUInt16LE(n.length,26);
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(v.length,20);c.writeUInt32LE(v.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
    local.push(l,n,v);central.push(c,n);offset+=l.length+n.length+v.length;tamanhoCentral+=c.length+n.length;
  }
  const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(tamanhoCentral,12);e.writeUInt32LE(offset,16);
  return Buffer.concat([...local,...central,e]);
}
function xlsx(tabelas){
  const folhas=tabelas.map(([nome,rows],i)=>({nome,rows,id:i+1}));
  const ct="http://schemas.openxmlformats.org/package/2006/content-types";
  const entries=[
    ["[Content_Types].xml",head+'<Types xmlns="'+ct+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+folhas.map(f=>'<Override PartName="/xl/worksheets/sheet'+f.id+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("")+'</Types>'],
    ["_rels/.rels",head+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ["xl/workbook.xml",head+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+folhas.map(f=>'<sheet name="'+xml(f.nome)+'" sheetId="'+f.id+'" r:id="rId'+f.id+'"/>').join("")+'</sheets></workbook>'],
    ["xl/_rels/workbook.xml.rels",head+'<Relationships xmlns="'+pkg+'">'+folhas.map(f=>'<Relationship Id="rId'+f.id+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+f.id+'.xml"/>').join("")+'<Relationship Id="rIdStyles" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>'],
    ["xl/styles.xml",head+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF203B35"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ...folhas.map(f=>["xl/worksheets/sheet"+f.id+".xml",sheet(f.rows)])
  ];
  return zip(entries);
}
export function exportarInsights(formato,dados){
  const tabelas=planilhas(dados);
  if(formato==="csv")return csv(tabelas);
  if(formato==="xlsx")return xlsx(tabelas);
  throw new Error("Formato inválido.");
}
