import {execFileSync} from "node:child_process";
import {mkdir,copyFile,cp} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
const npm=process.env.npm_execpath;
if(!npm)throw Error("Execute via npm run preparar:apresentacoes");
execFileSync(process.execPath,[npm,"install","--prefix","infra/presentations","--omit=dev","--omit=optional","--ignore-scripts","--no-audit","--no-fund","--package-lock=true"],{cwd:root,stdio:"inherit"});
const src=root+"infra/presentations/node_modules/",dest=root+"frontend/static/vendor/meet-presentations/";
await mkdir(dest,{recursive:true});
for(const [a,b] of [["pdfjs-dist/build/pdf.mjs","pdf.mjs"],["pdfjs-dist/build/pdf.worker.mjs","pdf.worker.mjs"],["jszip/dist/jszip.min.js","jszip.min.js"]])await copyFile(src+a,dest+b);
for(const dir of ["cmaps","standard_fonts","wasm"])await cp(src+"pdfjs-dist/"+dir,dest+dir,{recursive:true});

if(process.env.RENDER==="true"&&process.env.ZEN_HOMOLOGACAO==="1"){
 try{execFileSync(process.execPath,["scripts/auditar-dependencias.mjs","--report-only"],{cwd:root,stdio:"inherit",timeout:45000});}
 catch{console.warn("[audit-deps] auditoria inconclusiva; execução de relatório não bloqueia homologação");}
}
