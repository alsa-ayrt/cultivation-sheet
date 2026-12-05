import OBR from "@owlbear-rodeo/sdk";
import "./style.css";

const NS = "com.mundodecultivo.sheet";
const KEY = `${NS}/room-data`;
const XP_TASKS = [
  ["Participou de uma nova sessão",1],["Enfrentou um desafio fácil",1],
  ["Enfrentou um desafio médio",2],["Enfrentou um desafio difícil",3],
  ["Interpretou o personagem (Roleplay)",0],["Buscou desenvolver uma das 1001 Artes",1],
  ["Explorou o mundo ou novos locais",1],["Sobreviveu a uma situação de quase morte",1],
  ["Evento marcante",0]
];
const XP_STAGES = [
  ["Reino Embrionário","1º Chakra (C1)",3],["Reino Embrionário","2º Chakra (C2)",2],
  ["Reino Embrionário","3º Chakra (C3)",4],["Reino Embrionário","4º Chakra (C4)",3],
  ["Reino Embrionário","5º Chakra (C5)",5],["Reino Embrionário","6º Chakra (C6)",2],
  ["Reino do Cultivo de Qi","1ª Camada",10],["Reino do Cultivo de Qi","2ª Camada",3],
  ["Reino do Cultivo de Qi","3ª Camada",3],["Reino do Cultivo de Qi","4ª Camada",4],
  ["Reino do Cultivo de Qi","5ª Camada",4],["Reino do Cultivo de Qi","6ª Camada",4],
  ["Reino do Cultivo de Qi","7ª Camada",5],["Reino do Cultivo de Qi","8ª Camada",6],
  ["Reino do Cultivo de Qi","9ª Camada",7]
];
const PROFICIENCY_LEVELS = ["Não iniciado","Iniciante","Amador","Intermediário","Avançado","Especialista","Mestre","Grão-mestre","Pseudo-santo","Santo"];
const defaultSheet = () => ({
  name:"", age:"", sex:"", appearance:"",
  attrs:{fisico:5,mente:5,destreza:5,vontade:5}, attributeBudget:25, attributeLocked:false, destinyBonus:0, skillBudget:0,
  resources:{pv:10,pvMax:10,qi:0,qiMax:0,destiny:10},
  cultivation:{realm:"Reino Embrionário",stage:"",method:"Só no segundo reino",qiType:"Só no segundo reino",spiritualSense:"só no quinto estágio do primeiro reino"},
  skills:[], traits:[],
  xp:{earned:0,adjustment:0,checks:XP_TASKS.map(()=>false), history:[]},
  notes:""
});
let currentUser, currentName="", role, roomData={}, selectedId=null, sheet=null, isReady=false, partyPlayers=[];

const $ = (s,root=document)=>root.querySelector(s);
const esc = (v="")=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const n = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const isGM = ()=>role==="GM";
const playerLabel = p => p?.name || p?.id || "Jogador";

