(function(root){
"use strict";
const SCOPE="https://www.googleapis.com/auth/drive.file",BASE="https://www.googleapis.com/drive/v3/files/",MAX=10*1024*1024;
const native=new Set(["application/vnd.google-apps.document","application/vnd.google-apps.presentation","application/vnd.google-apps.spreadsheet"]);
const MIME=[...native,"application/pdf"];
function route(id,mime){
 if(typeof id!=="string"||!/^[A-Za-z0-9_-]{10,180}$/.test(id))throw Error("Identificador do Drive inválido.");
 if(mime==="application/pdf")return BASE+id+"?alt=media&supportsAllDrives=true";
 if(native.has(mime))return BASE+id+"/export?mimeType=application%2Fpdf";
 throw Error("Formato não suportado. Selecione PDF, Slides, Docs ou Sheets.");
}
function pdfName(name){return (String(name||"Documento Google").replace(/[\\/:*?"<>|\x00-\x1f]/g," ").trim().replace(/\.pdf$/i,"").slice(0,150)||"Documento Google")+".pdf";}
async function readPdf(response){
 if(!response.ok){await response.body?.cancel().catch(()=>{});if(response.status===401)throw Error("Autorização Google expirada. Selecione novamente.");if(response.status===403||response.status===404)throw Error("O Google não permite acessar ou exportar este arquivo.");throw Error("Não foi possível exportar o documento do Google.");}
 if(!/^application\/pdf(?:;|$)/i.test(response.headers.get("content-type")||"")||Number(response.headers.get("content-length"))>MAX||!response.body){await response.body?.cancel().catch(()=>{});throw Error("O Google não retornou PDF válido de até 10 MiB.");}
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX){await reader.cancel();throw Error("Documento acima do limite de 10 MiB.");}chunks.push(value);}}finally{reader.releaseLock();}
 const blob=new Blob(chunks,{type:"application/pdf"}),head=new Uint8Array(await blob.slice(0,5).arrayBuffer());
 if(head.length!==5||String.fromCharCode(...head)!=="%PDF-")throw Error("O conteúdo recebido não é PDF.");
 return blob;
}
async function downloadSelected(item,token,signal,fetcher=fetch){
 const id=item?.id;if(typeof id!=="string"||!/^[A-Za-z0-9_-]{10,180}$/.test(id))throw Error("Arquivo selecionado inválido.");
 const headers={Authorization:"Bearer "+token};
 if(typeof item.resourceKey==="string"&&/^[A-Za-z0-9_-]{1,180}$/.test(item.resourceKey))headers["X-Goog-Drive-Resource-Keys"]=id+"/"+item.resourceKey;
 const options={headers,signal,credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"};
 const meta=await fetcher(BASE+id+"?fields=id,name,mimeType,size,trashed,capabilities(canDownload)&supportsAllDrives=true",options);
 if(!meta.ok)throw Error("Não foi possível verificar o arquivo selecionado. Autorize novamente.");
 const file=await meta.json();if(file.id!==id||file.trashed||file.capabilities?.canDownload!==true)throw Error("O arquivo não permite exportação ou download.");
 const url=route(id,file.mimeType);
 if(file.mimeType==="application/pdf"&&Number(file.size)>MAX)throw Error("PDF acima do limite de 10 MiB.");
 const pdf=await readPdf(await fetcher(url,options));
 return new File([pdf],pdfName(file.name),{type:"application/pdf"});
}
function loadScript(url){
 return new Promise((resolve,reject)=>{
  const el=document.createElement("script");let settled=false;
  const finish=error=>{if(settled)return;settled=true;clearTimeout(timer);el.onload=el.onerror=null;if(error){el.remove();reject(error);}else resolve();};
  const timer=setTimeout(()=>finish(Error("Tempo limite ao carregar Google.")),15000);
  el.src=url;el.async=true;el.onload=()=>finish();el.onerror=()=>finish(Error("Não foi possível carregar a biblioteca Google."));document.head.append(el);
 });
}
function create(config){
 let prepared=null,isReady=false,current=null;
 function prepare(){
  if(prepared)return prepared;
  prepared=(async()=>{
   if(!root.google?.accounts?.oauth2)await loadScript("https://accounts.google.com/gsi/client");
   if(!root.gapi)await loadScript("https://apis.google.com/js/api.js");
   if(!root.google?.picker)await new Promise((resolve,reject)=>root.gapi.load("picker",{callback:resolve,onerror:()=>reject(Error("Google Picker indisponível.")),timeout:15000,ontimeout:()=>reject(Error("Tempo limite do Google Picker."))}));
   if(!root.google?.accounts?.oauth2||!root.google?.picker)throw Error("Biblioteca do Google incompleta.");
   isReady=true;
  })().catch(e=>{prepared=null;isReady=false;throw e;});
  return prepared;
 }
 function cancel(){current?.finish(null);}
 function choose(){
  if(!isReady||current)return Promise.reject(Error("Seletor indisponível ou já aberto."));
  return new Promise((resolve,reject)=>{
   let picker=null,token=null,finished=false,processing=false,client=null;const controller=new AbortController();
   const finish=(value,error)=>{if(finished)return;finished=true;clearTimeout(timer);controller.abort();token=null;client=null;try{picker?.setVisible(false);}catch{}picker=null;current=null;if(error)reject(error);else resolve(value);};
   const timer=setTimeout(()=>finish(null,Error("Tempo limite da seleção Google.")),180000);current={finish};
   const fail=message=>finish(null,Error(message));
   try{
    const google=root.google;
    client=google.accounts.oauth2.initTokenClient({client_id:config.clientId,scope:SCOPE,include_granted_scopes:false,
      error_callback:()=>fail("Autorização Google cancelada ou bloqueada pelo navegador."),
      callback:response=>{
       if(finished)return;
       if(response.error||!response.access_token||!google.accounts.oauth2.hasGrantedAllScopes(response,SCOPE)){fail("A autorização solicitada não foi concedida.");return;}
       token=response.access_token;
       try{
        const view=new google.picker.DocsView(google.picker.ViewId.DOCS).setMimeTypes(MIME.join(","));
        picker=new google.picker.PickerBuilder().addView(view).setAppId(config.appId).setDeveloperKey(config.apiKey).setOAuthToken(token).setOrigin(root.location.origin).setCallback(async data=>{
         if(finished||processing)return;
         if(data.action===google.picker.Action.CANCEL){finish(null);return;}
         if(data.action!==google.picker.Action.PICKED)return;
         const doc=data.docs?.[0];if(!doc){fail("Nenhum arquivo selecionado.");return;}processing=true;
         try{picker.setVisible(false);const file=await downloadSelected({id:doc.id,resourceKey:doc.resourceKey},token,controller.signal);finish(file);}catch(e){if(!finished)fail(e.message||"Falha ao importar documento.");}
        }).build();picker.setVisible(true);
       }catch{fail("Não foi possível abrir o seletor Google. Verifique a configuração.");}
      }
    });client.requestAccessToken({prompt:"consent"});
   }catch{fail("Não foi possível iniciar a autorização Google.");}
  });
 }
 return {prepare,ready:()=>isReady,choose,cancel};
}
root.ZenMeetGooglePicker={create,route,pdfName,readPdf,downloadSelected};
})(window);
