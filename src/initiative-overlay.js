import OBR from "@owlbear-rodeo/sdk";
import "./initiative-overlay.css";

const NS = "com.mundodecultivo.sheet";
const KEY = `${NS}/initiative-state`;
const POPOVER_ID = `${NS}/initiative-window`;
const PROMPT_ID = `${NS}/initiative-prompt`;
const IS_TRACKER_WINDOW = window.location.pathname.endsWith("initiative-window.html");
const root = document.querySelector("#initiative-ui");
const notices = document.querySelector("#initiative-notifications");
const empty = () => ({ open:false, visible:false, phase:"setup", entries:[], round:1, turn:0, candidates:[] });
let state = empty(), gm = false, playerId = "";
let trackerPopoverOpen = false;
const pendingPrompts=new Map();

function clean(value) {
  return { ...empty(), ...(value && typeof value === "object" ? value : {}),
    entries:Array.isArray(value?.entries)?value.entries:[], candidates:Array.isArray(value?.candidates)?value.candidates:[] };
}
function esc(value="") { return String(value).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function entryFor(candidate) { return { ...candidate, dice:1, modifier:0, result:null, requestId:"" }; }
function metadataState(meta) { return clean(meta?.[KEY]); }
async function save() { await OBR.room.setMetadata({ [KEY]:state }); await OBR.broadcast.sendMessage(`${NS}/initiative-state`,state,{destination:"ALL"}); render(); }
async function syncTrackerPopover() {
  if (IS_TRACKER_WINDOW) return;
  const shouldOpen=state.open&&(gm||state.visible);
  if(shouldOpen&&!trackerPopoverOpen){
    try{await OBR.popover.open({id:POPOVER_ID,url:"/initiative-window.html",width:1200,height:300,anchorReference:"POSITION",anchorPosition:{left:window.innerWidth/2,top:8},anchorOrigin:{horizontal:"CENTER",vertical:"TOP"},transformOrigin:{horizontal:"CENTER",vertical:"TOP"},hidePaper:true,disableClickAway:true,marginThreshold:8});trackerPopoverOpen=true;}
    catch(error){console.error("Não foi possível abrir o battle tracker",error);}
  }else if(!shouldOpen&&trackerPopoverOpen){try{await OBR.popover.close(POPOVER_ID);}catch{}trackerPopoverOpen=false;}
}
function visibleEntries() { return state.entries.map((entry,index)=>({entry,index})).filter(({entry})=>gm||!entry.independent||entry.publicResult); }
function render() {
  if (!root) return;
  if (!state.open || (!gm && !state.visible)) { root.innerHTML=""; return; }
  const entries=visibleEntries();
  const current=state.entries[state.turn];
  root.innerHTML=`<section class="initiative-bar ${gm?"is-gm":"is-player"}" aria-label="Battle tracker">
    <header class="initiative-head"><strong>⚔ Iniciativa${state.phase==="battle"?` · Rodada ${state.round}`:""}</strong>${gm?`<label class="initiative-share"><input type="checkbox" data-field="visible" ${state.visible?"checked":""}> Mostrar aos jogadores</label><button data-action="close" title="Fechar painel">×</button>`:""}</header>
    ${gm?`<div class="initiative-add"><label>Adicionar ficha <select data-field="candidate"><option value="">Escolher ficha marcada…</option>${state.candidates.filter(c=>!state.entries.some(e=>e.id===c.id)).map(c=>`<option value="${esc(c.id)}">${esc(c.mark)} · ${esc(c.name)}${c.independent?" (independente)":""}</option>`).join("")}</select></label><button data-action="add">Adicionar</button></div>`:""}
    <div class="initiative-list">${entries.map(({entry,index})=>`<article class="initiative-card ${state.phase==="battle"&&index===state.turn?"is-turn":""}" data-index="${index}">
      <div class="initiative-name"><b>${esc(entry.mark||"•")} ${esc(entry.name)}</b>${entry.result!==null?`<strong class="initiative-total">${entry.result}</strong>`:`<span class="initiative-pending">${state.phase==="rolling"?"Aguardando":"Sem rolagem"}</span>`}</div>
      ${gm&&state.phase!=="battle"?`<div class="initiative-config"><label>d20 <input type="number" min="1" max="20" data-field="dice" value="${entry.dice}"></label><label>Bônus / penalidade <input type="number" data-field="modifier" value="${entry.modifier}"></label><label class="independent-public"><input type="checkbox" data-field="publicResult" ${entry.publicResult?"checked":""}> Mostrar resultado</label></div>`:""}
      ${gm?`<div class="initiative-controls">${state.phase==="setup"?`<button data-action="request" ${entry.independent?"":""}>${entry.independent?"Rolar pelo mestre":"Pedir rolagem"}</button>`:""}<button data-action="up" title="Mover para cima">↑</button><button data-action="down" title="Mover para baixo">↓</button><button data-action="remove" title="Remover">×</button></div>`:""}
    </article>`).join("")||`<p class="initiative-empty">${gm?"Adicione fichas marcadas para montar a iniciativa.":"O mestre ainda não iniciou a iniciativa."}</p>`}</div>
    ${gm?`<footer class="initiative-footer">${state.phase==="setup"?`<button class="initiative-primary" data-action="start-rolls" ${state.entries.length?"":"disabled"}>Iniciar rolagens</button>`:state.phase==="rolling"?`<button class="initiative-primary" data-action="start-rolls" ${state.entries.every(e=>e.result!==null)?"":"disabled"}>Iniciar batalha</button>`:`<div class="initiative-active">Vez de <b>${esc(current?.name||"—")}</b></div><button class="initiative-primary" data-action="next">${state.turn>=state.entries.length-1?"Próxima rodada":"Próximo personagem"}</button>`}${state.phase==="battle"?`<button data-action="cancel">Cancelar batalha</button>`:""}</footer>`:""}
  </section>`;
}
function toast(message, action) {
  const card=document.createElement("div"); card.className="initiative-notice";
  const text=document.createElement("span"); text.textContent=message; card.append(text);
  if(action){const button=document.createElement("button");button.textContent="Rolar";button.addEventListener("click",()=>{action();card.remove();});card.append(button);}
  notices.append(card); setTimeout(()=>card.remove(),30000);
}
async function showRollPrompt(entry){
  pendingPrompts.set(entry.requestId,entry);
  const url=`/initiative-prompt.html?entry=${encodeURIComponent(JSON.stringify(entry))}`;
  try{await OBR.popover.open({id:PROMPT_ID,url,width:390,height:88,anchorReference:"POSITION",anchorPosition:{left:window.innerWidth-12,top:window.innerHeight-12},anchorOrigin:{horizontal:"RIGHT",vertical:"BOTTOM"},transformOrigin:{horizontal:"RIGHT",vertical:"BOTTOM"},hidePaper:true,disableClickAway:true,marginThreshold:8});}
  catch(error){pendingPrompts.delete(entry.requestId);console.error("Não foi possível abrir o pedido de iniciativa",error);toast("Não foi possível abrir o pedido de rolagem. Reabra a extensão e tente novamente.");}
}
async function diceRoll(notation) {
  const requestId=crypto.randomUUID();
  const ready=await new Promise(resolve=>{const off=OBR.broadcast.onMessage("dice-plus/isReady",e=>{if(e.data?.requestId===requestId&&e.data.ready){off();resolve(true);}});OBR.broadcast.sendMessage("dice-plus/isReady",{requestId},{destination:"ALL"});setTimeout(()=>{off();resolve(false);},1200);});
  if(!ready) throw new Error("Dice+ não respondeu. Confira se está instalado e ativo.");
  const rollId=crypto.randomUUID();
  const playerName=await OBR.player.getName();
  return new Promise((resolve,reject)=>{
    let done=false; const finish=(err,data)=>{if(done)return;done=true;clearTimeout(timer);offResult();offError();err?reject(err):resolve(data);};
    const offResult=OBR.broadcast.onMessage(`${NS}/roll-result`,e=>{if(e.data?.rollId===rollId)finish(null,e.data);});
    const offError=OBR.broadcast.onMessage(`${NS}/roll-error`,e=>{if(e.data?.rollId===rollId&&!e.data.warning)finish(new Error("Dice+ recusou a rolagem."));});
    const timer=setTimeout(()=>finish(new Error("Tempo esgotado esperando o Dice+.")),60000);
    OBR.broadcast.sendMessage("dice-plus/roll-request",{rollId,playerId,playerName,rollTarget:"everyone",diceNotation:notation,showResults:false,timestamp:Date.now(),source:NS},{destination:"ALL"}).catch(finish);
  });
}
async function doPlayerRoll(entry) {
  try { const data=await diceRoll(`${entry.dice}d20`); const raw=Number(data.result?.totalValue??data.totalValue??data.total??data.result); if(!Number.isFinite(raw))throw new Error("Não foi possível ler o resultado do Dice+.");
    await OBR.broadcast.sendMessage(`${NS}/initiative-result`,{id:entry.id,requestId:entry.requestId,playerId,total:raw+Number(entry.dex||0)+Number(entry.modifier||0),raw,dex:Number(entry.dex||0),modifier:Number(entry.modifier||0),name:entry.name,mark:entry.mark},{destination:"ALL"});
  } catch(error){toast(error.message);}
}
async function masterRoll(entry) {
  let roll;try{roll=await diceRoll(`${Math.max(1,Math.min(20,Number(entry.dice)||1))}d20`);}catch(error){toast(error.message);return;}
  const raw=Number(roll.result?.totalValue??roll.totalValue??roll.total??roll.result);if(!Number.isFinite(raw)){toast("Não foi possível ler o resultado do Dice+.");return;}
  const currentId=state.entries[state.turn]?.id;entry.result=raw+Number(entry.dex||0)+Number(entry.modifier||0);entry.raw=raw;entry.requestId="";
  if(state.phase==="battle"){state.entries.sort((a,b)=>(b.result??-Infinity)-(a.result??-Infinity));state.turn=Math.max(0,state.entries.findIndex(x=>x.id===currentId));}
  await save();
  await OBR.broadcast.sendMessage(`${NS}/initiative-public-result`,{name:entry.name,mark:entry.mark,total:entry.result,show:entry.publicResult},{destination:"ALL"});
  finishRolls();
}
async function finishRolls(){if(state.phase==="rolling"&&state.entries.length&&state.entries.every(e=>e.result!==null)){state.entries.sort((a,b)=>b.result-a.result);state.phase="ready";await save();}}
async function act(action, card) {
  if(!gm)return;
  const index=Number(card?.dataset.index), entry=Number.isInteger(index)?state.entries[index]:null;
  if(action==="close"){state.open=false;await save();return;}
  if(action==="add") {const id=root.querySelector('[data-field="candidate"]')?.value,c=state.candidates.find(x=>x.id===id);if(c){const added=entryFor(c);state.entries.push(added);if(state.phase==="ready")state.phase="rolling";await save();if(state.phase==="rolling"||state.phase==="battle"){added.requestId=crypto.randomUUID();if(added.independent)await masterRoll(added);else{await save();await OBR.broadcast.sendMessage(`${NS}/initiative-request`,{...added,requestId:added.requestId},{destination:"ALL"});}}else await save();}return;}
  if(action==="remove"&&entry){const currentId=state.entries[state.turn]?.id;state.entries.splice(index,1);if(state.phase==="battle"){const found=state.entries.findIndex(x=>x.id===currentId);state.turn=found>=0?found:Math.min(index,Math.max(0,state.entries.length-1));}await save();return;}
  if((action==="up"||action==="down")&&entry){const next=index+(action==="up"?-1:1);if(next>=0&&next<state.entries.length){const currentId=state.entries[state.turn]?.id;[state.entries[index],state.entries[next]]=[state.entries[next],state.entries[index]];if(state.phase==="battle")state.turn=Math.max(0,state.entries.findIndex(x=>x.id===currentId));await save();}return;}
  if(action==="request"&&entry){if(entry.independent){await masterRoll(entry);return;}entry.requestId=crypto.randomUUID();await save();await OBR.broadcast.sendMessage(`${NS}/initiative-request`,{...entry,requestId:entry.requestId},{destination:"ALL"});return;}
  if(action==="start-rolls") {if(state.phase==="setup"){state.phase="rolling";await save();for(const e of state.entries){if(e.result!==null)continue;if(e.independent)await masterRoll(e);else{e.requestId=crypto.randomUUID();await OBR.broadcast.sendMessage(`${NS}/initiative-request`,{...e,requestId:e.requestId},{destination:"ALL"});}}await finishRolls();await save();}else if(state.phase==="ready"){state.phase="battle";state.turn=0;state.round=1;await save();}return;}
  if(action==="next"&&state.phase==="battle"){if(state.turn>=state.entries.length-1){state.turn=0;state.round++;}else state.turn++;await save();return;}
  if(action==="cancel"){state={...empty(),candidates:state.candidates};await save();}
}
root?.addEventListener("click",e=>{const button=e.target.closest("[data-action]");if(button)act(button.dataset.action,button.closest("[data-index]"));});
root?.addEventListener("change",async e=>{if(!gm)return;const field=e.target.dataset.field;if(field==="visible"){state.visible=e.target.checked;await save();return;}const card=e.target.closest("[data-index]"),entry=card&&state.entries[Number(card.dataset.index)];if(!entry)return;if(field==="dice")entry.dice=Math.max(1,Math.min(20,Number(e.target.value)||1));if(field==="modifier")entry.modifier=Number(e.target.value)||0;if(field==="publicResult")entry.publicResult=e.target.checked;if(field)await save();});
OBR.onReady(async()=>{
  playerId=await OBR.player.getId();gm=await OBR.player.getRole()==="GM";
  state=metadataState(await OBR.room.getMetadata());render();await syncTrackerPopover();
  OBR.room.onMetadataChange(meta=>{state=metadataState(meta);render();syncTrackerPopover();});
  OBR.broadcast.onMessage(`${NS}/initiative-state`,event=>{state=clean(event.data);render();syncTrackerPopover();});
  if(!IS_TRACKER_WINDOW)OBR.broadcast.onMessage(`${NS}/initiative-request`,event=>{const entry=event.data;if(entry?.playerId!==playerId||!entry.requestId)return;showRollPrompt(entry);});
  if(!IS_TRACKER_WINDOW)OBR.broadcast.onMessage(`${NS}/initiative-roll-click`,async event=>{const request=event.data,entry=pendingPrompts.get(request?.requestId);if(!entry||request.playerId!==playerId)return;pendingPrompts.delete(request.requestId);try{await OBR.popover.close(PROMPT_ID);}catch{}await doPlayerRoll(entry);});
  if(!IS_TRACKER_WINDOW)OBR.broadcast.onMessage(`${NS}/initiative-result`,async event=>{if(!gm)return;const result=event.data,entry=state.entries.find(x=>x.id===result?.id&&x.requestId===result.requestId&&x.playerId===result.playerId);if(!entry)return;const currentId=state.entries[state.turn]?.id;entry.result=Number(result.total);entry.raw=result.raw;entry.requestId="";if(state.phase==="battle"){state.entries.sort((a,b)=>(b.result??-Infinity)-(a.result??-Infinity));state.turn=Math.max(0,state.entries.findIndex(x=>x.id===currentId));}await save();await OBR.broadcast.sendMessage(`${NS}/initiative-public-result`,{name:entry.name,mark:entry.mark,total:entry.result,show:true},{destination:"ALL"});await finishRolls();});
  if(!IS_TRACKER_WINDOW)OBR.broadcast.onMessage(`${NS}/initiative-public-result`,event=>{const d=event.data;if(d?.show)toast(`Iniciativa · ${d.mark||""} ${d.name}: ${d.total}`);});
});
