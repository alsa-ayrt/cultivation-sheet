import OBR from "@owlbear-rodeo/sdk";
import "./initiative-prompt.css";

const NS="com.mundodecultivo.sheet";
const params=new URLSearchParams(location.search);
let entry={};try{entry=JSON.parse(params.get("entry")||"{}");}catch{}
document.querySelector("#prompt-title").textContent=`Rolar iniciativa · ${entry.name||"Personagem"}`;
const advantageLabel=entry.advantage==="advantage"?" · Vantagem":entry.advantage==="disadvantage"?" · Desvantagem":"";
document.querySelector("#prompt-formula").textContent=`${entry.dice||1}d20${advantageLabel} + Destreza (${entry.dex||0}) ${Number(entry.modifier)>=0?"+":""}${entry.modifier||0}`;
document.querySelector("#roll-initiative").addEventListener("click",async event=>{
  const button=event.currentTarget;button.disabled=true;button.textContent="Enviando…";
  try{await OBR.broadcast.sendMessage(`${NS}/initiative-roll-click`,{requestId:entry.requestId,playerId:await OBR.player.getId()},{destination:"ALL"});}
  catch(error){button.disabled=false;button.textContent="Tentar novamente";console.error("Falha ao solicitar rolagem de iniciativa",error);}
});
