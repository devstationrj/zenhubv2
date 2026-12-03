import {DatabaseSync,backup} from "node:sqlite";
import {realpath,mkdir,open,rm,chmod,lstat} from "node:fs/promises";
import path from "node:path";
const [src,out]=process.argv.slice(2);
if(!src||!out||process.argv.length!==4)throw Error("Uso: npm run meet:backup:sqlite -- origem.sqlite3 /pasta-nova");
const source=await realpath(src);if(!(await lstat(source)).isFile())throw Error("Origem inválida.");
const dir=path.resolve(out);await mkdir(dir,{mode:0o700});
const dest=path.join(dir,"snapshot.sqlite3");
let db,check;
try{
 const reserved=await open(dest,"wx",0o600);await reserved.close();
 db=new DatabaseSync(source,{readOnly:true});await backup(db,dest);db.close();db=null;
 await chmod(dest,0o600);
 check=new DatabaseSync(dest,{readOnly:true});
 const result=check.prepare("PRAGMA quick_check").all();if(result.length!==1||Object.values(result[0])[0]!=="ok")throw Error("Backup não passou quick_check.");
 check.close();check=null;console.log("Snapshot SQLite verificado estruturalmente. Proteja o diretório e faça teste de restauração isolado.");
}catch(e){db?.close();check?.close();await rm(dest,{force:true});throw e;}
