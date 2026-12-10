import test from "node:test";
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import { exportarInsights } from "../backend/dominio/insights-exportacao.js";
const dados={k:{abertas:2,prazo:95,mediana:1.5},chamados:{escopo:"=1+1",total:4,tempos:{resposta:{media:1.5},solucao:{percentual:90}},qualidade:{csat:null},estados:[],tipos:[],prioridades:[],categorias:[{nome:"\t=1+1",total:2}],filas:[],painel:{setores:[],filas:[],serie:[],notas:[]}},paines:[],setor:"Financeiro & TI",inicio:"2026-12-01",fim:"2026-12-31",gerado:"2026-12-10T00:00:00Z"};
test("CSV possui BOM, colunas fixas, números, valores ausentes e proteção de fórmulas",()=>{
 const csv=exportarInsights("csv",dados).toString("utf8");
 assert.equal(csv.charCodeAt(0),0xfeff);assert.match(csv,/"'=1\+1"/);assert.match(csv,/"'\t=1\+1"/);
 assert.match(csv,/"Mediana de resolução";1,5;/);assert.match(csv,/"CSAT";"";"%"/);
 assert.ok(csv.endsWith("\r\n"));
});
test("XLSX tem pacote ZIP íntegro, oito folhas, células numéricas e texto sem fórmula",()=>{
 const x=exportarInsights("xlsx",dados),files=new Map();let offset=0;
 while(x.readUInt32LE(offset)===0x04034b50){
  const crc=x.readUInt32LE(offset+14),size=x.readUInt32LE(offset+18),len=x.readUInt16LE(offset+26),extra=x.readUInt16LE(offset+28);
  const nome=x.subarray(offset+30,offset+30+len).toString(),start=offset+30+len+extra,body=x.subarray(start,start+size);
  assert.equal(crc32(body),crc);files.set(nome,body.toString());offset=start+size;
 }
 assert.equal(x.readUInt32LE(offset),0x02014b50);assert.equal(x.readUInt32LE(x.length-22),0x06054b50);assert.equal(x.readUInt32LE(x.length-6),offset);
 assert.equal(files.size,13);assert.match(files.get("xl/workbook.xml"),/Demandas por setor/);assert.match(files.get("xl/worksheets/sheet1.xml"),/Financeiro &amp; TI/);assert.match(files.get("xl/worksheets/sheet2.xml"),/<v>1.5<\/v>/);assert.match(files.get("xl/worksheets/sheet1.xml"),/t="inlineStr"[^>]*><is><t xml:space="preserve">=1\+1/);
 assert.ok([...files.values()].every(v=>!/<f(?:>|\s)/.test(v)));
});
