import OBR from "@owlbear-rodeo/sdk";
import "./initiative-overlay.css";

const NS = "com.mundodecultivo.sheet";
const KEY = `${NS}/initiative-state`;
const POPOVER_ID = `${NS}/initiative-window`;
const PROMPT_ID = `${NS}/initiative-prompt`;
const IS_TRACKER_WINDOW = window.location.pathname.endsWith("initiative-window.html");
const root = document.querySelector("#initiative-ui");
const notices = document.querySelector("#initiative-notifications");
const empty = () => ({ open:false, visible:false, phase:"setup", entries:[], round:1, turn:0, rollCursor:0, candidates:[] });
let state = empty(), gm = false, playerId = "";
let trackerPopoverOpen = false, lastPopoverHeight = 0;
let availableCollapsed = false, selectedEntryId = null;
const pendingPrompts=new Map();

function clean(value) {
  return { ...empty(), ...(value && typeof value === "object" ? value : {}),
    entries:Array.isArray(value?.entries)?value.entries:[], candidates:Array.isArray(value?.candidates)?value.candidates:[] };
}
function esc(value="") { return String(value).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function entryFor(candidate) { return { ...candidate, dice:1, modifier:0, advantage:"none", result:null, requestId:"" }; }
function rollNotation(entry){const dice=Math.max(1,Math.min(20,Number(entry.dice)||1)),mode=entry.advantage;if(mode==="advantage")return `${dice+1}d20kh${dice}`;if(mode==="disadvantage")return `${dice+1}d20kl${dice}`;return `${dice}d20`;}
function metadataState(meta) { return clean(meta?.[KEY]); }
async function save() { await OBR.room.setMetadata({ [KEY]:state }); await OBR.broadcast.sendMessage(`${NS}/initiative-state`,state,{destination:"ALL"}); render(); }
async function syncTrackerPopover() {
  if (IS_TRACKER_WINDOW) return;
  const shouldOpen=state.open&&(gm||state.visible);
  if(shouldOpen&&!trackerPopoverOpen){
    try{await OBR.popover.open({id:POPOVER_ID,url:"/initiative-window.html",width:720,height:82,anchorReference:"POSITION",anchorPosition:{left:window.innerWidth/2,top:8},anchorOrigin:{horizontal:"CENTER",vertical:"TOP"},transformOrigin:{horizontal:"CENTER",vertical:"TOP"},hidePaper:true,disableClickAway:true,marginThreshold:8});trackerPopoverOpen=true;lastPopoverHeight=82;}
    catch(error){console.error("Não foi possível abrir o battle tracker",error);}
  }else if(!shouldOpen&&trackerPopoverOpen){try{await OBR.popover.close(POPOVER_ID);}catch{}trackerPopoverOpen=false;}
}
function visibleEntries() { return state.entries.map((entry,index)=>({entry,index})); }
function render() {
  if (!root) return;
  if (!state.open || (!gm && !state.visible)) { root.innerHTML=""; return; }
  const entries=visibleEntries(), selected=state.entries.find(e=>String(e.id)===String(selectedEntryId));
  const current=state.entries[state.turn], pending=state.entries[state.rollCursor];
  const available=state.candidates.filter(c=>!state.entries.some(e=>e.id===c.id));
  const actionLabel=state.phase==="setup"?"Iniciar rolagens":state.phase==="rolling"?"Rolando…":state.phase==="ready"?"Iniciar batalha":state.turn>=state.entries.length-1?"Passar turno":"Passar vez";
  root.innerHTML=`<section class="initiative-bar ${gm?"is-gm":"is-player"}" aria-label="Battle tracker">
    <header class="initiative-head"><strong>⚔ ${state.phase==="battle"?`Rodada ${state.round} · vez de ${esc(current?.name||"—")}`:state.phase==="rolling"?`Rolagens ${Math.min(state.rollCursor+1,state.entries.length)} / ${state.entries.length}${pending?` · ${esc(pending.name)}`:""}`:"Iniciativa"}</strong>${gm?`<label class="initiative-share"><input type="checkbox" data-field="visible" ${state.visible?"checked":""}> Mostrar</label><button class="initiative-cancel" data-action="cancel" title="Cancelar e limpar">Cancelar</button>`:""}</header>
    <div class="initiative-row">${gm&&selected?`<section class="initiative-details"><label title="Quantidade de dados">🎲 <input type="number" min="1" max="20" aria-label="Dados" data-field="dice" value="${selected.dice}"></label><label title="Bônus ou prejuízo">± <input type="number" aria-label="Bônus ou prejuízo" data-field="modifier" value="${selected.modifier}"></label><select title="Vantagem ou desvantagem" aria-label="Vantagem ou desvantagem" data-field="advantage"><option value="none" ${selected.advantage==="none"?"selected":""}>N</option><option value="advantage" ${selected.advantage==="advantage"?"selected":""}>V</option><option value="disadvantage" ${selected.advantage==="disadvantage"?"selected":""}>D</option></select>${selected.independent?`<label class="details-public" title="Mostrar resultado"><input type="checkbox" aria-label="Mostrar resultado" data-field="publicResult" ${selected.publicResult?"checked":""}> ◉</label>`:""}<div class="details-controls"><button data-action="toggle-details" title="Minimizar configurações">⌃</button><button data-action="up" title="Mover à esquerda">←</button><button data-action="down" title="Mover à direita">→</button><button class="remove-entry" data-action="remove" title="Remover da lista">×</button></div></section>`:""}<div class="initiative-selected" aria-label="Fichas selecionadas">${entries.map(({entry,index})=>`<button class="initiative-chip ${state.phase==="battle"&&index===state.turn?"is-turn":""} ${String(entry.id)===String(selectedEntryId)?"is-selected":""}" data-select-entry="${esc(entry.id)}" data-index="${index}" draggable="${gm&&state.phase!=="battle"}" title="${esc(entry.name)}${entry.result!==null&&(!entry.independent||entry.publicResult)?` · ${entry.result}`:""}"><b>${esc(entry.mark||"•")}</b>${entry.result!==null&&(!entry.independent||entry.publicResult)?`<small>${entry.result}</small>`:""}</button>`).join("")||`<span class="initiative-empty">${gm?"Clique nas fichas verdes para adicionar":"Aguardando fichas"}</span>`}</div>
      ${gm?`<button class="initiative-primary" data-action="main" ${state.phase==="setup"&&!state.entries.length?"disabled":""} ${state.phase==="rolling"?"disabled":""}>${actionLabel}</button><aside class="initiative-available ${availableCollapsed?"is-collapsed":""}"><button class="available-toggle" data-action="toggle-available" title="${availableCollapsed?"Mostrar fichas":"Minimizar fichas"}">${availableCollapsed?"‹":"›"}</button>${!availableCollapsed?available.map(c=>`<button class="initiative-chip available-chip" data-add-candidate="${esc(c.id)}" title="Adicionar ${esc(c.name)}"><b>${esc(c.mark||"•")}</b></button>`).join(""):""}</aside>`:""}
    </div>
  </section>`;
  if(IS_TRACKER_WINDOW){const height=selected?(selected.independent?134:122):86;if(height!==lastPopoverHeight){lastPopoverHeight=height;OBR.popover.setHeight(POPOVER_ID,height).catch(()=>{});}}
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
  try { const data=await diceRoll(rollNotation(entry)); const raw=Number(data.result?.totalValue??data.totalValue??data.total??data.result); if(!Number.isFinite(raw))throw new Error("Não foi possível ler o resultado do Dice+.");
    await OBR.broadcast.sendMessage(`${NS}/initiative-result`,{id:entry.id,requestId:entry.requestId,playerId,total:raw+Number(entry.dex||0)+Number(entry.modifier||0),raw,dex:Number(entry.dex||0),modifier:Number(entry.modifier||0),advantage:entry.advantage,name:entry.name,mark:entry.mark},{destination:"ALL"});
  } catch(error){toast(error.message);await showRollPrompt(entry);}
}
async function masterRoll(entry) {
  let roll;try{roll=await diceRoll(rollNotation(entry));}catch(error){toast(error.message);return false;}
  const raw=Number(roll.result?.totalValue??roll.totalValue??roll.total??roll.result);if(!Number.isFinite(raw)){toast("Não foi possível ler o resultado do Dice+.");return false;}
  const currentId=state.entries[state.turn]?.id;entry.result=raw+Number(entry.dex||0)+Number(entry.modifier||0);entry.raw=raw;entry.requestId="";
  if(state.phase==="battle"){state.entries.sort((a,b)=>(b.result??-Infinity)-(a.result??-Infinity));state.turn=Math.max(0,state.entries.findIndex(x=>x.id===currentId));}
  await save();
  await OBR.broadcast.sendMessage(`${NS}/initiative-public-result`,{name:entry.name,mark:entry.mark,total:entry.result,raw,dex:Number(entry.dex||0),modifier:Number(entry.modifier||0),advantage:entry.advantage,show:entry.publicResult},{destination:"ALL"});
  return true;
}
async function requestNextInitiative(){
  if(!gm||state.phase!=="rolling")return;
  if(state.rollCursor>=state.entries.length){
    state.entries=state.entries.map((entry,index)=>({entry,index})).sort((a,b)=>{
      const score=value=>value.entry.result!==null&&value.entry.result!==undefined&&Number.isFinite(Number(value.entry.result))?Number(value.entry.result):-Infinity;
      return score(b)-score(a)||a.index-b.index;
    }).map(item=>item.entry);
    state.phase="ready";
    state.rollCursor=state.entries.length;
    await save();
    return;
  }
  const entry=state.entries[state.rollCursor];
  if(entry.independent){entry.requestId=crypto.randomUUID();await save();await showRollPrompt(entry);return;}
  entry.requestId=crypto.randomUUID();await save();
  await OBR.broadcast.sendMessage(`${NS}/initiative-request`,{...entry,requestId:entry.requestId},{destination:"ALL"});
}
async function act(action, card) {
  if(!gm)return;
  const rawIndex=Number(card?.dataset.index), selectedIndex=state.entries.findIndex(x=>String(x.id)===String(selectedEntryId)), index=Number.isInteger(rawIndex)?rawIndex:selectedIndex, entry=index>=0?state.entries[index]:null;
  if(action==="close"){state.open=false;await save();return;}
  if(action==="toggle-available"){availableCollapsed=!availableCollapsed;render();return;}
  if(action==="toggle-details"){selectedEntryId=null;render();return;}
  if(action==="add") {const id=card?.dataset.candidate,c=state.candidates.find(x=>String(x.id)===String(id));if(c){const previousPhase=state.phase,oldLength=state.entries.length,added=entryFor(c);state.entries.push(added);selectedEntryId=String(added.id);if(previousPhase==="ready"){state.phase="rolling";state.rollCursor=oldLength;}await save();if(previousPhase==="battle"){added.requestId=crypto.randomUUID();await save();if(added.independent)await showRollPrompt(added);else await OBR.broadcast.sendMessage(`${NS}/initiative-request`,{...added,requestId:added.requestId},{destination:"ALL"});}else if(previousPhase==="ready")await requestNextInitiative();}return;}
  if(action==="remove"&&entry){const currentId=state.entries[state.turn]?.id;state.entries.splice(index,1);if(state.phase==="battle"){const found=state.entries.findIndex(x=>x.id===currentId);state.turn=found>=0?found:Math.min(index,Math.max(0,state.entries.length-1));}await save();return;}
  if((action==="up"||action==="down")&&entry){const next=index+(action==="up"?-1:1);if(next>=0&&next<state.entries.length){const currentId=state.entries[state.turn]?.id;[state.entries[index],state.entries[next]]=[state.entries[next],state.entries[index]];if(state.phase==="battle")state.turn=Math.max(0,state.entries.findIndex(x=>x.id===currentId));await save();}return;}
  if(action==="retry-roll"&&state.phase==="rolling"){await requestNextInitiative();return;}
  if(action==="main") {if(state.phase==="setup"){state.phase="rolling";state.rollCursor=0;state.entries.forEach(e=>{e.result=null;e.requestId="";});await save();await requestNextInitiative();}else if(state.phase==="ready"){state.phase="battle";state.turn=0;state.round=1;await save();}else if(state.phase==="battle"){if(state.turn>=state.entries.length-1){state.turn=0;state.round++;}else state.turn++;await save();}return;}
  if(action==="next"&&state.phase==="battle"){if(state.turn>=state.entries.length-1){state.turn=0;state.round++;}else state.turn++;await save();return;}
  if(action==="cancel"){state={...empty(),candidates:state.candidates};await save();}
}
root?.addEventListener("click",e=>{const chip=e.target.closest("[data-select-entry]");if(chip){e.preventDefault();e.stopPropagation();const entry=state.entries[Number(chip.dataset.index)];if(entry){selectedEntryId=String(entry.id);render();}return;}const add=e.target.closest("[data-add-candidate]");if(add){act("add",{dataset:{candidate:add.dataset.addCandidate}});return;}const button=e.target.closest("[data-action]");if(button){act(button.dataset.action,button.closest("[data-index]"));}});
root?.addEventListener("change",async e=>{if(!gm)return;const field=e.target.dataset.field;if(field==="visible"){state.visible=e.target.checked;await save();return;}const card=e.target.closest("[data-select-entry]"),entry=card&&state.entries.find(x=>String(x.id)===String(card.dataset.selectEntry))||state.entries.find(x=>String(x.id)===String(selectedEntryId));if(!entry)return;if(field==="dice")entry.dice=Math.max(1,Math.min(20,Number(e.target.value)||1));if(field==="modifier")entry.modifier=Number(e.target.value)||0;if(field==="advantage")entry.advantage=e.target.value;if(field==="publicResult")entry.publicResult=e.target.checked;if(field)await save();});
root?.addEventListener("dragstart",e=>{const chip=e.target.closest("[data-select-entry]");if(chip&&gm){e.dataTransfer.setData("text/initiative-entry",chip.dataset.selectEntry);e.dataTransfer.effectAllowed="move";}});
root?.addEventListener("dragover",e=>{if(e.target.closest("[data-select-entry]"))e.preventDefault();});
root?.addEventListener("drop",async e=>{const target=e.target.closest("[data-select-entry]");if(!target||!gm)return;e.preventDefault();const fromId=e.dataTransfer.getData("text/initiative-entry"),from=state.entries.findIndex(x=>x.id===fromId),to=state.entries.findIndex(x=>x.id===target.dataset.selectEntry);if(from<0||to<0||from===to)return;const currentId=state.entries[state.turn]?.id;const [moved]=state.entries.splice(from,1);state.entries.splice(to,0,moved);if(state.phase==="battle")state.turn=Math.max(0,state.entries.findIndex(x=>x.id===currentId));await save();});
OBR.onReady(async()=>{
  playerId=await OBR.player.getId();gm=await OBR.player.getRole()==="GM";
  state=metadataState(await OBR.room.getMetadata());render();await syncTrackerPopover();
  OBR.room.onMetadataChange(meta=>{state=metadataState(meta);render();syncTrackerPopover();});
  OBR.broadcast.onMessage(`${NS}/initiative-state`,event=>{state=clean(event.data);render();syncTrackerPopover();});
  if(!IS_TRACKER_WINDOW)OBR.broadcast.onMessage(`${NS}/initiative-request`,event=>{const entry=event.data;if(entry?.playerId!==playerId||!entry.requestId)return;showRollPrompt(entry);});
  OBR.broadcast.onMessage(`${NS}/initiative-roll-click`,async event=>{const request=event.data,promptEntry=pendingPrompts.get(request?.requestId);if(!promptEntry||request.playerId!==playerId)return;pendingPrompts.delete(request.requestId);try{await OBR.popover.close(PROMPT_ID);}catch{}if(promptEntry.independent){if(!gm)return;const entry=state.entries.find(e=>String(e.id)===String(promptEntry.id)&&e.requestId===request.requestId)||promptEntry;const ok=await masterRoll(entry);if(!ok){await showRollPrompt(entry);return;}if(state.phase==="rolling"){state.rollCursor++;await save();await requestNextInitiative();}}else await doPlayerRoll(promptEntry);});
  if(!IS_TRACKER_WINDOW)OBR.broadcast.onMessage(`${NS}/initiative-result`,async event=>{if(!gm)return;const result=event.data,entry=state.entries.find(x=>x.id===result?.id&&x.requestId===result.requestId&&x.playerId===result.playerId);if(!entry)return;const currentId=state.entries[state.turn]?.id;entry.result=Number(result.total);entry.raw=result.raw;entry.requestId="";if(state.phase==="battle"){state.entries.sort((a,b)=>(b.result??-Infinity)-(a.result??-Infinity));state.turn=Math.max(0,state.entries.findIndex(x=>x.id===currentId));}else if(state.phase==="rolling")state.rollCursor++;await save();await OBR.broadcast.sendMessage(`${NS}/initiative-public-result`,{name:entry.name,mark:entry.mark,total:entry.result,raw:result.raw,dex:result.dex,modifier:result.modifier,advantage:result.advantage,show:true},{destination:"ALL"});if(state.phase==="rolling")await requestNextInitiative();});
  if(!IS_TRACKER_WINDOW)OBR.broadcast.onMessage(`${NS}/initiative-public-result`,event=>{const d=event.data;if(d?.show){const modifier=Number(d.modifier||0),modText=modifier>=0?` + ${modifier}`:` − ${Math.abs(modifier)}`,advText=d.advantage==="advantage"?" (vantagem)":d.advantage==="disadvantage"?" (desvantagem)":"";toast(`Iniciativa${advText} · ${d.mark||""} ${d.name}: ${d.raw} + Destreza ${d.dex}${modText} = ${d.total}`);}});
});
