/* Presenter drawers: explicit DOM, preview invalidation and sizing dependencies. */
(function(){
"use strict";
function create({root,invalidate,scheduleFit}){
 const $=s=>root.querySelector(s);
const presenterPanels={import:"[data-studio-import]",library:"[data-present-library]",notes:"[data-present-notes]"};
function syncPresenterPanels(){for(const [k,sel] of Object.entries(presenterPanels)){const panel=$(sel),open=!!panel&&!panel.hidden;const trigger=k==="import"?$("[data-import-toggle]"):k==="library"?$("[data-present-library-toggle][aria-controls]"):$("[data-present-notes-toggle]");trigger?.setAttribute("aria-expanded",String(open));if(k==="library")trigger?.setAttribute("aria-pressed",String(open));}}
function setPresenterPanel(which,{focus=false}={}){for(const [key,sel] of Object.entries(presenterPanels)){const panel=$(sel);if(panel)panel.hidden=key!==which;}invalidate();syncPresenterPanels();scheduleFit();if(focus&&which){const panel=$(presenterPanels[which]);panel?.querySelector("header button")?.focus();}}
function presenterReturnFocus(which){const trigger=which==="import"?$("[data-import-toggle]"):which==="library"?$("[data-present-library-toggle][aria-controls]"):$(".studio-options>summary");trigger?.focus();}
function fecharImportacao(focus=false){const panel=$("[data-studio-import]");if(panel&&!panel.hidden){const hadFocus=panel.contains(root.ownerDocument.activeElement);panel.hidden=true;syncPresenterPanels();scheduleFit();if(focus===true||hadFocus)presenterReturnFocus("import");}}
function abrirImportacao(){const panel=$("[data-studio-import]");if(!panel)return;setPresenterPanel("import",{focus:true});const d=$("[data-present-import]");d.hidden=false;d.open=true;$("[data-text-import]").hidden=false;}

 return Object.freeze({presenterPanels,syncPresenterPanels,setPresenterPanel,presenterReturnFocus,fecharImportacao,abrirImportacao});
}
window.ZenMeetPresenterPanels=Object.freeze({create});
})();