function freshSheet(){ return defaultSheet(); }
async function loadRoomData(){
  const meta = await OBR.room.getMetadata();
  roomData = meta[KEY] && typeof meta[KEY]==="object" ? meta[KEY] : {};
  if(!Object.keys(roomData).length){const old=(await OBR.scene.getMetadata())[KEY];if(old&&typeof old==="object"){roomData=old;await saveRoomData();}}
}
async function saveRoomData(){
  await OBR.room.setMetadata({[KEY]:roomData});
}
function currentRecord(){ return roomData[currentUser] || null; }
function activeRecord(){ return isGM() ? roomData[selectedId] : roomData[currentUser]; }
function activeSheet(){ return activeRecord()?.sheet || freshSheet(); }
function editableSheet(){ return isGM() ? activeRecord()?.sheet : sheet; }
function field(label,key,value,type="text",attrs=""){
  return `<label class="field"><span>${label}</span><input data-path="${key}" type="${type}" value="${esc(value??"")}" ${attrs}></label>`;
}
function section(title,body,sub=""){
  return `<section class="panel"><div class="section-head"><h2>${title}</h2>${sub?`<small>${sub}</small>`:""}</div>${body}</section>`;
}
function attrCard(key,label,value,locked=false){
  return `<label class="attr"><span>${label}</span><input data-path="attrs.${key}" type="number" min="3" max="99" value="${n(value)}" ${locked?"disabled":""}></label>`;
}
function render(){
  const main=$("#main");
  if(!isReady){main.innerHTML='<section class="panel">Aguardando o Owlbear Rodeo…</section>';return;}
  if(isGM()){
    const people=Object.entries(roomData);
    const absent=partyPlayers.filter(p=>!roomData[p.id]);
    const selector=`<section class="panel"><div class="section-head"><h2>Painel do Mestre</h2><small>${people.length} ficha(s) registrada(s)</small></div>
      ${absent.length?`<div class="grid two"><label class="field"><span>Criar ficha para</span><select id="create-owner">${absent.map(p=>`<option value="${esc(p.id)}">${esc(p.name||p.id)}</option>`).join("")}</select></label><button class="primary" id="create-character">+ Criar ficha</button></div>`:""}
      <div class="player-list">${people.length?people.map(([id,r])=>`<div class="player-choice ${selectedId===id?"active":""}"><button class="player-select" data-select="${esc(id)}"><span>${esc(r.ownerName||r.sheet?.name||"Jogador")}</span><small>${esc(r.sheet?.name||"Ficha sem nome")}</small></button><button class="icon-btn" title="Excluir ficha" data-delete-character="${esc(id)}">×</button></div>`).join(""):'<p class="muted">Nenhuma ficha criada ainda.</p>'}</div></section>`;
    main.innerHTML=selector+(selectedId&&roomData[selectedId]?renderSheet(roomData[selectedId].sheet,false):'<section class="panel muted">Selecione uma ficha ou crie uma para um jogador.</section>');
  } else {
    const rec=currentRecord();
    if(!rec) main.innerHTML='<section class="panel"><h2>Personagem</h2><p class="muted">Você ainda não tem uma ficha nesta sala.</p><button class="primary" id="create-own-character">+ Criar personagem</button></section>';
    else {if(!rec.ownerName)rec.ownerName=currentUser;sheet=rec.sheet||freshSheet();main.innerHTML=renderSheet(sheet,false);}
  }
  bind();
}
function renderSheet(s,readonly){
  s.attrs ||= {fisico:5,mente:5,destreza:5,vontade:5}; s.resources ||= {pv:10,pvMax:10,qi:0,qiMax:0,destiny:10}; s.xp ||= {earned:0,adjustment:0,checks:XP_TASKS.map(()=>false),history:[]}; s.xp.checks ||= XP_TASKS.map(()=>false);
  s.attributeBudget ??= 25; s.attributeLocked ??= false; s.skillBudget ??= 0; s.destinyBonus ??= 0;
  s.skills ||= [...(s.proficiencies||[]).map(p=>({name:p.name||"",category:"Proficiência",level:Number(p.level)||0,notes:"",status:"approved"})),...(s.arts||[]).map(a=>({...a,category:a.category||"Arte",status:"approved"}))];
  s.traits ||= [...(s.traitsPositive||[]).map(name=>({name,effect:"",kind:"positive",status:"approved",cost:0})),...(s.traitsNegative||[]).map(name=>({name,effect:"",kind:"negative",status:"approved",cost:0}))];
  const dis=readonly?'disabled':'';
  const attributeLocked=!isGM()&&s.attributeLocked;
  const cultivationDis=readonly||!isGM()?'disabled':'';
  const attrTotal=Object.values(s.attrs||{}).reduce((a,b)=>a+n(b),0);
  const xpBase=XP_TASKS.reduce((sum,t,i)=>sum+(s.xp?.checks?.[i]?t[1]:0),0);
  const xpTotal=xpBase+n(s.xp?.adjustment);
  const skills=s.skills;
  const skillUsed=skills.filter(x=>x.status==="approved").reduce((sum,x)=>sum+n(x.level),0);
  const traits=s.traits;
  const identification=`<div class="grid two">${field("Nome","name",s.name,"text",dis)}${field("Idade","age",s.age,"number",dis)}${field("Sexo","sex",s.sex,"text",dis)}${field("Aparência","appearance",s.appearance,"text",dis+" class='wide'")}</div>`;
  const attributes=`<div class="attr-grid">${attrCard("fisico","Físico",s.attrs.fisico,attributeLocked)}${attrCard("mente","Mente",s.attrs.mente,attributeLocked)}${attrCard("destreza","Destreza",s.attrs.destreza,attributeLocked)}${attrCard("vontade","Força de Vontade",s.attrs.vontade,attributeLocked)}</div><div class="summary-line"><span>Atributos usados / disponíveis</span><strong>${attrTotal} / ${n(s.attributeBudget)}</strong>${isGM()&&!readonly?`<button class="secondary" data-add-points="attributes">+ Adicionar pontos</button>`:!readonly?`<button class="secondary" id="lock-attributes" ${s.attributeLocked?"disabled":""}>${s.attributeLocked?"Atributos fixados":"Fixar atributos"}</button>`:""}</div>`;
  const approved=traits.filter(t=>t.status==="approved"); const destinyTotal=10+n(s.destinyBonus)+approved.reduce((sum,t)=>sum+(t.kind==="negative"?n(t.cost):-n(t.cost)),0);
  const resources=`<div class="grid three">${field("PV atual","resources.pv",s.resources.pv,"number",dis)}${field("PV máximo","resources.pvMax",s.resources.pvMax,"number",dis)}${field("Qi atual","resources.qi",s.resources.qi,"number",dis)}${field("Qi máximo","resources.qiMax",s.resources.qiMax,"number",dis)}<div class="metric"><span>Pontos de Destino</span><strong>${destinyTotal}</strong></div>${isGM()&&!readonly?'<button class="secondary" data-add-points="destiny">+ Adicionar pontos de Destino</button>':''}</div>`;
  const cult=`<div class="grid two">${field("Reino atual","cultivation.realm",s.cultivation.realm,"text",cultivationDis)}${field("Estágio atual","cultivation.stage",s.cultivation.stage,"text",cultivationDis)}${field("Método de cultivo","cultivation.method",s.cultivation.method,"text",cultivationDis)}${field("Tipo de Qi","cultivation.qiType",s.cultivation.qiType,"text",cultivationDis)}${field("Sentido espiritual / alcance","cultivation.spiritualSense",s.cultivation.spiritualSense,"text",cultivationDis+" class='wide'")}</div><div class="metric xp-metric"><span>XP acumulado</span><strong>${n(s.xp.earned)}</strong>${isGM()&&!readonly?'<button class="secondary" id="open-progression">Checklist de progressão</button>':''}</div>`;
  const xpRows=XP_TASKS.map((t,i)=>`<label class="check-row"><input type="checkbox" data-xp="${i}" ${s.xp.checks?.[i]?"checked":""}><span>${t[0]}</span><b>${t[1]} XP</b></label>`).join("");
  const skillRows=skills.map((x,i)=>`<div class="skill-row">${!readonly&&isGM()&&x.status==="pending"?`<input data-skill-text="${i}" data-key="name" value="${esc(x.name)}" placeholder="Nome"><input data-skill-text="${i}" data-key="category" value="${esc(x.category)}" placeholder="Categoria">`:`<span><b>${esc(x.name)}</b><small>${esc(x.category||"")}</small></span>`}${!readonly&&isGM()&&x.status==="pending"?`<input data-skill-level="${i}" type="number" min="0" max="9" value="${n(x.level)}">`:`<strong>Nível ${n(x.level)}</strong>`}${x.status==="pending"?'<em>Aguardando mestre</em>':""}${!readonly&&isGM()&&x.status==="pending"?`<button class="secondary" data-skill-approve="${i}">Aprovar</button><button class="icon-btn" data-skill-remove="${i}">×</button>`:""}${!readonly&&!isGM()&&x.status==="pending"?`<button class="icon-btn" data-skill-remove="${i}">×</button>`:""}</div>`).join("");
  const skillsBody=`<div class="summary-line"><span>Pontos de artes e proficiências usados / disponíveis</span><strong>${skillUsed} / ${n(s.skillBudget)}</strong>${isGM()&&!readonly?'<button class="secondary" data-add-points="skills">+ Adicionar pontos</button>':''}</div>${skillRows||'<p class="muted">Nenhuma arte ou proficiência.</p>'}${!readonly&&!isGM()?'<div class="grid two"><label class="field"><span>Nome</span><input id="skill-name"></label><label class="field"><span>Categoria</span><input id="skill-category" placeholder="Arte, proficiência..."></label><label class="field"><span>Nível desejado (0–9)</span><input id="skill-level" type="number" min="0" max="9" value="1"></label><label class="field"><span>Observações / efeito</span><input id="skill-notes"></label></div><button class="secondary" id="skill-propose">+ Propor arte ou proficiência</button>':''}<p class="hint">Aprovação do mestre desconta o nível do saldo de pontos.</p>`;
  const traitRows=traits.map((t,i)=>`<div class="trait-row">${!readonly&&isGM()&&t.status==="pending"?`<div class="trait-edit"><input data-trait-text="${i}" data-key="name" value="${esc(t.name)}" aria-label="Nome"><textarea data-trait-text="${i}" data-key="effect" rows="2" aria-label="Efeito">${esc(t.effect||"")}</textarea></div>`:`<span><b>${esc(t.name)}</b><br><small>${esc(t.effect||"")}</small></span>`}<small>${t.status==="pending"?"Aguardando mestre":t.status==="awaiting-player"?"Proposta do mestre — aguardando você":t.status==="declined"?"Proposta recusada":`${t.kind==="positive"?"Custa":"Concede"}: ${n(t.cost)} PD`}</small>${!readonly&&isGM()&&t.status==="pending"?`<input data-trait-cost="${i}" type="number" min="0" value="${n(t.cost)}"><button class="secondary" data-trait-approve="${i}">Aprovar</button><button class="icon-btn" data-trait-remove="${i}">×</button>`:""}${!readonly&&!isGM()&&t.status==="pending"?`<button class="icon-btn" data-trait-remove="${i}">×</button>`:""}${!readonly&&!isGM()&&t.status==="awaiting-player"?`<button class="secondary" data-trait-response="${i}" data-answer="accept">Aceitar</button><button class="icon-btn" data-trait-response="${i}" data-answer="decline">Recusar</button>`:""}</div>`).join("");
  const traitForm=!readonly&&!isGM()?'<div class="grid two"><label class="field"><span>Nome</span><input id="trait-name" placeholder="Nome da característica"></label><label class="field"><span>Tipo</span><select id="trait-kind"><option value="positive">Positiva</option><option value="negative">Negativa</option></select></label><label class="field wide"><span>Efeito desejado</span><textarea id="trait-effect" rows="2"></textarea></label></div><button class="secondary" id="trait-propose">+ Adicionar nova característica</button>':'';
  const notes=`<label class="field"><span>Anotações</span><textarea data-path="notes" rows="4" ${dis}>${esc(s.notes||"")}</textarea></label>`;
  return `<div class="sheet-title"><div><div class="eyebrow">${isGM()?"MODO MESTRE":"SUA PERSONAGEM"}</div><h2>${esc(s.name||"Nova personagem")}</h2></div>${readonly?'<span class="read-only">Somente leitura</span>':'<button class="primary" id="new-sheet">Reiniciar ficha</button>'}</div>
    ${section("Identificação",identification)}
    ${section("Atributos principais",attributes,"Valores-base e distribuição")}
    ${section("Recursos",resources)}
    ${section("Cultivo",cult)}
    ${section("Artes e proficiências",skillsBody)}
    ${section("Destino",`<div class="summary-line"><span>Pontos disponíveis</span><strong>${destinyTotal}</strong>${isGM()&&!readonly?'<button class="secondary" data-add-points="destiny">+ Adicionar pontos</button>':''}</div>${traitRows||'<p class="muted">Nenhuma característica cadastrada.</p>'}${traitForm}`)}
    ${section("Anotações",notes)}
    ${readonly?"":'<div class="save-line"><span id="save-status">Alterações são salvas automaticamente.</span><button class="primary" id="save-now">Salvar ficha</button></div>'}`;
}
function setPath(obj,path,value){
  const keys=path.split(".");
  let target=obj;
  for(let i=0;i<keys.length-1;i++) target=target[keys[i]];
  const k=keys.at(-1);
  const old=target[k];
  target[k]=(typeof old==="number" || (value!=="" && !Number.isNaN(Number(value)) && !path.endsWith("name") && !path.endsWith("sex") && !path.endsWith("appearance") && !path.endsWith("realm") && !path.endsWith("stage") && !path.endsWith("method") && !path.endsWith("qiType") && !path.endsWith("spiritualSense") && !path.endsWith("notes"))) ? n(value) : value;
}
async function persist(){
  const rec=activeRecord(); if(!rec) return;
  const active=editableSheet(); if(!active) return;
  rec.sheet=active; rec.updatedAt=Date.now(); rec.ownerName=active.name||rec.ownerName||"Jogador";
  if(!isGM()) roomData[currentUser]=rec;
  await saveRoomData();
  const status=$("#save-status"); if(status) status.textContent="Salvo no Owlbear Rodeo.";
}
function bind(){
  $$ ("[data-select]").forEach(b=>b.addEventListener("click",()=>{selectedId=b.dataset.select;render();}));
  $("#create-own-character")?.addEventListener("click",async()=>{roomData[currentUser]={ownerId:currentUser,ownerName:currentName||currentUser,sheet:freshSheet(),updatedAt:Date.now()};sheet=roomData[currentUser].sheet;await saveRoomData();render();});
  $("#create-character")?.addEventListener("click",async()=>{const id=$("#create-owner").value,p=partyPlayers.find(x=>x.id===id);if(!id||roomData[id])return;roomData[id]={ownerId:id,ownerName:p?.name||id,sheet:freshSheet(),updatedAt:Date.now()};selectedId=id;await saveRoomData();render();});
  $$ ("[data-delete-character]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.deleteCharacter;if(!confirm(`Excluir a ficha de ${roomData[id]?.ownerName||"este jogador"}?`))return;delete roomData[id];if(selectedId===id)selectedId=Object.keys(roomData)[0]||null;await saveRoomData();render();}));
  $$ ("[data-path]").forEach(el=>el.addEventListener("change",async()=>{
    const target=editableSheet();if(!target)return;const path=el.dataset.path;
    if(path.startsWith("cultivation.")&&!isGM()){alert("Somente o mestre pode alterar o cultivo.");render();return;}
    if(path.startsWith("attrs.")){if(!isGM()&&target.attributeLocked){render();return;}const key=path.slice(6),prior=n(target.attrs[key]),next=Math.max(3,n(el.value));if(!isGM()&&Object.values(target.attrs).reduce((a,v)=>a+n(v),0)-prior+next>n(target.attributeBudget)){alert("Pontos de atributos insuficientes. Peça ao mestre para adicionar pontos.");render();return;}el.value=next;}
    if(path.startsWith("resources.")&&!isGM()){alert("Somente o mestre pode alterar recursos.");render();return;}
    setPath(target,path,el.type==="checkbox"?el.checked:el.value);await persist();render();
  }));
  $("#lock-attributes")?.addEventListener("click",async()=>{const t=editableSheet();t.attributeLocked=true;await persist();render();});
  $$ ("[data-add-points]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),amount=Number(prompt("Quantos pontos adicionar?","1"));if(!Number.isFinite(amount)||amount<=0)return;const key={attributes:"attributeBudget",destiny:"destinyBonus",skills:"skillBudget"}[b.dataset.addPoints];t[key]=n(t[key])+amount;if(key==="attributeBudget")t.attributeLocked=false;await persist();render();}));
  $$ ("[data-xp]").forEach(el=>el.addEventListener("change",async()=>{const t=editableSheet();if(!t||!isGM())return;t.xp.checks[Number(el.dataset.xp)]=el.checked;await persist();}));
  $$ ("[data-skill-text]").forEach(el=>el.addEventListener("change",async()=>{const x=editableSheet().skills[Number(el.dataset.skillText)];x[el.dataset.key]=el.value.trim();await persist();}));
  $$ ("[data-skill-level]").forEach(el=>el.addEventListener("change",async()=>{editableSheet().skills[Number(el.dataset.skillLevel)].level=Math.min(9,Math.max(0,n(el.value)));await persist();}));
  $$ ("[data-skill-approve]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),x=t.skills[Number(b.dataset.skillApprove)],used=t.skills.filter(y=>y.status==="approved").reduce((sum,y)=>sum+n(y.level),0);if(n(x.level)>n(t.skillBudget)-used){alert("Pontos de artes e proficiências insuficientes.");return;}x.status="approved";await persist();render();}));
  $$ ("[data-skill-remove]").forEach(b=>b.addEventListener("click",async()=>{editableSheet().skills.splice(Number(b.dataset.skillRemove),1);await persist();render();}));
  $("#skill-propose")?.addEventListener("click",async()=>{const name=$("#skill-name").value.trim();if(!name){alert("Informe o nome da arte ou proficiência.");return;}const t=editableSheet();t.skills.push({name,category:$("#skill-category").value.trim(),level:Math.min(9,Math.max(0,n($("#skill-level").value))),notes:$("#skill-notes").value.trim(),status:"pending"});await persist();render();});
  $$ ("[data-trait-remove]").forEach(b=>b.addEventListener("click",async()=>{editableSheet().traits.splice(Number(b.dataset.index),1);await persist();render();}));
  $$ ("[data-trait-cost]").forEach(el=>el.addEventListener("change",async()=>{editableSheet().traits[Number(el.dataset.traitCost)].cost=Math.max(0,n(el.value));await persist();}));
  $$ ("[data-trait-text]").forEach(el=>el.addEventListener("change",async()=>{const t=editableSheet().traits[Number(el.dataset.traitText)];t[el.dataset.key]=el.value.trim();await persist();}));
  $$ ("[data-trait-approve]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),trait=t.traits[Number(b.dataset.traitApprove)],total=10+n(t.destinyBonus)+t.traits.filter(x=>x.status==="approved").reduce((a,x)=>a+(x.kind==="negative"?n(x.cost):-n(x.cost)),0);if(trait.kind==="positive"&&n(trait.cost)>total){alert("Pontos de Destino insuficientes para propor esse custo.");return;}trait.status="awaiting-player";await persist();render();}));
  $$ ("[data-trait-response]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet().traits[Number(b.dataset.traitResponse)];t.status=b.dataset.answer==="accept"?"approved":"declined";await persist();render();}));
  $("#trait-propose")?.addEventListener("click",async()=>{const name=$("#trait-name").value.trim(),effect=$("#trait-effect").value.trim();if(!name||!effect){alert("Preencha nome e efeito.");return;}editableSheet().traits.push({name,effect,kind:$("#trait-kind").value,status:"pending",cost:0});await persist();render();});
  $("#open-progression")?.addEventListener("click",()=>{const t=editableSheet(),rows=XP_TASKS.map((x,i)=>`<label class="check-row"><input type="checkbox" data-xp="${i}" ${t.xp.checks[i]?"checked":""}><span>${x[0]}</span><b>${x[1]} XP</b></label>`).join("");document.body.insertAdjacentHTML("beforeend",`<div class="modal-backdrop" id="progress-modal"><section class="panel modal-panel"><div class="section-head"><h2>Checklist de progressão</h2><button class="icon-btn" id="close-progression">×</button></div><div id="progress-list">${rows}</div><label class="field"><span>Ajuste de XP do mestre</span><input id="xp-adjustment" type="number" value="${n(t.xp.adjustment)}"></label><div class="summary-line"><span>XP desta confirmação</span><strong id="xp-pending-total">${XP_TASKS.reduce((a,x,i)=>a+(t.xp.checks[i]?x[1]:0),0)+n(t.xp.adjustment)}</strong></div><button class="primary" id="confirm-progression">Confirmar e adicionar XP</button></section></div>`);const refresh=()=>{const current=editableSheet();$("#xp-pending-total").textContent=XP_TASKS.reduce((a,x,i)=>a+(current.xp.checks[i]?x[1]:0),0)+n(current.xp.adjustment);};$("#close-progression").onclick=()=>$("#progress-modal").remove();$("#progress-modal").onclick=e=>{if(e.target.id==="progress-modal")e.target.remove();};$$("#progress-list [data-xp]").forEach(e=>e.onchange=async()=>{editableSheet().xp.checks[Number(e.dataset.xp)]=e.checked;await persist();refresh();});$("#xp-adjustment").onchange=async e=>{editableSheet().xp.adjustment=n(e.target.value);await persist();refresh();};$("#confirm-progression").onclick=async()=>{const current=editableSheet(),gained=XP_TASKS.reduce((a,x,i)=>a+(current.xp.checks[i]?x[1]:0),0)+n(current.xp.adjustment);current.xp.earned=n(current.xp.earned)+gained;current.xp.history.push({at:Date.now(),amount:gained});current.xp.checks=XP_TASKS.map(()=>false);current.xp.adjustment=0;await persist();$("#progress-modal").remove();render();};});
  $("#new-sheet")?.addEventListener("click",async()=>{if(confirm("Reiniciar a ficha? Isso apagará os dados atuais deste personagem.")){if(isGM())roomData[selectedId].sheet=freshSheet();else sheet=freshSheet();await persist();render();}});
  $("#save-now")?.addEventListener("click",persist);
}

function $$(s){return [...document.querySelectorAll(s)];}

async function start(){
  await OBR.onReady(async()=>{
    currentUser=OBR.player.id;
    currentName=await OBR.player.getName();
    role=await OBR.player.getRole();
    $("#role-pill").textContent=role==="GM"?"MESTRE":"JOGADOR";
    isReady=true;
    partyPlayers=await OBR.party.getPlayers();
    await loadRoomData();
    if(isGM()){
      const entries=Object.keys(roomData);
      selectedId=entries[0]||null;
    }else if(roomData[currentUser]) sheet=roomData[currentUser].sheet||freshSheet();
    render();
    OBR.room.onMetadataChange(async meta=>{
      roomData=meta[KEY]&&typeof meta[KEY]==="object"?meta[KEY]:{};
      if(!isGM()) sheet=roomData[currentUser]?.sheet||sheet;
      render();
    });
    OBR.party.onChange(async players=>{
      partyPlayers=players;
      if(isGM()){await loadRoomData();render();}
    });
  });
}
start().catch(err=>{
  $("#main").innerHTML=`<section class="panel error"><h2>Não foi possível iniciar</h2><p>${esc(err?.message||err)}</p><p>Abra esta extensão dentro de uma sala do Owlbear Rodeo.</p></section>`;
});
