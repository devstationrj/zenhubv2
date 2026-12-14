// Subconjunto Markdown: toda entrada é escapada, só links HTTP(S), sem HTML cru.
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function linkSeguro(s){if(/^\/conhecimento\/[1-9]\d{0,9}\/$/.test(s))return s;try{const u=new URL(s);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
function inline(s){
 const re=/(\x60[^\x60\n]+\x60|\[[^\[\]\n]+\]\([^\s()]+\)|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|_[^_\n]+_|~~[^~\n]+~~)/g;
 let out="",last=0;
 for(const m of s.matchAll(re)){
  out+=esc(s.slice(last,m.index));const t=m[0];
  if(t[0]==="\x60")out+="<code>"+esc(t.slice(1,-1))+"</code>";
  else if(t[0]==="["){const p=t.lastIndexOf("]("),u=linkSeguro(t.slice(p+2,-1));out+=u?'<a href="'+esc(u)+'" rel="noopener noreferrer">'+esc(t.slice(1,p))+"</a>":esc(t);}
  else{const strong=t.startsWith("**")||t.startsWith("__"),strike=t.startsWith("~~"),tag=strong?"strong":strike?"del":"em",n=strong||strike?2:1;out+="<"+tag+">"+esc(t.slice(n,-n))+"</"+tag+">";}
  last=m.index+t.length;
 }
 return out+esc(s.slice(last));
}
const cells=s=>s.trim().replace(/^\||\|$/g,"").split("|").map(v=>v.trim());
const sep=s=>s&&s.includes("|")&&cells(s).every(v=>/^:?-{3,}:?$/.test(v));
const fence=s=>/^\s*\x60{3,}/.test(s);
const marker=s=>/^ {0,3}([-+*]|\d+[.)])\s+(.+)$/.exec(s);
const heading=s=>/^ {0,3}(#{1,6})\s+(.+)$/.exec(s);
const hr=s=>/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(s);
const quote=s=>/^ {0,3}>\s?(.*)$/.exec(s);
export function renderWikiMarkdown(value,{indice=null}={}){
 const lines=String(value??"").slice(0,30000).replace(/\r\n?/g,"\n").split("\n"),out=[];
 let i=0;
 const tableAt=j=>lines[j]?.includes("|")&&sep(lines[j+1])&&cells(lines[j]).length===cells(lines[j+1]).length;
 const special=j=>!lines[j]?.trim()||fence(lines[j])||heading(lines[j])||hr(lines[j])||quote(lines[j])||marker(lines[j])||tableAt(j);
 while(i<lines.length){
  const s=lines[i];if(!s.trim()){i++;continue;}
  if(fence(s)){const code=[];i++;while(i<lines.length&&!/^\s*\x60{3,}\s*$/.test(lines[i]))code.push(lines[i++]);if(i<lines.length)i++;out.push('<pre tabindex="0" role="region" aria-label="Bloco de código com rolagem"><code>'+esc(code.join("\n"))+"</code></pre>");continue;}
  const h=heading(s);if(h){const level=h[1].length,id=indice?"wiki-secao-"+(indice.length+1):null;if(indice)indice.push({id,nivel:level,titulo:h[2]});out.push("<h"+level+(id?' id="'+id+'"':"")+">"+inline(h[2])+"</h"+level+">");i++;continue;}
  if(hr(s)){out.push("<hr>");i++;continue;}
  if(tableAt(i)){const head=cells(s);i+=2;const rows=[];while(i<lines.length&&lines[i].includes("|")&&lines[i].trim()&&cells(lines[i]).length===head.length)rows.push(cells(lines[i++]));
   out.push('<div class="wiki-table-scroll" role="region" aria-label="Tabela do artigo com rolagem horizontal" tabindex="0"><table><thead><tr>'+head.map(v=>'<th scope="col">'+inline(v)+"</th>").join("")+"</tr></thead><tbody>"+rows.map(row=>"<tr>"+row.map(v=>"<td>"+inline(v)+"</td>").join("")+"</tr>").join("")+"</tbody></table></div>");continue;}
  if(quote(s)){const q=[];while(i<lines.length&&quote(lines[i]))q.push(inline(quote(lines[i++])[1]));out.push("<blockquote>"+q.join("<br>")+"</blockquote>");continue;}
  const m=marker(s);if(m){const ordered=/^\d/.test(m[1]),tag=ordered?"ol":"ul",items=[];while(i<lines.length){const n=marker(lines[i]);if(!n||/^\d/.test(n[1])!==ordered)break;const task=/^\[([ xX])\]\s+(.*)$/.exec(n[2]);items.push("<li>"+(task?(task[1]===" "?"☐ ":"☑ ")+inline(task[2]):inline(n[2]))+"</li>");i++;}out.push("<"+tag+">"+items.join("")+"</"+tag+">");continue;}
  const paragraph=[inline(s)];i++;while(i<lines.length&&!special(i))paragraph.push(inline(lines[i++]));out.push("<p>"+paragraph.join("<br>")+"</p>");
 }
 return out.join("\n");
}
