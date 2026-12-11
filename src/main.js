import OBR from "@owlbear-rodeo/sdk";
import "./style.css";

const NS = "com.mundodecultivo.sheet";
const KEY = `${NS}/room-data`;
const SHEETS_KEY = `${NS}/sheets-config`;
const BATTLE_KEY = `${NS}/initiative-state`;
const MASTER_DATA_KEY = "__master_data__";
const XP_TASKS = [
  ["Participou de uma nova sessão",1],["Enfrentou um desafio fácil",1],
  ["Enfrentou um desafio médio",2],["Enfrentou um desafio difícil",3],
  ["Interpretou o personagem (Roleplay)",0],["Buscou desenvolver uma das 1001 Artes",1],
  ["Explorou o mundo ou novos locais",1],["Sobreviveu a uma situação de quase morte",1],
  ["Evento marcante",0]
];
const FIRST_REALM_STAGES=[
  {name:"Paisagem Profunda",xp:3,qi:5,benefits:["Entrada no Reino Embrionário: expectativa de vida de 120 anos.","Percepção de Qi: permite perceber o próprio Qi.","Fortalecimento Físico: pode gastar 1 Qi por turno para aumentar o Físico em +1, acrescido da quantidade de chakras desenvolvidos."]},
  {name:"Lustre Radiante",xp:2,qi:1,benefits:[]},
  {name:"Giro Celestial",xp:4,qi:1,benefits:["Dantian Central despertado.","Concentração de Qi: pode concentrar Qi em uma parte do corpo, ao custo de 1 Qi por turno.","Percepção de Orifícios Espirituais por contato físico direto com as costas de outra pessoa."]},
  {name:"Essência Azul",xp:3,qi:1,benefits:[]},
  {name:"Capital de Jade",xp:5,qi:1,benefits:["Dantian Superior despertado.","Sentido espiritual com alcance de 1 metro de raio: percebe o ambiente e identifica estágios de cultivo iguais ou inferiores, salvo ocultação.","Circulação Natural de Qi: +1 Físico, +1 Mente e +1 Destreza; permite usar feitiços simples, artes e técnicas que exigem controle de Qi."]},
  {name:"Origem Espiritual",xp:2,qi:1,benefits:[]}
];
const INVENTORY_TYPES=["Arma","Minério","Material","Erva","Armadura","Capacete","Luvas","Botas","Calça","Caldeirão","Ferramenta","Pílula","Acessório","Bolsa","Outros"];
const BASE_EQUIPMENT_TYPES=new Set(["Arma","Capacete","Armadura","Calça","Luvas","Botas","Bolsa","Acessório"]);
const ITEM_DAMAGE_TYPES=["d4","d6","d8","d10","d12","d20","d100"];
const PROFICIENCY_DAMAGE_MULTIPLIERS=[0.25,0.5,0.75,1,1.1,1.25,1.5,2,2.5,3];
function allInventoryTypes(){const custom=masterData().inventoryTypes||[];return [...new Set([...INVENTORY_TYPES,...custom])];}
function defaultEquipmentRules(){return Object.fromEntries(allInventoryTypes().map(type=>[type,{enabled:BASE_EQUIPMENT_TYPES.has(type),limit:type==="Acessório"?2:1}]));}
function normalizeEquipmentRules(rules){const defaults=defaultEquipmentRules();for(const type of allInventoryTypes()){const old=rules?.[type];if(typeof old==="number")defaults[type]={enabled:old>0,limit:Math.max(0,old)};else if(old&&typeof old==="object")defaults[type]={enabled:old.enabled===undefined?defaults[type].enabled:!!old.enabled,limit:Math.max(0,Math.floor(n(old.limit??defaults[type].limit)))};}return defaults;}
function sameItemType(a,b){return catalogName(a)===catalogName(b);}
function parseDamageDice(value){if(Array.isArray(value))return value.filter(x=>ITEM_DAMAGE_TYPES.includes(x?.die)&&n(x.count)>0).map(x=>({count:Math.max(1,Math.floor(n(x.count))),die:x.die}));return String(value||"").split(/[+,;]/).map(part=>{const match=part.trim().match(/^(\d+)\s*(d(?:4|6|8|10|12|20|100))$/i);return match?{count:Number(match[1]),die:match[2].toLowerCase()}:null;}).filter(Boolean);}
function formatDamageDice(value){return parseDamageDice(value).map(x=>`${x.count}${x.die}`).join(" + ");}
async function requestDicePlusRoll(diceNotation){
  const source=NS,requestId=crypto.randomUUID(),playerId=await OBR.player.getId(),playerName=await OBR.player.getName();
  const ready=await new Promise(resolve=>{
    const unsubscribe=OBR.broadcast.onMessage("dice-plus/isReady",event=>{const data=event.data;if(data?.requestId===requestId&&data.ready){unsubscribe();resolve(true);}});
    OBR.broadcast.sendMessage("dice-plus/isReady",{requestId,timestamp:Date.now()},{destination:"ALL"});
    setTimeout(()=>{unsubscribe();resolve(false);},1000);
  });
  if(!ready){alert("Dice+ não respondeu. Confira se a extensão Dice+ está instalada e ativada nesta sala do Owlbear Rodeo.");return;}
  const rollId=crypto.randomUUID();
  return new Promise((resolve,reject)=>{
    let finished=false;
    const cleanup=()=>{clearTimeout(timer);unsubscribeResult();unsubscribeError();};
    const finish=(error,result)=>{if(finished)return;finished=true;cleanup();error?reject(error):resolve(result);};
    const unsubscribeResult=OBR.broadcast.onMessage(`${source}/roll-result`,event=>{if(event.data?.rollId===rollId)finish(null,event.data);});
    const unsubscribeError=OBR.broadcast.onMessage(`${source}/roll-error`,event=>{if(event.data?.rollId===rollId&&!event.data.warning)finish(new Error(event.data.error?.message||event.data.error||"O Dice+ recusou a rolagem."));});
    const timer=setTimeout(()=>finish(new Error("Tempo esgotado esperando o resultado do Dice+.")),60000);
    OBR.broadcast.sendMessage("dice-plus/roll-request",{
      rollId,playerId,playerName,rollTarget:"everyone",diceNotation,showResults:false,timestamp:Date.now(),source
    },{destination:"ALL"}).catch(error=>finish(error));
  });
}
function optionValue(option){return Array.isArray(option)?option[0]:option;}
function optionLabel(option){return Array.isArray(option)?option[1]:option;}

const defaultSheet = () => ({
  name:"", age:"", sex:"", appearance:"",
  identityLocked:false,
  playerCanEditPv:false, playerCanEditQi:false,
  attrs:{fisico:5,mente:5,destreza:5,vontade:5}, temporaryBonuses:{fisico:0,mente:0,destreza:0,vontade:0}, attributeBudget:5, attributeLocked:false, destinyBonus:0, skillBudget:0,
  resources:{pv:10,pvMax:10,qi:0,qiMax:0,destiny:10},
  cultivation:{realm:"Reino Embrionário",stage:"",method:"Só no segundo reino",qiType:"Só no segundo reino",spiritualSense:"só no quinto estágio do primeiro reino",unlockedBenefits:[]},
  skills:[], specialSkills:[], specialSkillsVisible:false, traits:[], destinySuggestionsLocked:false,
  collections:{martialArts:[],forms:[],techniques:[],magic:[],recipes:[]},
  collectionVisible:{martialArts:false,forms:false,techniques:false,magic:false,recipes:false},
  recipeTypes:["Forja","Alquimia","Talismãs","Formações"],inventory:[],equipmentRules:defaultEquipmentRules(),
  xp:{earned:0,spent:0,adjustment:0,checks:XP_TASKS.map(()=>false), history:[]},
  notes:""
});
let currentUser, currentName="", role, roomData={}, lastSyncedRoomData={}, dirtyBase=null, hasUnsavedChanges=false, sheetsConfig=null, sheetsVersionSupported=true, sheetsPoll=null, sheetsPollBusy=false, sheetsStatus="", selectedId=null, selectedIndependentId=null, sheet=null, isReady=false, partyPlayers=[], gmTab="characters", masterCatalogType="destiny", roomWriteQueue=Promise.resolve(), sidePanelOpen=null, sidePopoverExpanded=false, actionWidthQueue=Promise.resolve(), appView="launcher", lastCombatRoll=null;

const $ = (s,root=document)=>root.querySelector(s);
const esc = (v="")=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const n = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const isGM = ()=>role==="GM";
const playerLabel = p => p?.name || p?.id || "Jogador";

function freshSheet(){ return defaultSheet(); }
function isFirstRealmName(value){return String(value||"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").includes("reino embrion");}
function firstRealmStageIndex(value){
  const text=String(value||"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR");
  if(!text)return 0;
  const namedStage=FIRST_REALM_STAGES.findIndex(stage=>text.includes(stage.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR")));
  if(namedStage>=0)return namedStage+1;
  if(/^(?:0|zero|inicio|inicial|embrionario)$/.test(text))return 0;
  const numeric=text.match(/\bc([1-6])\b|\b([1-6])\s*(?:º|°|o)?\s*(?:chakra|estagio)\b|\b(?:chakra|estagio)\s*([1-6])\b|^([1-6])\s*(?:º|°|o)?$/);
  if(numeric)return Number(numeric[1]||numeric[2]||numeric[3]||numeric[4]);
  const ordinals={primeiro:1,primeira:1,segundo:2,segunda:2,terceiro:3,terceira:3,quarto:4,quarta:4,quinto:5,quinta:5,sexto:6,sexta:6};
  const word=text.match(/\b(primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|sext[oa])\b/);
  return word?ordinals[word[1]]??null:null;
}
async function loadRoomData(){
  const meta = await OBR.room.getMetadata();
  sheetsConfig=meta[SHEETS_KEY]&&typeof meta[SHEETS_KEY]==="object"?meta[SHEETS_KEY]:null;
  if(sheetsConfig){try{roomData=await readSheetsRoom(sheetsConfig);}catch(error){roomData={};sheetsStatus=`Falha na sincronização: ${error.message||error}`;}}else roomData=meta[KEY]&&typeof meta[KEY]==="object"?meta[KEY]:{};
  if(sheetsConfig)startSheetsPolling();
  lastSyncedRoomData=copyJSON(roomData)||{};
  if(!Object.keys(roomData).length){const old=(await OBR.scene.getMetadata())[KEY];if(old&&typeof old==="object"){roomData=old;markDirty();}}
}
function sheetsApiUrl(config){return config.endpoint.replace(/\/+$/ ,"");}
function sheetsJsonp(config){return new Promise((resolve,reject)=>{const callback=`__sheet_cb_${crypto.randomUUID().replaceAll("-","")}`,script=document.createElement("script"),timer=setTimeout(()=>finish(new Error("Tempo esgotado ao ler o Google Sheets.")),15000);const finish=(error,result)=>{clearTimeout(timer);delete window[callback];script.remove();error?reject(error):resolve(result);};window[callback]=result=>finish(null,result);script.onerror=()=>finish(new Error("Não foi possível acessar o Apps Script. Confira o link publicado."));script.src=`${sheetsApiUrl(config)}?action=load&room=${encodeURIComponent(config.roomCode)}&callback=${callback}&_=${Date.now()}`;document.head.appendChild(script);});}
async function readSheetsRoom(config){const result=await sheetsJsonp(config);if(!result?.ok)throw new Error(result?.error||"O Apps Script não conseguiu carregar a ficha.");if(result.version!==2){sheetsVersionSupported=false;throw new Error("Atualize o Apps Script com a versão 2 do Code.gs e publique uma nova versão antes de sincronizar.");}sheetsVersionSupported=true;sheetsStatus="Sincronizado com Google Sheets";return result.data&&typeof result.data==="object"?result.data:{};}
function startSheetsPolling(){clearInterval(sheetsPoll);if(!sheetsConfig)return;sheetsPoll=setInterval(async()=>{if(sheetsPollBusy)return;sheetsPollBusy=true;try{const remote=await readSheetsRoom(sheetsConfig);if(hasUnsavedChanges){sheetsStatus="Há mudanças pendentes. Clique em Salvar mudanças para gravá-las.";}else if(JSON.stringify(remote)!==JSON.stringify(roomData)){roomData=remote;lastSyncedRoomData=copyJSON(remote)||{};if(!isGM())sheet=roomData[currentUser]?.sheet||sheet;render();}else lastSyncedRoomData=copyJSON(remote)||{};const status=$(".sheets-config-row span");if(status)status.textContent=sheetsStatus;updateSaveBar();}catch(error){sheetsStatus=`Falha na sincronização: ${error.message||error}`;const status=$(".sheets-config-row span");if(status)status.textContent=sheetsStatus;}finally{sheetsPollBusy=false;}},5000);}
function sheetsRecordMap(data={}){const records=copyJSON(data)||{},master=records[MASTER_DATA_KEY];if(master&&typeof master==="object"){const independent=Array.isArray(master.independent)?master.independent:[];delete master.independent;records[MASTER_DATA_KEY]=master;for(const record of independent)if(record?.id)records[`independent:${record.id}`]=record;}return records;}
function sheetsChangedRecords(data,base={}){const current=sheetsRecordMap(data),previous=sheetsRecordMap(base),changed={};for(const id of new Set([...Object.keys(current),...Object.keys(previous)])){if(JSON.stringify(current[id])===JSON.stringify(previous[id]))continue;changed[id]=Object.hasOwn(current,id)?current[id]:null;}return changed;}
function postSheetsRoom(config,payload,action="save",base={}){return new Promise((resolve,reject)=>{const nonce=crypto.randomUUID(),frame=document.createElement("iframe"),form=document.createElement("form"),timer=setTimeout(()=>finish(new Error("Tempo esgotado ao salvar no Google Sheets. Confira se a versão atual do Apps Script foi implantada.")),20000);frame.name=`sheets-write-${nonce}`;frame.hidden=true;form.hidden=true;form.method="POST";form.action=sheetsApiUrl(config);form.target=frame.name;const params={action,room:config.roomCode,requestId:nonce};if(action==="save")params.data=JSON.stringify(sheetsChangedRecords(payload,base));for(const [name,value] of Object.entries(params)){const input=document.createElement("input");input.type="hidden";input.name=name;input.value=value;form.appendChild(input);}const onMessage=event=>{if(event.data?.source!=="cultivation-sheets"||event.data?.requestId!==nonce)return;event.data.ok?finish(null):finish(new Error(event.data.error||"O Apps Script recusou a gravação."));};const finish=(error)=>{clearTimeout(timer);window.removeEventListener("message",onMessage);form.remove();frame.remove();error?reject(error):(sheetsStatus=action==="clear"?"Dados apagados do Google Sheets":"Salvo no Google Sheets",resolve());};window.addEventListener("message",onMessage);document.body.append(frame,form);form.submit();});}
async function configureSheets(){
  const input=prompt("Cole a URL do Apps Script publicado como app da Web (termina em /exec):",sheetsConfig?.endpoint||"");if(!input?.trim())return;
  const endpoint=input.trim().replace(/\/+$/ ,"");let parsed;try{parsed=new URL(endpoint);}catch{alert("Informe uma URL válida do Apps Script.");return;}if(parsed.protocol!=="https:"||!endpoint.includes("/exec")){alert("Use a URL HTTPS publicada do Apps Script, terminada em /exec.");return;}
  const config={endpoint,roomCode:sheetsConfig?.roomCode||crypto.randomUUID()};
  try{const result=await sheetsJsonp(config);if(!result?.ok)throw new Error(result?.error||"Falha ao ler a sala no Apps Script.");if(result.version!==2)throw new Error("Atualize o Apps Script com a versão 2 do Code.gs e publique uma nova versão antes de sincronizar.");sheetsVersionSupported=true;if(result.data&&Object.keys(result.data).length){if(!confirm("Já existem dados para esta sala no Google Sheets. Carregar esses dados no lugar da cópia do Owlbear?"))return;roomData=result.data;}else await postSheetsRoom(config,roomData);sheetsConfig=config;lastSyncedRoomData=copyJSON(roomData)||{};hasUnsavedChanges=false;dirtyBase=null;sheetsStatus="Conectado ao Google Sheets";await OBR.room.setMetadata({[KEY]:{},[SHEETS_KEY]:config});startSheetsPolling();render();}
  catch(error){alert(`Não foi possível conectar ao Google Sheets: ${error.message||error}`);}
}
async function saveRoomData(base=lastSyncedRoomData){
  if(sheetsConfig){if(!sheetsVersionSupported)throw new Error("Atualize e publique a versão 2 do Apps Script antes de salvar.");const payload=copyJSON(roomData);roomWriteQueue=roomWriteQueue.catch(()=>{}).then(()=>postSheetsRoom(sheetsConfig,payload,"save",base||{}));await roomWriteQueue;return;}
  const data=masterData(),measure=()=>new TextEncoder().encode(JSON.stringify(roomData)).length;
  const bytes=measure();
  if(bytes>15000)throw new Error(`A ficha e os dados compartilhados ocupam ${Math.ceil(bytes/1024)} KB. O Owlbear permite até 16 KB de metadados por sala. Exporte fichas ou remova registros para liberar espaço.`);
  const payload=copyJSON(roomData);
  roomWriteQueue=roomWriteQueue.catch(()=>{}).then(()=>OBR.room.setMetadata({[KEY]:payload}));
  await roomWriteQueue;
}
function markDirty(){
  if(!hasUnsavedChanges)dirtyBase=copyJSON(lastSyncedRoomData)||{};
  hasUnsavedChanges=true;
  sheetsStatus="Há mudanças pendentes de salvar.";
  updateSaveBar();
}
function updateSaveBar(){
  const bar=$("#save-changes-bar");if(!bar)return;
  bar.hidden=!hasUnsavedChanges;
  const status=$("#save-changes-status");if(status)status.textContent=hasUnsavedChanges?(sheetsStatus.startsWith("Falha ao salvar:")?sheetsStatus:"Há mudanças que ainda não foram salvas."):(sheetsStatus||"Tudo salvo.");
}
function saveChangesBar(){const status=hasUnsavedChanges&&sheetsStatus.startsWith("Falha ao salvar:")?sheetsStatus:"Há mudanças que ainda não foram salvas.";return `<div class="save-changes-bar" id="save-changes-bar" ${hasUnsavedChanges?"":"hidden"}><span id="save-changes-status">${esc(hasUnsavedChanges?status:sheetsStatus||"Tudo salvo.")}</span><button class="primary" id="save-changes" ${hasUnsavedChanges?"":"disabled"}>Salvar mudanças</button></div>`;}
async function commitChanges(){
  if(!hasUnsavedChanges)return;
  const button=$("#save-changes");if(button){button.disabled=true;button.textContent="Salvando…";}
  try{
    const remote=sheetsConfig?await readSheetsRoom(sheetsConfig):((await OBR.room.getMetadata())[KEY]||{}),base=dirtyBase||{},local=copyJSON(roomData)||{},merged=copyJSON(remote)||{};
    for(const key of new Set([...Object.keys(base),...Object.keys(local)])){
        if(JSON.stringify(base[key])===JSON.stringify(local[key]))continue;
        if(Object.hasOwn(local,key))merged[key]=local[key];else delete merged[key];
    }
    roomData=merged;
    await saveRoomData(dirtyBase||{});lastSyncedRoomData=copyJSON(roomData)||{};dirtyBase=null;hasUnsavedChanges=false;
    sheetsStatus=sheetsConfig?"Salvo no Google Sheets.":"Salvo no Owlbear Rodeo.";
    render();
  }catch(error){
    sheetsStatus=`Falha ao salvar: ${error.message||error}`;render();
  }
}
function currentRecord(){ return roomData[currentUser] || null; }
function masterData(){const data=roomData[MASTER_DATA_KEY] ||= {independent:[],catalog:{},recipeTypes:["Forja","Alquimia","Talismãs","Formações"]};delete data.changeLog;data.independent ||= [];data.catalog ||= {};data.recipeTypes ||= ["Forja","Alquimia","Talismãs","Formações"];data.inventoryTypes ||= [];return data;}
function initiativeCandidates(){
  const players=Object.entries(roomData).filter(([id,r])=>id!==MASTER_DATA_KEY&&r?.sheet&&r?.ownerId&&String(r.combatMark||"").trim()).map(([id,r])=>({id,playerId:id,independent:false,name:r.sheet.name||r.ownerName||"Personagem",mark:String(r.combatMark||""),dex:effectiveAttribute(r.sheet,"destreza")}));
  const independent=masterData().independent.filter(r=>r?.sheet&&String(r.combatMark||"").trim()).map(r=>({id:"independent:"+r.id,sheetId:r.id,independent:true,name:r.sheet.name||"Ficha independente",mark:String(r.combatMark||""),dex:effectiveAttribute(r.sheet,"destreza")}));
  return [...players,...independent];
}
function activeRecord(){ return isGM() ? (gmTab==="master"?null:gmTab==="independent"?masterData().independent.find(x=>x.id===selectedIndependentId):roomData[selectedId]) : roomData[currentUser]; }
function activeSheet(){ return activeRecord()?.sheet || freshSheet(); }
function editableSheet(){ if(isGM())return activeRecord()?.sheet; const own=currentRecord()?.sheet;if(own)sheet=own;return sheet; }
function catalogName(v){return String(v||"").trim().toLocaleLowerCase("pt-BR");}
const ITEM_EFFECT_TRIGGERS=[["none","Sem efeito automático"],["owned","Enquanto estiver no inventário"],["equipped","Enquanto estiver equipado"],["consume","Ao consumir"]];
const ITEM_EFFECT_STATS=[["attrs.fisico","Físico"],["attrs.mente","Mente"],["attrs.destreza","Destreza"],["attrs.vontade","Força de Vontade"],["resources.pv","PV atual"],["resources.pvMax","PV máximo"],["resources.qi","Qi atual"],["resources.qiMax","Qi máximo"]];
const ATTRIBUTE_FIELDS=[["fisico","Físico"],["mente","Mente"],["destreza","Destreza"],["vontade","Força de Vontade"]];
function proficiencyOptions(){const catalogs=masterData().catalog||{};return [...new Map([...(catalogs.skills||[]),...(catalogs.specialSkills||[])].filter(x=>x?.name?.trim()).map(x=>[catalogName(x.name),x.name.trim()])).values()];}
function specializationText(item){return Array.isArray(item.specializations)?item.specializations.filter(Boolean).join(" · "):"";}
function specializationChecks(scope,index=null,selected=[]){const choices=proficiencyOptions();if(!choices.length)return '<small class="muted">Cadastre proficiências na ficha mestra para poder atribuí-las.</small>';return `<div class="field category-field specialization-field"><details><summary>Especialização (opcional)${selected.length?` · ${selected.length} selecionada(s)`:""}</summary><div class="specialization-options">${choices.map(name=>{const attr=scope==="new"?'data-new-specialization':scope==="catalog"?`data-catalog-specialization="${index}" data-specialization`: `data-inventory-specialization="${index}" data-specialization`;return `<label><input type="checkbox" ${selected.includes(name)?"checked":""} ${attr}="${esc(name)}">${esc(name)}</label>`;}).join("")}</div></details></div>`;}
function weaponAttributeText(item){const selected=Array.isArray(item?.weaponAttributes)?item.weaponAttributes:[];return ATTRIBUTE_FIELDS.filter(([key])=>selected.includes(key)).map(([,label])=>label).join(" · ");}
function weaponAttributeChecks(scope,index=null,selected=[]){const attr=scope==="new"?'data-new-weapon-attribute':scope==="catalog"?`data-catalog-weapon-attribute="${index}" data-weapon-attribute`:`data-inventory-weapon-attribute="${index}" data-weapon-attribute`;const hidden=scope==="new"?(!sameItemType($("#new-catalog-type")?.value,"Arma")?"hidden":""):"";return `<div class="field category-field weapon-attribute-field" ${scope==="new"?'id="new-weapon-attributes"':''} ${hidden}><span>Atributos da arma (opcional)</span><div class="category-checks">${ATTRIBUTE_FIELDS.map(([key,label])=>`<label><input type="checkbox" ${selected.includes(key)?"checked":""} ${attr}="${key}">${label}</label>`).join("")}</div></div>`;}
function addCatalogEntry(type,item){
  const data=masterData();data.catalog ||= {};data.catalog[type] ||= [];
  const name=catalogName(item?.name);if(!name)return;
  if(type==="inventory"){const weaponAttributes=Array.isArray(item.weaponAttributes)?item.weaponAttributes:[];item={...item,type:allInventoryTypes().includes(item.type)?item.type:"Outros",specializations:Array.isArray(item.specializations)?item.specializations:[],weaponAttributes:sameItemType(item.type,"Arma")?weaponAttributes.filter(key=>ATTRIBUTE_FIELDS.some(([field])=>field===key)):[],quantityEditable:!!item.quantityEditable,effectTrigger:item.effectTrigger||"none",effectStat:item.effectStat||"attrs.fisico",effectAmount:n(item.effectAmount),damageDice:parseDamageDice(item.damageDice)};}
  if(data.catalog[type].some(x=>catalogName(x.name)===name))return;
  data.catalog[type].push(structuredClone(item));
}
const CATALOG_SCHEMAS={
  destiny:[["name","Nome"],["effect","Efeito","textarea"],["kind","Tipo","select",["positive","negative"]],["cost","Pontos de Destino","number"]],
  skills:[["name","Nome"],["level","Nível","number"],["categories","Categorias","categories"],["notes","Descrição","textarea"]],
  specialSkills:[["name","Nome"],["level","Nível","number"],["categories","Categorias","categories"],["notes","Descrição","textarea"]],
  martialArts:[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],
  forms:[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],
  techniques:[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],
  magic:[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],
  recipes:[["kind","Tipo de receita","select",["Forja","Alquimia","Talismãs","Formações"]],["name","Nome"],["ingredients","Ingredientes","textarea"],["degree","Grau"],["description","Descrição","textarea"]],
  inventory:[["name","Nome"],["type","Tipo","select",INVENTORY_TYPES],["weaponAttributes","Atributos da arma","weaponAttributes"],["specializations","Especialização (proficiências)","multi",[]],["quantity","Quantidade","number"],["quantityEditable","Jogador pode alterar quantidade","toggle"],["realm","Reino"],["description","Descrição","textarea"],["effectTrigger","Ativar efeito","select",ITEM_EFFECT_TRIGGERS],["effectStat","Status afetado","select",ITEM_EFFECT_STATS],["effectAmount","Alteração","number"],["damageVisible","Mostrar dados de dano","toggle"],["damageDice","Dados de dano","dice"],["armorClassVisible","Mostrar classe de armadura","toggle"],["armorClass","Classe de armadura","number"]]
};
const PROFICIENCY_CATEGORIES=["Combate","Utilitária","Produtiva"];
function proficiencyCategoryChecks(index=null,selected=[]){return `<div class="field category-field"><span>Categorias (selecione uma ou mais)</span><div class="category-checks">${PROFICIENCY_CATEGORIES.map(category=>`<label><input type="checkbox" ${selected.includes(category)?"checked":""} ${index===null?`data-new-category="${category}"`:`data-catalog-category="${index}" data-category="${category}"`}>${category}</label>`).join("")}</div></div>`;}
const CATALOG_TITLES={destiny:"Características de Destino",skills:"Artes e proficiências",specialSkills:"Proficiências especiais",martialArts:"Artes marciais",forms:"Formas",techniques:"Técnicas",magic:"Magias",recipes:"Receitas",inventory:"Itens de inventário"};
function syncCatalogFromSheet(s){
  if(!s)return;
  (s.traits||[]).filter(x=>x.status==="approved").forEach(x=>addCatalogEntry("destiny",x));
  (s.skills||[]).filter(x=>x.status==="approved").forEach(x=>addCatalogEntry("skills",x));
  (s.specialSkills||[]).filter(x=>x.status==="approved").forEach(x=>addCatalogEntry("specialSkills",x));
  for(const key of ["martialArts","forms","techniques","magic","recipes"])(s.collections?.[key]||[]).forEach(x=>addCatalogEntry(key,x));
  (s.inventory||[]).filter(x=>!x.sessionItem).forEach(x=>addCatalogEntry("inventory",x));
}
function inventoryNames(s){return new Set((s.inventory||[]).filter(x=>!x.sessionItem).map(x=>catalogName(x.name)).filter(Boolean));}
function itemEffectText(item){const trigger=(ITEM_EFFECT_TRIGGERS.find(([key])=>key===(item.effectTrigger||"none"))||ITEM_EFFECT_TRIGGERS[0])[1],stat=(ITEM_EFFECT_STATS.find(([key])=>key===(item.effectStat||"attrs.fisico"))||ITEM_EFFECT_STATS[0])[1],amount=n(item.effectAmount);return trigger==="Sem efeito automático"||!amount?"":`${trigger}: ${amount>0?"+":""}${amount} ${stat}`;}
function itemCombatText(item){return [sameItemType(item.type,"Arma")?`Atributo: ${weaponAttributeText(item)||"Físico (padrão)"}`:"",item.damageVisible&&parseDamageDice(item.damageDice).length?`Dano: ${formatDamageDice(item.damageDice)}`:"",item.armorClassVisible&&n(item.armorClass)?`Classe de armadura: ${n(item.armorClass)}`:""].filter(Boolean).join(" · ");}
function activeItemBonuses(s){const totals={...(s.permanentBonuses||{})};for(const item of s.inventory||[]){const trigger=item.effectTrigger,active=trigger==="owned"&&n(item.quantity)>0||trigger==="equipped"&&item.equipped;if(!active||!ITEM_EFFECT_STATS.some(([key])=>key===item.effectStat))continue;totals[item.effectStat]=(totals[item.effectStat]||0)+n(item.effectAmount)*(trigger==="owned"?n(item.quantity):1);}return totals;}
function effectiveAttribute(s,key){return n(s?.attrs?.[key])+n(activeItemBonuses(s||{})[`attrs.${key}`])+n(s?.temporaryBonuses?.[key]);}
function setSheetStat(s,path,amount){const [group,key]=path.split(".");if(!["attrs","resources"].includes(group)||!Object.hasOwn(s[group]||{},key))return false;s[group][key]=n(s[group][key])+amount;return true;}
function applyConsumedItemEffect(s,item){const amount=n(item.effectAmount),path=item.effectStat||"";if(!amount)return true;if(path.startsWith("attrs.")){if(!ITEM_EFFECT_STATS.some(([key])=>key===path))return false;s.permanentBonuses||={};s.permanentBonuses[path]=n(s.permanentBonuses[path])+amount;return true;}return setSheetStat(s,path,amount);}
function copyJSON(value){return value==null?value:JSON.parse(JSON.stringify(value));}
function sheetSnapshotKey(recordId){return isGM()&&gmTab==="independent"?`ind:${recordId}`:String(recordId);}
function addExistingControl(type,s,target){
  const list=masterData().catalog[type]||[],owned=inventoryNames(s),already=target==="inventory"?new Set():new Set((target==="traits"?s.traits:target==="skills"?s.skills:target==="specialSkills"?s.specialSkills:target==="inventory"?s.inventory:s.collections[target]||[]).map(x=>catalogName(x.name)));
  const eligible=list.map((item,index)=>({item,index})).filter(({item})=>(isGM()||owned.has(catalogName(item.name)))&&(!already.has(catalogName(item.name))||target==="inventory"));
  return `<div class="existing-entry"><select data-existing-select="${type}" data-target="${target}" ${eligible.length?"":"disabled"}><option value="">${eligible.length?"Adicionar algo já existente…":"Nenhum registro disponível"}</option>${eligible.map(({item,index})=>`<option value="${index}">${esc(item.name)}</option>`).join("")}</select><button class="secondary" data-add-existing="${type}" data-target="${target}" ${eligible.length?"":"disabled"}>Adicionar existente</button></div>`;
}
function field(label,key,value,type="text",attrs=""){
  return `<label class="field"><span>${label}</span><input data-path="${key}" type="${type}" value="${esc(value??"")}" ${attrs}></label>`;
}
function resourceField(label,key,value,disabled=""){
  return `<label class="field resource-field"><span>${label}</span><input data-resource-value="${key}" type="number" value="${n(value)}" ${disabled}></label>`;
}
function section(title,body,sub=""){
  return `<section class="panel"><div class="section-head"><h2>${title}</h2>${sub?`<small>${sub}</small>`:""}</div>${body}</section>`;
}
function rowMenu(editButton,deleteButton){return `<details class="row-menu"><summary title="Ações">⋮</summary><div>${editButton}${deleteButton}</div></details>`;}
function collectionSection(s,key,title,fields,readonly,defaults,options={}){
  const gm=isGM()&&!readonly, visible=s.collectionVisible[key]===true;
  if(!gm&&!visible)return "";
  const rows=(s.collections[key]||[]).map((item,i)=>{const displayName=item.name||item.kind||"Novo registro";const summary=fields.filter(([field])=>field!=="name").map(([field,label])=>item[field]?`<div><b>${esc(label)}:</b> ${esc(item[field])}</div>`:"").join("");return `<div class="collection-row sheet-item"><div class="collection-summary"><b>${esc(displayName)}</b>${summary?`<details class="compact-details"><summary>Ver detalhes</summary><div>${summary}</div></details>`:""}</div>${gm?rowMenu('<button type="button" data-row-edit>Editar</button>',`<button type="button" data-collection-remove="${key}" data-index="${i}">Excluir</button>`):""}<div class="row-editor">${fields.map(([field,label,type="text"])=>{
    const disabled=gm?"":'disabled';
    if(type==="textarea")return `<label class="field"><span>${label}</span><textarea data-collection="${key}" data-index="${i}" data-key="${field}" rows="2" ${disabled}>${esc(item[field]||"")}</textarea></label>`;
    if(type==="select")return `<label class="field"><span>${label}</span><select data-collection="${key}" data-index="${i}" data-key="${field}" ${disabled}>${(field==="kind"?s.recipeTypes:options[field]||[]).map(x=>`<option ${item[field]===x?"selected":""}>${esc(x)}</option>`).join("")}</select></label>`;
    return `<label class="field"><span>${label}</span><input data-collection="${key}" data-index="${i}" data-key="${field}" value="${esc(item[field]||"")}" ${type==="number"?'type="number" min="0"':''} ${disabled}></label>`;
  }).join("")}</div></div>`;}).join("");
  const visibility=gm?`<button class="secondary" data-toggle-collection="${key}">${visible?"Ocultar dos jogadores":"Permitir que jogadores vejam"}</button>`:"";
  const add=gm?`<button class="secondary" data-collection-add="${key}">+ Adicionar</button>`:"";
  const existing=addExistingControl(key,s,key);
  return section(title,`${visibility}${rows||'<p class="muted">Nenhum registro.</p>'}${add}${existing}`);
}
const COLLECTION_SIDE_CONFIG={martialArts:["Artes marciais","martial-arts"],forms:["Formas","forms"],techniques:["Técnicas","techniques"],magic:["Magias","magic"],recipes:["Receitas","recipes"]};
function collectionSidePanel(s,key,fields,defaults,readonly,options={}){
  const [title,icon]=COLLECTION_SIDE_CONFIG[key],allowed=isGM()&&!readonly||s.collectionVisible[key]===true;
  if(readonly||!allowed)return "";
  const content=collectionSection(s,key,title,fields,readonly,defaults,options);
  const glyph={"martial-arts":'<path d="m4 4 16 16M20 4 4 20M7 3l4 4M13 17l4 4M17 3l4 4M3 17l4 4"/>',forms:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="10" cy="18" r="1"/>',techniques:'<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>',magic:'<path d="m12 2 2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z"/><path d="M19 16v5M16.5 18.5h5"/>',recipes:'<path d="M6 3h12v18H6zM9 7h6M9 11h6M9 15h4"/>'}[icon];
  return `<button class="sheet-side-tab collection-side-tab collection-tab-${key}" data-open-side-panel="${key}" aria-label="${title}" title="${title}"><svg viewBox="0 0 24 24" aria-hidden="true">${glyph}</svg></button><aside class="sheet-side-panel collection-side-panel" id="${key}-panel" data-side-panel="${key}" hidden><div class="equipment-drawer-head"><div><div class="eyebrow">PERSONAGEM</div><h2>${title}</h2></div><button class="icon-btn" data-close-side-panel aria-label="Fechar">×</button></div><div class="side-panel-content" data-side-panel-content="${key}">${content}</div></aside>`;
}
function attrCard(key,label,value,locked=false,min=3){
  return `<label class="attr"><span>${label}</span><input data-path="attrs.${key}" type="number" min="${n(min)}" max="99" value="${n(value)}" ${locked?"disabled":""}></label>`;
}
function gmNavigation(){return `<nav class="gm-tabs"><button data-gm-tab="characters" class="${gmTab==="characters"?"active":""}">Fichas dos jogadores</button><button data-gm-tab="independent" class="${gmTab==="independent"?"active":""}">Fichas independentes</button><button data-gm-tab="master" class="${gmTab==="master"?"active":""}">Ficha mestra</button></nav>`;}
function renderTransferTools(){return `<section class="panel transfer-tools"><div class="section-head"><h2>Importar e exportar fichas</h2><small>Disponível apenas para o mestre</small></div><div class="transfer-actions"><button class="secondary" id="export-selected" ${activeRecord()?"":"disabled"}>Exportar ficha selecionada</button><button class="secondary" id="export-all">Exportar todas as fichas</button><button class="secondary" id="choose-import">Importar ficha(s)</button><input id="import-sheets" type="file" accept="application/json,.json" multiple hidden></div></section>`;}
function renderEquipmentPanel(s,readonly){
  if(readonly)return "";
  const rules=normalizeEquipmentRules(s.equipmentRules),types=allInventoryTypes().filter(type=>isGM()||rules[type].enabled||(s.inventory||[]).some(item=>sameItemType(item.type,type)&&item.equipped));
  const categories=types.map(type=>{const rule=rules[type],equipped=(s.inventory||[]).map((item,index)=>({item,index})).filter(x=>sameItemType(x.item.type,type)&&x.item.equipped),available=(s.inventory||[]).map((item,index)=>({item,index})).filter(x=>sameItemType(x.item.type,type)&&!x.item.equipped&&n(x.item.quantity)>0);return `<section class="equipment-type"><div class="equipment-type-head"><b>${esc(type)}</b><small>${equipped.length} / ${rule.limit} equipado(s)</small></div>${equipped.map(({item,index})=>`<div class="equipment-item"><span><b>${esc(item.name||"Item sem nome")}</b>${itemCombatText(item)?`<small>${esc(itemCombatText(item))}</small>`:""}</span>${sameItemType(type,"Arma")&&parseDamageDice(item.damageDice).length?`<div class="weapon-actions"><button class="primary" data-combat-action="damage" data-weapon-index="${index}">Rolar dano</button><button class="secondary" data-combat-action="attack" data-weapon-index="${index}">Atacar</button></div>`:""}<button class="secondary" data-unequip-item="${index}">Remover</button></div>`).join("")||'<small class="muted">Nenhum item equipado.</small>'}${rule.enabled&&equipped.length<rule.limit?available.map(({item,index})=>`<div class="equipment-item"><span>${esc(item.name||"Item sem nome")}</span><button class="secondary" data-equip-item="${index}">Equipar</button></div>`).join(""):""}</section>`;}).join("");
  const rulesEditor=isGM()?`<details class="equipment-settings" open><summary>Configurar vagas (mestre)</summary><p class="hint">Ative os tipos permitidos e ajuste o limite de itens equipados para esta ficha.</p>${allInventoryTypes().map(type=>`<div class="equipment-rule"><label><input type="checkbox" data-equipment-enabled="${esc(type)}" ${rules[type].enabled?"checked":""}><span>${esc(type)}</span></label><input type="number" min="0" data-equipment-limit="${esc(type)}" value="${rules[type].limit}" aria-label="Limite de ${esc(type)}"></div>`).join("")}</details>`:"";
  return `<button class="equipment-tab-button sheet-side-tab" id="open-equipment" aria-label="Equipamentos" title="Equipamentos"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 14a7 7 0 0 1 14 0v4h-4l-1.5-2h-3L9 18H5v-4Z"/><path d="M8 13h8M12 9v5M12 3c-1.5 1-2.5 2.2-3 3.5M12 3c2 .7 3.4 2.2 4 4"/></svg></button><aside class="sheet-side-panel equipment-window" id="equipment-panel" data-side-panel="equipment" hidden><div class="equipment-drawer-head"><div><div class="eyebrow">PERSONAGEM</div><h2>Equipamentos</h2></div><button class="icon-btn" id="close-equipment" aria-label="Fechar">×</button></div><div class="equipment-window-content side-panel-content" data-side-panel-content="equipment">${categories||'<p class="muted">Nenhum tipo de item pode ser equipado nesta ficha.</p>'}${lastCombatRoll?renderCombatRollResult(lastCombatRoll):""}${rulesEditor}</div></aside>`;
}
function safeFileName(value){return String(value||"ficha").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9_-]+/g,"-").replace(/^-|-$/g,"").toLowerCase()||"ficha";}
function downloadJSON(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function renderIndependentTab(){
  const records=masterData().independent;
  if(!selectedIndependentId&&records.length)selectedIndependentId=records[0].id;
  const list=`<section class="panel"><div class="section-head"><h2>Fichas independentes</h2><button class="primary" id="create-independent">+ Criar ficha independente</button></div><div class="player-list">${records.map(r=>`<div class="player-choice ${selectedIndependentId===r.id?"active":""}"><button class="player-select" data-select-independent="${esc(r.id)}"><span>${esc(r.sheet?.name||"Ficha sem nome")}</span><small>Ficha do mestre</small></button><input class="combat-mark-input" maxlength="2" aria-label="Marca da ficha independente (até 2 letras ou números)" placeholder="—" value="${esc(r.combatMark||"")}" data-independent-mark="${esc(r.id)}"><button class="icon-btn" data-delete-independent="${esc(r.id)}" title="Excluir ficha">×</button></div>`).join("")||'<p class="muted">Nenhuma ficha independente criada.</p>'}</div></section>`;
  return list+(selectedIndependentId&&activeRecord()?renderSheet(activeRecord().sheet,false):'<section class="panel muted">Crie ou selecione uma ficha independente.</section>');
}
function renderMasterTab(){
  Object.entries(roomData).forEach(([id,r])=>{if(id!==MASTER_DATA_KEY&&r?.sheet)syncCatalogFromSheet(r.sheet);});
  masterData().independent.forEach(r=>syncCatalogFromSheet(r.sheet));
  const data=masterData();data.recipeTypes ||= ["Forja","Alquimia","Talismãs","Formações"];(data.catalog.inventory||[]).forEach(item=>{item.type||="Outros";item.weaponAttributes=Array.isArray(item.weaponAttributes)?item.weaponAttributes.filter(key=>ATTRIBUTE_FIELDS.some(([field])=>field===key)):[];item.effectTrigger||="none";item.effectStat||="attrs.fisico";item.effectAmount=n(item.effectAmount);item.specializations=Array.isArray(item.specializations)?item.specializations:(item.species&&proficiencyOptions().includes(item.species)?[item.species]:[]);delete item.species;});
  const type=masterCatalogType,schema=CATALOG_SCHEMAS[type],items=data.catalog[type]||[];
  const formField=([key,label,kind,opts])=>{const options=key==="kind"&&type==="recipes"?data.recipeTypes:key==="specializations"&&type==="inventory"?proficiencyOptions():key==="type"&&type==="inventory"?allInventoryTypes():opts||[];if(kind==="categories")return proficiencyCategoryChecks();if(kind==="multi")return specializationChecks("new");if(kind==="weaponAttributes")return weaponAttributeChecks("new");if(kind==="toggle")return `<label class="field checkbox-field"><input type="checkbox" id="new-catalog-${key}"><span>${label}</span></label>`;if(kind==="dice")return `<label class="field"><span>${label} (ex.: 2d6 + 1d4)</span><input id="new-catalog-${key}" placeholder="2d6 + 1d4"></label>`;if(kind==="textarea")return `<label class="field"><span>${label}</span><textarea id="new-catalog-${key}" rows="2"></textarea></label>`;if(kind==="select")return `<label class="field"><span>${label}</span><select id="new-catalog-${key}">${options.map(x=>`<option value="${esc(optionValue(x))}" ${type==="inventory"&&key==="type"&&optionValue(x)==="Outros"?"selected":""}>${esc(optionLabel(x))}</option>`).join("")}</select></label>`;return `<label class="field"><span>${label}</span><input id="new-catalog-${key}" ${kind==="number"?`type="number" min="${["skills","specialSkills"].includes(type)?1:0}" ${["skills","specialSkills"].includes(type)?'value="1"':''}`:''}></label>`;};
  const fields=schema.map(formField).join("");
  const rows=items.map((item,i)=>{const details=schema.filter(([key])=>key!=="name").map(([key,label,kind])=>{const value=key==="categories"?(item.categories||[]).join(" · "):key==="specializations"?specializationText(item):key==="weaponAttributes"?(sameItemType(item.type,"Arma")?(weaponAttributeText(item)||"Físico (padrão)"):""):kind==="toggle"?(item[key]?"Sim":"Não"):kind==="dice"?formatDamageDice(item[key]):key==="type"&&type==="inventory"?(item.type||"Outros"):item[key];return value!==undefined&&value!==""?`<div><b>${esc(label)}:</b> ${esc(value)}</div>`:"";}).join("");const editor=schema.map(([key,label,kind,opts])=>{const options=key==="kind"&&type==="recipes"?data.recipeTypes:key==="specializations"&&type==="inventory"?proficiencyOptions():key==="type"&&type==="inventory"?allInventoryTypes():opts||[];if(kind==="categories")return proficiencyCategoryChecks(i,item.categories||[]);if(kind==="multi")return specializationChecks("catalog",i,item.specializations||[]);if(kind==="weaponAttributes")return `<div data-catalog-weapon-panel="${i}" ${sameItemType(item.type,"Arma")?"":"hidden"}>${weaponAttributeChecks("catalog",i,item.weaponAttributes||[])}</div>`;if(kind==="toggle")return `<label class="field checkbox-field"><input type="checkbox" data-catalog-field="${key}" data-catalog-index="${i}" ${item[key]?"checked":""}><span>${label}</span></label>`;if(kind==="dice")return `<label class="field"><span>${label} (ex.: 2d6 + 1d4)</span><input data-catalog-field="${key}" data-catalog-index="${i}" placeholder="2d6 + 1d4" value="${esc(formatDamageDice(item[key]))}"></label>`;if(kind==="textarea")return `<label class="field"><span>${label}</span><textarea data-catalog-field="${key}" data-catalog-index="${i}" rows="2">${esc(item[key]||"")}</textarea></label>`;if(kind==="select")return `<label class="field"><span>${label}</span><select data-catalog-field="${key}" data-catalog-index="${i}">${options.map(x=>`<option value="${esc(optionValue(x))}" ${(key==="type"&&type==="inventory"?(item[key]||"Outros"):item[key])===optionValue(x)?"selected":""}>${esc(optionLabel(x))}</option>`).join("")}</select></label>`;return `<label class="field"><span>${label}</span><input data-catalog-field="${key}" data-catalog-index="${i}" ${kind==="number"?`type="number" min="${["skills","specialSkills"].includes(type)?1:0}`:''} value="${esc(key==="level"&&["skills","specialSkills"].includes(type)?Math.max(1,n(item[key])):item[key]??"")}"></label>`;}).join("");return `<div class="catalog-row sheet-item"><span class="item-main"><b>${esc(item.name||"Sem nome")}</b>${details?`<details class="compact-details"><summary>Ver detalhes</summary><div>${details}</div></details>`:""}</span>${rowMenu('<button type="button" data-row-edit>Editar</button>',`<button type="button" data-catalog-remove="${i}">Excluir</button>`)}<div class="row-editor">${editor}</div></div>`;}).join("");
  const customTypes=type==="recipes"?`<div class="recipe-types"><b>Tipos de receita:</b> ${data.recipeTypes.map(x=>`<span>${esc(x)}</span>`).join(" · ")}</div>`:type==="inventory"?`${data.inventoryTypes.length?`<div class="recipe-types"><b>Tipos personalizados:</b> ${data.inventoryTypes.map(x=>`<span>${esc(x)}</span>`).join(" · ")}</div>`:""}`:"";
  return `<section class="panel"><div class="section-head"><h2>Ficha mestra</h2><small>Catálogo compartilhado da sala</small></div><div class="sheets-config-row"><span>${esc(sheetsStatus||(sheetsConfig?"Google Sheets conectado":"Salvamento atual: Owlbear"))}</span><button class="secondary" id="configure-sheets">${sheetsConfig?"Alterar Google Sheets":"Conectar Google Sheets"}</button></div><label class="field"><span>Tipo de registro</span><select id="master-catalog-type">${Object.entries(CATALOG_TITLES).map(([key,label])=>`<option value="${key}" ${type===key?"selected":""}>${label}</option>`).join("")}</select></label><div class="grid two catalog-create">${fields}</div><button class="primary" id="master-add-catalog">+ Adicionar ao catálogo</button>${type==="recipes"?'<button class="secondary" id="add-recipe-type">+ Novo tipo de receita</button>':''}${type==="inventory"?'<button class="secondary" id="add-inventory-type">+ Novo tipo de item</button>':''}${customTypes}</section><section class="panel"><div class="section-head"><h2>${CATALOG_TITLES[type]}</h2><small>${items.length} registro(s)</small></div>${rows||'<p class="muted">Ainda não há registros neste catálogo.</p>'}</section><section class="panel"><h2>Manutenção</h2><p class="muted">Apaga os dados desta extensão da sala e, se conectado, a linha correspondente da planilha.</p><button class="danger" id="clear-extension-data">Limpar dados e metadados</button></section>`;
}
function render(){
  const main=$("#main");
  setAppViewClasses();
  const preservedSideScroll=sidePanelOpen?($(`[data-side-panel-content="${sidePanelOpen}"]`)?.scrollTop||0):0;
  if(!isReady){main.innerHTML='<section class="panel">Aguardando o Owlbear Rodeo…</section>';return;}
  if(appView==="launcher"){
    main.innerHTML=`<section class="view-launcher" aria-label="Escolher visualização"><button type="button" class="view-choice" data-open-view="full" title="Abrir ficha completa"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h9l4 4V21H6z"/><path d="M15 3.5V8h4M9 12h7M9 15.5h7M9 19h4"/></svg><span>Ficha</span></button><button type="button" class="view-choice" data-open-view="combat" title="Abrir armas equipadas"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 11-11M14 4l6 6M5 5l14 14M4 9l5-5M15 20l5-5"/><path d="m13 5 6 6M5 13l6 6"/></svg><span>Armas</span></button>${isGM()?`<button type="button" class="view-choice initiative-choice" id="toggle-initiative" title="Abrir ou fechar o battle tracker"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4z"/><path d="M8 9h2v2H8zM14 9h2v2h-2zM8 14h2v2H8zM14 14h2v2h-2z"/></svg><span>Iniciativa</span></button>`:""}</section>`;
    bind();return;
  }
  if(appView==="combat"){
    const s=combatSheet(),weapons=(s?.inventory||[]).map((item,index)=>({item,index})).filter(({item})=>item.equipped&&sameItemType(item.type,"Arma"));
    const resources=s?.resources||{},pvDis=!isGM()&&!s?.playerCanEditPv?"disabled":"",qiDis=!isGM()&&!s?.playerCanEditQi?"disabled":"";
    const compactResource=(label,key,maxKey,disabled)=>`<div class="combat-resource"><b>${label}</b><div><input aria-label="${label} atual" type="number" data-resource-value="${key}" value="${n(resources[key])}" ${disabled}><span>/</span><input aria-label="${label} máximo" type="number" data-resource-value="${maxKey}" value="${n(resources[maxKey])}" ${isGM()?"":"disabled"}></div></div>`;
    const status=`<div class="combat-resources">${compactResource("Vida","pv","pvMax",pvDis)}${compactResource("Qi","qi","qiMax",qiDis)}</div>`;
    main.innerHTML=`<section class="combat-view"><div class="combat-head"><button type="button" class="icon-btn combat-back" data-open-view="launcher" aria-label="Voltar às opções" title="Voltar">‹</button><div><div class="eyebrow">ARMAS EQUIPADAS</div><h2>${esc(s?.name||"Personagem")}</h2></div><button type="button" class="icon-btn combat-full" data-open-view="full" aria-label="Abrir ficha completa" title="Ficha completa"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h9l4 4V21H6z"/><path d="M15 3.5V8h4M9 12h7M9 15.5h7"/></svg></button></div>${status}${weapons.length?weapons.map(({item,index})=>{const hasDamage=parseDamageDice(item.damageDice).length>0;return `<div class="combat-weapon"><span><b>${esc(item.name||"Arma sem nome")}</b>${item.damageVisible&&hasDamage?`<small>${esc(formatDamageDice(item.damageDice))}</small>`:""}</span><div class="weapon-actions"><button type="button" class="primary" data-combat-action="damage" data-weapon-index="${index}" ${hasDamage?"":'disabled title="O mestre ainda não configurou os dados de dano"'}>Rolar dano</button><button type="button" class="secondary" data-combat-action="attack" data-weapon-index="${index}">Atacar</button></div></div>`;}).join(""):'<p class="muted combat-empty">Nenhuma arma equipada.</p>'}${lastCombatRoll?renderCombatRollResult(lastCombatRoll):""}</section>`;
    {
      const marked=Object.entries(roomData).filter(([id,r])=>id!==MASTER_DATA_KEY&&r?.sheet&&r?.ownerId&&String(r.combatMark||"").trim());
      const content=$(".combat-view");
      if(content){
        const inner=content.innerHTML;
        const aside=isGM()&&marked.length?'<aside class="combat-sidebar" aria-label="Trocar ficha">'+marked.map(([id,r])=>'<button type="button" class="combat-sheet-mark '+(selectedId===id?'active':'')+'" data-combat-sheet-select="'+esc(id)+'" title="'+esc(r.sheet?.name||r.ownerName||"Ficha")+'">'+esc(r.combatMark)+'</button>').join("")+'</aside>':'';
        content.innerHTML='<div class="combat-content">'+inner+'</div>'+aside;
      }
    }
    const resourceStatus=$(".combat-resources");
    if(resourceStatus)resourceStatus.insertAdjacentHTML("afterend",'<button type="button" class="primary resource-confirm" data-confirm-resource hidden>Confirmar e salvar</button>');
    bind();return;
  }
  if(isGM()){
    if(gmTab==="master"){main.innerHTML=gmNavigation()+renderMasterTab()+renderTransferTools()+saveChangesBar();bind();closeSidePanel();return;}
    if(gmTab==="independent"){main.innerHTML=gmNavigation()+renderIndependentTab()+renderTransferTools()+saveChangesBar();bind();closeSidePanel();return;}
    const people=Object.entries(roomData).filter(([id,r])=>id!==MASTER_DATA_KEY&&r?.sheet&&r?.ownerId);
    const absent=partyPlayers.filter(p=>!roomData[p.id]);
    const selector=`<section class="panel"><div class="section-head"><h2>Painel do Mestre</h2><small>${people.length} ficha(s) registrada(s)</small></div>
      ${people.length?`<label class="field gm-sheet-switch"><span>Ficha aberta</span><select id="gm-character-switch">${people.map(([id,r])=>`<option value="${esc(id)}" ${selectedId===id?"selected":""}>${esc(r.ownerName||r.sheet?.name||"Jogador")} — ${esc(r.sheet?.name||"Ficha sem nome")}</option>`).join("")}</select></label>`:""}
      ${absent.length?`<div class="grid two"><label class="field"><span>Criar ficha para</span><select id="create-owner">${absent.map(p=>`<option value="${esc(p.id)}">${esc(p.name||p.id)}</option>`).join("")}</select></label><button class="primary" id="create-character">+ Criar ficha</button></div>`:""}
      <div class="player-list">${people.length?people.map(([id,r])=>`<div class="player-choice ${selectedId===id?"active":""}"><button class="player-select" data-select="${esc(id)}"><span>${esc(r.ownerName||r.sheet?.name||"Jogador")}</span><small>${esc(r.sheet?.name||"Ficha sem nome")}</small></button><input class="combat-mark-input" maxlength="2" aria-label="Marca da ficha (até 2 letras ou números)" placeholder="—" value="${esc(r.combatMark||"")}" data-combat-mark="${esc(id)}"><button class="icon-btn" title="Excluir ficha" data-delete-character="${esc(id)}">×</button></div>`).join(""):'<p class="muted">Nenhuma ficha criada ainda.</p>'}</div></section>`;
    main.innerHTML=gmNavigation()+selector+(selectedId&&roomData[selectedId]?renderSheet(roomData[selectedId].sheet,false):'<section class="panel muted">Selecione uma ficha ou crie uma para um jogador.</section>')+renderTransferTools()+saveChangesBar();
  } else {
    const rec=currentRecord();
    if(!rec) main.innerHTML='<section class="panel"><h2>Personagem</h2><p class="muted">Você ainda não tem uma ficha nesta sala.</p><button class="primary" id="create-own-character">+ Criar personagem</button></section>'+saveChangesBar();
    else {if(!rec.ownerName)rec.ownerName=currentUser;sheet=rec.sheet||freshSheet();main.innerHTML=renderSheet(sheet,false)+saveChangesBar();}
  }
  bind();
  if(sidePanelOpen&&$(".sheet-layout")&&$(`[data-side-panel="${sidePanelOpen}"]`)){const panel=sidePanelOpen;openSidePanel(panel);$(`[data-side-panel-content="${panel}"]`)?.scrollTo(0,preservedSideScroll);}else if(sidePanelOpen||sidePopoverExpanded)closeSidePanel();
}
function combatSheet(){
  if(!isGM())return currentRecord()?.sheet||sheet||freshSheet();
  const independent=gmTab==="independent"?masterData().independent.find(record=>record.id===selectedIndependentId):null;
  return independent?.sheet||roomData[selectedId]?.sheet||activeSheet();
}
function weaponCombatAttribute(s,item){const keys=Array.isArray(item?.weaponAttributes)?item.weaponAttributes.filter(key=>ATTRIBUTE_FIELDS.some(([field])=>field===key)):[];const candidates=(keys.length?keys:["fisico"]).map(key=>({key,label:ATTRIBUTE_FIELDS.find(([field])=>field===key)?.[1]||"Físico",value:effectiveAttribute(s,key)}));return candidates.sort((a,b)=>b.value-a.value)[0];}
function weaponProficiency(s,item){
  const names=new Set((item.specializations||[]).map(catalogName));
  const learned=[...(s.skills||[]),...(s.specialSkills||[])].filter(skill=>skill.status==="approved"&&names.has(catalogName(skill.name))).sort((a,b)=>n(b.level)-n(a.level));
  const level=Math.max(0,Math.min(9,Math.floor(n(learned[0]?.level))));
  return {name:learned[0]?.name||"Sem proficiência compatível",level,multiplier:PROFICIENCY_DAMAGE_MULTIPLIERS[level]};
}
function formatCombatNumber(value){return Number(value).toLocaleString("pt-BR",{maximumFractionDigits:2});}
function renderCombatRollResult(roll){
  const attribute=roll.attributeName||"Físico",value=roll.attributeValue??roll.physical??0;
  if(roll.kind==="attack")return `<div class="combat-result"><b>Resultado do ataque</b><span>${roll.dieTotal} + ${esc(attribute)} ${value} = <strong>${formatCombatNumber(roll.total)}</strong></span></div>`;
  return `<div class="combat-result"><b>Dano de ${esc(roll.weaponName)}</b><span>⌈(${roll.dieTotal} + ⌊${esc(attribute)} ${value} ÷ 2⌋ ${roll.attributeHalf??roll.physicalHalf}) × ${formatCombatNumber(roll.multiplier)} (${esc(roll.proficiencyName)}, nível ${roll.level})⌉ = <strong>${formatCombatNumber(roll.total)}</strong></span></div>`;
}
function setAppViewClasses(){
  const app=$("#app"),compact=appView!=="full";
  app?.classList.toggle("compact-mode",compact);
  app?.classList.toggle("launcher-mode",appView==="launcher");
  app?.classList.toggle("combat-mode",appView==="combat");
  app?.classList.toggle("full-mode",appView==="full");
  document.body.classList.toggle("compact-mode",compact);
  const switchButton=$("#show-view-menu");if(switchButton)switchButton.hidden=appView!=="full";
}
function changeAppView(view){
  appView=view;
  setAppViewClasses();
  const dimensions=view==="full"?{width:580,height:760}:view==="combat"?{width:isGM()?390:320,height:390}:{width:230,height:isGM()?220:150};
  Promise.all([OBR.action.setWidth(dimensions.width),OBR.action.setHeight(dimensions.height)]).catch(error=>console.warn("Não foi possível redimensionar o popover",error));
  render();
}
function renderSheet(s,readonly){
  s.attrs ||= {fisico:5,mente:5,destreza:5,vontade:5};s.temporaryBonuses ||= {};for(const [key] of ATTRIBUTE_FIELDS)s.temporaryBonuses[key]=n(s.temporaryBonuses[key]); s.resources ||= {pv:10,pvMax:10,qi:0,qiMax:0,destiny:10}; s.playerCanEditPv ??= false;s.playerCanEditQi ??= false;s.xp ||= {earned:0,spent:0,adjustment:0,checks:XP_TASKS.map(()=>false),history:[]}; s.xp.checks ||= XP_TASKS.map(()=>false);s.xp.spent ??=0;
  s.cultivation ||= freshSheet().cultivation;if(!Array.isArray(s.cultivation.unlockedBenefits))s.cultivation.unlockedBenefits=[];
  s.attributeBudget ??= 5; if(s.attributeBudget>=20)s.attributeBudget-=20; s.attributeLocked ??= false; s.skillBudget ??= 0; s.destinyBonus ??= 0;
  if(!s.attributeFloor&&s.attributeLocked)s.attributeFloor={...s.attrs};else s.attributeFloor ||= null;
  s.skills ||= [...(s.proficiencies||[]).map(p=>({name:p.name||"",level:Math.max(1,n(p.level)),notes:"",status:"approved"})),...(s.arts||[]).map(a=>({name:a.name||"",level:Math.max(1,n(a.level)),notes:a.notes||"",status:"approved"}))];
  s.skills.forEach(skill=>{skill.level=Math.max(1,n(skill.level));skill.status ||= "approved";});
  s.specialSkills ||= [];s.specialSkillsVisible ??= false;s.specialSkills.forEach(skill=>{skill.level=Math.max(0,n(skill.level));skill.status ||= "approved";});
  s.collections ||= {martialArts:[],forms:[],techniques:[],magic:[],recipes:[]};
  s.collectionVisible ||= {martialArts:false,forms:false,techniques:false,magic:false,recipes:false};
  s.recipeTypes=masterData().recipeTypes;
  s.inventory ||= [];s.permanentBonuses ||= {};s.inventory.forEach(item=>{if(item.sessionItem){item.name=String(item.name||"");item.description=String(item.description||"");item.quantity=Math.max(0,Math.floor(n(item.quantity)));return;}if(!allInventoryTypes().includes(item.type))item.type="Outros";item.specializations=Array.isArray(item.specializations)?item.specializations:(item.species&&proficiencyOptions().includes(item.species)?[item.species]:[]);item.weaponAttributes=Array.isArray(item.weaponAttributes)?item.weaponAttributes.filter(key=>ATTRIBUTE_FIELDS.some(([field])=>field===key)):[];delete item.species;item.quantityEditable=!!item.quantityEditable;item.effectTrigger||="none";item.effectStat||="attrs.fisico";item.effectAmount=n(item.effectAmount);item.equipped=!!item.equipped;item.damageDice=parseDamageDice(item.damageDice);item.damageVisible=!!item.damageVisible;item.armorClassVisible=!!item.armorClassVisible;item.armorClass=Math.max(0,n(item.armorClass));});
  s.equipmentRules=normalizeEquipmentRules(s.equipmentRules);
  for(const key of ["martialArts","forms","techniques","magic","recipes"]){s.collections[key] ||= [];s.collectionVisible[key] ??= false;}
  s.traits ||= [...(s.traitsPositive||[]).map(name=>({name,effect:"",kind:"positive",status:"approved",cost:0})),...(s.traitsNegative||[]).map(name=>({name,effect:"",kind:"negative",status:"approved",cost:0}))];
  const dis=readonly?'disabled':'';
  const attributeLocked=!isGM()&&s.attributeLocked;
  const cultivationDis=readonly||!isGM()?'disabled':'';
  const attrTotal=Object.values(s.attrs||{}).reduce((a,b)=>a+n(b),0);
  const attrAvailable=n(s.attributeBudget)-(attrTotal-20);
  const skills=s.skills;
  const skillUsed=[...skills,...s.specialSkills].filter(x=>x.status==="approved").reduce((sum,x)=>sum+n(x.level),0);
  const skillAvailable=Math.max(0,n(s.skillBudget)-skillUsed);
  const traits=s.traits;s.destinySuggestionsLocked ??= false;
  const identityDis=readonly||(!isGM()&&s.identityLocked)?"disabled":"";
  const identification=`<div class="grid two">${field("Nome","name",s.name,"text",identityDis)}${field("Idade","age",s.age,"number",identityDis)}${field("Sexo","sex",s.sex,"text",identityDis)}${field("Aparência","appearance",s.appearance,"text",identityDis+" class='wide'")}</div>${!readonly&&!isGM()?`<div class="summary-line"><span>${s.identityLocked?"Identidade fixada; só o mestre pode alterar.":"Você pode fixar sua identidade para que só o mestre possa alterá-la."}</span><button class="secondary" id="lock-identity" ${s.identityLocked?"disabled":""}>${s.identityLocked?"Identidade fixada":"Fixar identidade"}</button></div>`:""}`;
  const attrMin=key=>!isGM()&&s.attributeFloor?n(s.attributeFloor[key]||3):3;
  const itemBonuses=activeItemBonuses(s),bonusText=Object.entries(itemBonuses).filter(([,amount])=>amount).map(([path,amount])=>{const stat=ITEM_EFFECT_STATS.find(([key])=>key===path),[group,key]=path.split("."),base=n(s[group]?.[key]);return `${stat?.[1]}: ${base+amount} (${amount>0?"+":""}${amount})`;}).join(" · ");
  const tempBonusRows=ATTRIBUTE_FIELDS.map(([key,label])=>{const value=n(s.temporaryBonuses[key]),effective=effectiveAttribute(s,key);return `<div class="temporary-bonus-field"><span>${label}<small>Total efetivo: ${effective}</small></span>${isGM()&&!readonly?`<input type="number" data-temp-bonus="${key}" aria-label="Bônus temporário de ${label}" value="${value}">`:`<b>${value>0?"+":""}${value}</b>`}</div>`;}).join("");
  const tempBonuses=`<div class="temporary-bonuses"><div class="temporary-bonus-head"><b>Bônus temporários</b>${isGM()&&!readonly?'<button type="button" class="secondary" data-reset-temp-bonuses>Zerar</button>':""}</div><div class="temporary-bonus-grid">${tempBonusRows}</div></div>`;
  const attributes=`<div class="attr-grid">${attrCard("fisico","Físico",s.attrs.fisico,attributeLocked,attrMin("fisico"))}${attrCard("mente","Mente",s.attrs.mente,attributeLocked,attrMin("mente"))}${attrCard("destreza","Destreza",s.attrs.destreza,attributeLocked,attrMin("destreza"))}${attrCard("vontade","Força de Vontade",s.attrs.vontade,attributeLocked,attrMin("vontade"))}</div><div class="summary-line"><span>Pontos de atributos disponíveis</span><strong>${Math.max(0,attrAvailable)}</strong>${isGM()&&!readonly?`<button class="secondary" data-points-adjust="attributes" data-sign="1">+ Adicionar</button><button class="secondary" data-points-adjust="attributes" data-sign="-1">− Remover</button>`:!readonly?`<button class="secondary" id="lock-attributes" ${s.attributeLocked||attrAvailable>0?"disabled":""}>Fixar atributos</button>`:""}</div>${tempBonuses}${bonusText?`<p class="item-bonuses"><b>Status efetivos com itens:</b> ${esc(bonusText)}</p>`:""}<p class="hint">Na primeira distribuição, você pode reduzir atributos até 3 para redistribuir pontos. Depois de fixar, não poderá baixar nenhum atributo abaixo do valor fixado.</p>`;
  const approved=traits.filter(t=>t.status==="approved"); const destinyTotal=10+n(s.destinyBonus)+approved.reduce((sum,t)=>sum+(t.kind==="negative"?n(t.cost):-n(t.cost)),0);
  const pvDis=readonly||(!isGM()&&!s.playerCanEditPv)?"disabled":"",qiDis=readonly||(!isGM()&&!s.playerCanEditQi)?"disabled":"",pvMaxDis=readonly||!isGM()?"disabled":"",qiMaxDis=readonly||!isGM()?"disabled":"";
  const resources=`<div class="resource-pairs"><div class="resource-pair"><b>Vida</b><div class="grid two">${resourceField("Atual","pv",s.resources.pv,pvDis)}${resourceField("Máxima","pvMax",s.resources.pvMax,pvMaxDis)}</div></div><div class="resource-pair"><b>Qi</b><div class="grid two">${resourceField("Atual","qi",s.resources.qi,qiDis)}${resourceField("Máximo","qiMax",s.resources.qiMax,qiMaxDis)}</div></div></div>${isGM()&&!readonly?`<div class="resource-permissions"><label class="checkbox-field"><input type="checkbox" data-resource-permission="pv" ${s.playerCanEditPv?"checked":""}><span>Permitir que o jogador altere a vida atual</span></label><label class="checkbox-field"><input type="checkbox" data-resource-permission="qi" ${s.playerCanEditQi?"checked":""}><span>Permitir que o jogador altere o Qi atual</span></label></div>`:""}${bonusText?`<p class="item-bonuses"><b>Status efetivos com itens:</b> ${esc(bonusText)}</p>`:""}`;
  const isFirstRealm=isFirstRealmName(s.cultivation.realm);
  const currentFirstStage=isFirstRealm?firstRealmStageIndex(s.cultivation.stage):null;
  const nextStageRules=currentFirstStage!==null&&currentFirstStage<FIRST_REALM_STAGES.length?FIRST_REALM_STAGES[currentFirstStage]:null;
  const cultivationXpAvailable=Math.max(0,n(s.xp.earned)-n(s.xp.spent));
  const stageBenefits=isFirstRealm&&currentFirstStage!==null?FIRST_REALM_STAGES.slice(0,currentFirstStage).flatMap(stage=>stage.benefits):[];
  const stageBenefitList=stageBenefits.length?`<details class="cultivation-benefits compact-details"><summary>Ver efeitos obtidos (${stageBenefits.length})</summary><ul>${stageBenefits.map(benefit=>`<li>${esc(benefit)}</li>`).join("")}</ul></details>`:"";
  const stageProgress=!readonly&&isFirstRealm?`<div class="cultivation-advance"><div class="summary-line"><span>XP disponível</span><strong>${cultivationXpAvailable}</strong>${nextStageRules?`<small>Próximo chakra exige ${nextStageRules.xp} XP</small>`:currentFirstStage===null?'<small>Estágio atual não reconhecido.</small>':'<small>Limite do primeiro reino atingido (6/6).</small>'}</div>${nextStageRules?`<button class="primary" id="advance-first-realm" ${!isGM()&&cultivationXpAvailable<nextStageRules.xp?"disabled":""}>Avançar para ${currentFirstStage+1}º Chakra — ${esc(nextStageRules.name)} (${isGM()&&cultivationXpAvailable<nextStageRules.xp?"sem XP":`−${nextStageRules.xp} XP`})</button><p class="hint">${isGM()?"O mestre pode avançar sem XP quando necessário.":`Você precisa de ${nextStageRules.xp} XP para avançar.`} Cada avanço concede +1 PP; pontos de proficiência que sobrarem do estágio anterior são perdidos.</p>`:currentFirstStage===null?'<p class="hint">O mestre pode corrigir o estágio atual para um chakra numerado antes de avançar.</p>':""}</div>`:"";
  const stageFieldDis=isFirstRealm&&isGM()&&!readonly&&currentFirstStage!==null?"disabled":cultivationDis;
  const cult=`<div class="grid two">${field("Reino atual","cultivation.realm",s.cultivation.realm,"text",cultivationDis)}${field("Estágio atual","cultivation.stage",s.cultivation.stage,"text",stageFieldDis)}${field("Método de cultivo","cultivation.method",s.cultivation.method,"text",cultivationDis)}${field("Tipo de Qi","cultivation.qiType",s.cultivation.qiType,"text",cultivationDis)}${field("Sentido espiritual / alcance","cultivation.spiritualSense",s.cultivation.spiritualSense,"text",cultivationDis+" class='wide'")}</div>${stageProgress}${stageBenefitList}<div class="metric xp-metric"><span>XP acumulado</span><strong>${n(s.xp.earned)}</strong>${n(s.xp.spent)>0?`<small>XP gasto: ${n(s.xp.spent)} · disponível: ${cultivationXpAvailable}</small>`:""}${isGM()&&!readonly?'<button class="secondary" id="open-progression">Checklist de progressão</button>':''}</div>`;
  const skillRows=skills.map((x,i)=>{const level=Math.max(1,n(x.level)),requestPending=x.requestStatus==="pending",gm=!readonly&&isGM();return `<div class="skill-row sheet-item"><span class="item-main"><span class="item-title"><b>${esc(x.name)}</b><small>Nível ${level}</small></span>${x.status==="pending"?'<small>Aguardando mestre</small>':""}${requestPending?`<small>Solicitação para nível ${n(x.requestedLevel)}</small>`:""}${x.notes?`<details class="compact-details"><summary>Ver descrição</summary><div>${esc(x.notes)}</div></details>`:""}</span>${gm?rowMenu('<button type="button" data-row-edit>Editar</button>',`<button type="button" data-skill-remove="${i}">Excluir</button>`):""}${gm?`<div class="row-editor"><label class="field"><span>Nome</span><input data-skill-text="${i}" data-key="name" value="${esc(x.name)}"></label><label class="field"><span>Descrição</span><textarea data-skill-text="${i}" data-key="notes" rows="2">${esc(x.notes||"")}</textarea></label><label class="field"><span>Nível</span><input data-skill-level="${i}" type="number" min="1" max="9" value="${level}"></label></div>`:""}${!readonly&&isGM()&&x.status==="pending"?`<button class="secondary" data-skill-approve="${i}">Aprovar</button>`:""}${!readonly&&isGM()&&requestPending?`<button class="secondary" data-skill-request-approve="${i}">Aprovar nível ${n(x.requestedLevel)}</button><button class="icon-btn" data-skill-request-reject="${i}" title="Recusar avanço">×</button>`:""}${!readonly&&!isGM()&&x.status==="pending"?`<button class="icon-btn" data-skill-remove="${i}">×</button>`:""}${!readonly&&!isGM()&&x.status==="approved"?`<button class="secondary" data-proficiency-advance="${i}" ${requestPending||level>=9||skillAvailable<1?"disabled":""}>${requestPending?"Aguardando mestre":level>=9?"Nível máximo":level>=5?`Solicitar nível ${level+1}`:"Avançar nível"}</button>`:""}</div>`;}).join("");
  const skillCatalog=masterData().catalog.skills||[];
  const currentSkillNames=new Set(skills.map(x=>catalogName(x.name)));
  const availableSkills=skillCatalog.map((item,index)=>({item,index})).filter(({item})=>!currentSkillNames.has(catalogName(item.name)));
  const skillFilter=`<div class="proficiency-filters"><span>Filtrar por categoria</span>${PROFICIENCY_CATEGORIES.map(category=>`<label><input type="checkbox" data-proficiency-filter="${category}">${category}</label>`).join("")}</div>`;
  const skillPicker=!readonly&&!isGM()?`${skillFilter}${availableSkills.length?`<div class="grid two"><label class="field"><span>Escolha uma arte ou proficiência</span><select id="proficiency-choice" ${skillAvailable<1?"disabled":""}>${availableSkills.map(({item,index})=>`<option value="${index}" data-categories="${esc((item.categories||[]).join("|"))}">${esc(item.name)}${item.categories?.length?` · ${esc(item.categories.join(", "))}`:""}</option>`).join("")}</select></label><button class="secondary" id="proficiency-add" ${skillAvailable<1?"disabled":""}>Adicionar no nível 1</button></div><small id="proficiency-filter-empty" class="muted" hidden>Nenhuma proficiência corresponde ao filtro.</small>`:'<p class="muted">Não há novas artes ou proficiências disponíveis no catálogo do mestre.</p>'}<p class="hint">Cada nível custa 1 ponto. Você pode adicionar proficiências e avançar até o nível 5 sem aprovação; do nível 6 em diante, o mestre aprova cada avanço.</p>`:"";
  const skillsBody=`<div class="summary-line"><span>Pontos usados / saldo restante</span><strong>${skillUsed} / ${skillAvailable}</strong>${isGM()&&!readonly?'<button class="secondary" data-points-adjust="skills" data-sign="1">+ Adicionar</button><button class="secondary" data-points-adjust="skills" data-sign="-1">− Remover</button>':''}</div>${skillRows||'<p class="muted">Nenhuma arte ou proficiência.</p>'}${!readonly&&!isGM()?skillPicker:addExistingControl("skills",s,"skills")}<p class="hint">O mestre define os pontos disponíveis na ficha.</p>`;
  const specialSkillRows=s.specialSkills.map((x,i)=>{const gm=!readonly&&isGM();return `<div class="skill-row sheet-item"><span class="item-main"><span class="item-title"><b>${esc(x.name)}</b>${x.status==="approved"?`<small>Nível ${n(x.level)}</small>`:""}</span>${x.status==="pending"?'<small>Aguardando aprovação para aprender</small>':""}${x.requestStatus==="pending"?`<small>Solicitação para nível ${n(x.requestedLevel)}</small>`:""}${x.notes?`<details class="compact-details"><summary>Ver descrição</summary><div>${esc(x.notes)}</div></details>`:""}</span>${gm?rowMenu('<button type="button" data-row-edit>Editar</button>',`<button type="button" data-special-skill-remove="${i}">Excluir</button>`):""}${gm?`<div class="row-editor"><label class="field"><span>Nome</span><input data-special-skill-text="${i}" data-key="name" value="${esc(x.name)}"></label><label class="field"><span>Descrição</span><textarea data-special-skill-text="${i}" data-key="notes" rows="2">${esc(x.notes||"")}</textarea></label><label class="field"><span>Nível</span><input data-special-skill-level="${i}" type="number" min="1" max="9" value="${Math.max(1,n(x.level))}"></label></div>`:""}${!readonly&&isGM()&&x.status==="pending"?`<button class="secondary" data-special-skill-approve="${i}">Aprovar aquisição</button><button class="icon-btn" data-special-skill-reject="${i}" title="Recusar">×</button>`:""}${!readonly&&isGM()&&x.requestStatus==="pending"?`<button class="secondary" data-special-skill-approve="${i}">Aprovar nível ${n(x.requestedLevel)}</button><button class="icon-btn" data-special-skill-reject="${i}" title="Recusar avanço">×</button>`:""}${!readonly&&!isGM()&&x.status==="approved"?`<button class="secondary" data-special-skill-advance="${i}" ${x.requestStatus==="pending"||skillAvailable<1?"disabled":""}>${x.requestStatus==="pending"?"Aguardando mestre":"Solicitar avanço"}</button>`:""}${!readonly&&!isGM()&&x.status==="pending"?`<button class="icon-btn" data-special-skill-reject="${i}" title="Cancelar solicitação">×</button>`:""}</div>`;}).join("");
  const specialSkillCatalog=masterData().catalog.specialSkills||[],specialSkillNames=new Set(s.specialSkills.map(x=>catalogName(x.name))),availableSpecialSkills=specialSkillCatalog.map((item,index)=>({item,index})).filter(({item})=>!specialSkillNames.has(catalogName(item.name)));
  const specialSkillsVisible=s.specialSkillsVisible===true;
  const specialFilter=`<div class="proficiency-filters"><span>Filtrar por categoria</span>${PROFICIENCY_CATEGORIES.map(category=>`<label><input type="checkbox" data-special-proficiency-filter="${category}">${category}</label>`).join("")}</div>`;
  const specialSkillsBody=`${isGM()&&!readonly?`<button class="secondary" id="toggle-special-skills">${specialSkillsVisible?"Ocultar dos jogadores":"Permitir que jogadores vejam"}</button>`:""}${specialSkillRows||'<p class="muted">Nenhuma proficiência especial nesta ficha.</p>'}${!isGM()&&specialSkillsVisible&&!readonly?(availableSpecialSkills.length?`${specialFilter}<div class="grid two"><label class="field"><span>Escolha uma proficiência especial</span><select id="special-skill-choice" ${skillAvailable<1?"disabled":""}>${availableSpecialSkills.map(({item,index})=>`<option value="${index}" data-categories="${esc((item.categories||[]).join("|"))}">${esc(item.name)}${item.categories?.length?` · ${esc(item.categories.join(", "))}`:""}</option>`).join("")}</select></label><button class="secondary" id="special-skill-request" ${skillAvailable<1?"disabled":""}>Solicitar aquisição</button></div><small id="special-proficiency-filter-empty" class="muted" hidden>Nenhuma proficiência corresponde ao filtro.</small>`:'<p class="muted">Não há novas proficiências especiais no catálogo do mestre.</p>'):""}${isGM()&&!readonly?addExistingControl("specialSkills",s,"specialSkills"):""}<p class="hint">Cada nível usa 1 ponto de proficiência. O mestre precisa aprovar a aquisição e todo avanço.</p>`;
  const traitRows=traits.map((t,i)=>{const gm=!readonly&&isGM(),pointLabel=t.kind==="positive"?"Custa":"Concede";return `<div class="trait-row sheet-item"><span class="item-main"><b>${esc(t.name)}</b>${t.status==="pending"?'<small>Aguardando mestre</small>':t.status==="awaiting-player"?'<small>Proposta do mestre — aguardando você</small>':t.status==="declined"?'<small>Proposta recusada</small>':""}${t.status!=="pending"&&t.status!=="declined"?`<details class="compact-details"><summary>Ver efeito e pontos</summary><div><b>${pointLabel}: ${n(t.cost)} PD</b>${t.effect?`<p>${esc(t.effect)}</p>`:""}</div></details>`:""}</span>${gm?rowMenu('<button type="button" data-row-edit>Editar</button>',`<button type="button" data-trait-remove="${i}">Excluir</button>`):""}${gm?`<div class="row-editor"><label class="field"><span>Nome</span><input data-trait-text="${i}" data-key="name" value="${esc(t.name)}"></label><label class="field"><span>Efeito</span><textarea data-trait-text="${i}" data-key="effect" rows="2">${esc(t.effect||"")}</textarea></label><label class="field"><span>Tipo</span><select data-trait-text="${i}" data-key="kind"><option value="positive" ${t.kind==="positive"?"selected":""}>Positiva</option><option value="negative" ${t.kind==="negative"?"selected":""}>Negativa</option></select></label><label class="field"><span>Pontos de Destino</span><input data-trait-cost="${i}" type="number" min="0" value="${n(t.cost)}"></label></div>`:""}${!readonly&&isGM()&&t.status==="pending"?`<button class="secondary" data-trait-approve="${i}">Aprovar</button>`:""}${!readonly&&!isGM()&&t.status==="pending"?`<button class="icon-btn" data-trait-remove="${i}">×</button>`:""}${!readonly&&!isGM()&&t.status==="awaiting-player"?`<button class="secondary" data-trait-response="${i}" data-answer="accept">Aceitar</button><button class="icon-btn" data-trait-response="${i}" data-answer="decline">Recusar</button>`:""}</div>`;}).join("");
  const traitForm=!readonly&&!isGM()&&!s.destinySuggestionsLocked?'<div class="grid two"><label class="field"><span>Nome</span><input id="trait-name" placeholder="Nome da característica"></label><label class="field"><span>Tipo</span><select id="trait-kind"><option value="positive">Positiva</option><option value="negative">Negativa</option></select></label><label class="field wide"><span>Efeito desejado</span><textarea id="trait-effect" rows="2"></textarea></label></div><button class="secondary" id="trait-propose">+ Adicionar nova característica</button>':'';
  const destinyLockButton=isGM()&&!readonly?`<button class="secondary" id="toggle-destiny-suggestions">${s.destinySuggestionsLocked?"Permitir sugestões do jogador":"Fixar Destino e bloquear sugestões"}</button>`:"";
  const traitAddExisting=!readonly&&(isGM()||!s.destinySuggestionsLocked)?addExistingControl("destiny",s,"traits"):"";
  const collectionFields=[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]];
  const collectionPanels=[
    collectionSidePanel(s,"martialArts",collectionFields,{name:"",description:"",grade:"",mastery:"",compatibility:""},readonly),
    collectionSidePanel(s,"forms",collectionFields,{name:"",description:"",grade:"",mastery:"",compatibility:""},readonly),
    collectionSidePanel(s,"techniques",collectionFields,{name:"",description:"",grade:"",mastery:"",compatibility:""},readonly),
    collectionSidePanel(s,"magic",collectionFields,{name:"",description:"",grade:"",mastery:"",compatibility:""},readonly),
    collectionSidePanel(s,"recipes",[["kind","Tipo","select"],["name","Nome"],["ingredients","Ingredientes","textarea"],["degree","Grau"],["description","Descrição","textarea"]],{kind:s.recipeTypes[0]||"Forja",name:"",ingredients:"",degree:"",description:""},readonly,{kind:s.recipeTypes})
  ].join("");
  const inventoryRows=s.inventory.map((item,i)=>{const effect=itemEffectText(item),combat=itemCombatText(item),gm=isGM()&&!readonly,description=item.description?`<details class="compact-details"><summary>Ver descrição</summary><div>${esc(item.description)}</div></details>`:"";if(item.sessionItem)return `<div class="inventory-row sheet-item session-item-row"><span class="item-main"><b>${esc(item.name||"Item sem nome")}</b><small>Item da sessão · Quantidade: ${n(item.quantity)}</small>${item.description?`<details class="compact-details"><summary>Ver descrição</summary><div>${esc(item.description)}</div></details>`:""}</span>${rowMenu('<button type="button" data-row-edit>Editar</button>',`<button type="button" data-inventory-remove="${i}">Excluir</button>`)}<div class="row-editor"><label class="field"><span>Nome</span><input data-inventory="${i}" data-key="name" value="${esc(item.name||"")}"></label><label class="field"><span>Descrição</span><textarea data-inventory="${i}" data-key="description" rows="2">${esc(item.description||"")}</textarea></label><label class="field"><span>Quantidade</span><input data-inventory="${i}" data-key="quantity" type="number" min="0" step="1" value="${Math.max(0,n(item.quantity))}"></label></div></div>`;return gm?`<div class="inventory-row sheet-item"><span class="item-main"><b>${esc(item.name||"Item sem nome")}</b><small>${esc(item.type||"Outros")}${specializationText(item)?` · Especialização: ${esc(specializationText(item))}`:""} · Quantidade: ${n(item.quantity)}${item.realm?` · ${esc(item.realm)}`:""}${item.equipped?" · Equipado":""}</small>${effect?`<small class="item-effect">${esc(effect)}</small>`:""}${combat?`<small class="item-combat">${esc(combat)}</small>`:""}${description}</span>${rowMenu('<button type="button" data-row-edit>Editar</button>',`<button type="button" data-inventory-remove="${i}">Excluir</button>`)}${item.effectTrigger==="consume"&&n(item.quantity)>0?`<button class="secondary inventory-action" data-inventory-consume="${i}">Consumir</button>`:""}<div class="row-editor"><label class="field"><span>Nome</span><input data-inventory="${i}" data-key="name" value="${esc(item.name||"")}"></label><label class="field"><span>Tipo</span><select data-inventory="${i}" data-key="type">${allInventoryTypes().map(type=>`<option value="${esc(type)}" ${sameItemType(item.type,type)?"selected":""}>${esc(type)}</option>`).join("")}</select></label>${specializationChecks("inventory",i,item.specializations||[])}<div data-inventory-weapon-panel="${i}" ${sameItemType(item.type,"Arma")?"":"hidden"}>${weaponAttributeChecks("inventory",i,item.weaponAttributes||[])}</div><label class="field"><span>Quantidade</span><input data-inventory="${i}" data-key="quantity" type="number" min="0" value="${n(item.quantity)}"></label><label class="field checkbox-field"><input data-inventory="${i}" data-key="quantityEditable" type="checkbox" ${item.quantityEditable?"checked":""}><span>Jogador pode alterar quantidade</span></label><label class="field"><span>Reino</span><input data-inventory="${i}" data-key="realm" value="${esc(item.realm||"")}"></label><label class="field"><span>Descrição</span><textarea data-inventory="${i}" data-key="description" rows="2">${esc(item.description||"")}</textarea></label><label class="field"><span>Ativar efeito</span><select data-inventory="${i}" data-key="effectTrigger">${ITEM_EFFECT_TRIGGERS.map(([key,label])=>`<option value="${key}" ${item.effectTrigger===key?"selected":""}>${label}</option>`).join("")}</select></label><label class="field"><span>Status afetado</span><select data-inventory="${i}" data-key="effectStat">${ITEM_EFFECT_STATS.map(([key,label])=>`<option value="${key}" ${item.effectStat===key?"selected":""}>${label}</option>`).join("")}</select></label><label class="field"><span>Alteração</span><input data-inventory="${i}" data-key="effectAmount" type="number" value="${n(item.effectAmount)}"></label><label class="field checkbox-field"><input data-inventory="${i}" data-key="damageVisible" type="checkbox" ${item.damageVisible?"checked":""}><span>Mostrar dados de dano</span></label><label class="field"><span>Dados de dano (ex.: 2d6 + 1d4)</span><input data-inventory="${i}" data-key="damageDice" value="${esc(formatDamageDice(item.damageDice))}" placeholder="2d6 + 1d4"></label><label class="field checkbox-field"><input data-inventory="${i}" data-key="armorClassVisible" type="checkbox" ${item.armorClassVisible?"checked":""}><span>Mostrar classe de armadura</span></label><label class="field"><span>Classe de armadura</span><input data-inventory="${i}" data-key="armorClass" type="number" min="0" value="${n(item.armorClass)}"></label></div></div>`:`<div class="inventory-player-row"><span class="inventory-player-info"><b>${esc(item.name||"Item sem nome")}</b><small>${esc(item.type||"Outros")}${specializationText(item)?` · Especialização: ${esc(specializationText(item))}`:""} · ${item.realm?`${esc(item.realm)} · `:""}${item.equipped?"Equipado":"Não equipado"}</small>${effect?`<small class="item-effect">${esc(effect)}</small>`:""}${combat?`<small class="item-combat">${esc(combat)}</small>`:""}${description}</span><label class="field inventory-quantity"><span>Quantidade</span><input data-inventory="${i}" data-key="quantity" type="number" min="0" value="${n(item.quantity)}"></label>${item.effectTrigger==="consume"&&n(item.quantity)>0?`<button class="secondary inventory-action" data-inventory-consume="${i}">Consumir</button>`:""}<button class="icon-btn" data-inventory-remove="${i}" title="Descartar item">×</button></div>`;}).join("");
  const sessionItemControls=!readonly&&!isGM()?`<button class="secondary" id="session-item-open">+ Adicionar item da sessão</button><form class="session-item-form" id="session-item-form" hidden><label class="field"><span>Nome do item</span><input id="session-item-name" required maxlength="120"></label><label class="field"><span>Descrição</span><textarea id="session-item-description" rows="2"></textarea></label><label class="field"><span>Quantidade</span><input id="session-item-quantity" type="number" min="0" step="1" value="1"></label><div class="session-item-actions"><button class="primary" type="submit">Adicionar item</button><button class="secondary" type="button" id="session-item-cancel">Cancelar</button></div></form>`:"";
  const inventoryUI=readonly?"":`<button class="inventory-tab-button sheet-side-tab" id="open-inventory" aria-label="Inventário (${s.inventory.length} itens)" title="Inventário (${s.inventory.length})"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V6a5 5 0 0 1 10 0v2M6 8h12a2 2 0 0 1 2 2v10H4V10a2 2 0 0 1 2-2Z"/><path d="M8 8V7a4 4 0 0 1 8 0v1M7 12h10v5H7zM4 12H2v5h2M20 12h2v5h-2"/></svg></button><aside class="sheet-side-panel inventory-window" id="inventory-panel" data-side-panel="inventory" hidden><div class="equipment-drawer-head"><div><div class="eyebrow">PERSONAGEM</div><h2>Inventário</h2></div><button class="icon-btn" id="close-inventory" aria-label="Fechar">×</button></div><div class="inventory-window-content side-panel-content" data-side-panel-content="inventory">${inventoryRows||'<p class="muted">Inventário vazio.</p>'}${sessionItemControls}${isGM()&&!readonly?'<button class="secondary" id="inventory-add">+ Criar item</button>':""}${isGM()&&!readonly?addExistingControl("inventory",s,"inventory"):""}</div></aside>`;
  const equipmentUI=renderEquipmentPanel(s,readonly);
  const notes=`<label class="field"><span>Anotações</span><textarea data-path="notes" rows="4" ${dis}>${esc(s.notes||"")}</textarea></label>`;
  return `<div class="sheet-layout"><div class="sheet-main"><div class="sheet-title"><div><div class="eyebrow">${isGM()?"MODO MESTRE":"SUA PERSONAGEM"}</div><h2>${esc(s.name||"Nova personagem")}</h2></div>${readonly?'<span class="read-only">Somente leitura</span>':isGM()?'<button class="primary" id="new-sheet">Reiniciar ficha</button>':''}</div>
    ${section("Identificação",identification)}
    ${section("Atributos principais",attributes,"Valores-base e distribuição")}
    ${section("Vida e Qi",resources+'<button type="button" class="primary resource-confirm" data-confirm-resource hidden>Confirmar e salvar</button>')}
    ${section("Cultivo",cult)}
    ${section("Artes e proficiências",skillsBody)}
    ${isGM()||specialSkillsVisible?section("Proficiências especiais",specialSkillsBody):""}
    ${section("Destino",`<div class="summary-line"><span>Pontos disponíveis</span><strong>${destinyTotal}</strong>${isGM()&&!readonly?'<button class="secondary" data-points-adjust="destiny" data-sign="1">+ Adicionar</button><button class="secondary" data-points-adjust="destiny" data-sign="-1">− Remover</button>':''}</div>${destinyLockButton}${traitRows||'<p class="muted">Nenhuma característica cadastrada.</p>'}${isGM()&&!readonly?'<button class="secondary" id="force-add-trait">+ Adicionar característica diretamente</button>':''}${traitForm}${traitAddExisting}`)}
    ${section("Anotações",notes)}
    ${readonly?"":'<div class="save-line"><span id="save-status">As alterações ficam pendentes até serem salvas.</span></div>'}</div>${equipmentUI}${inventoryUI}${collectionPanels}</div>`;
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
  syncCatalogFromSheet(active);
  markDirty();
}
function advanceFirstRealm(){
  const rec=isGM()?activeRecord():currentRecord();
  if(!rec?.sheet){alert("Não encontrei uma ficha ativa para avançar.");return;}
  const t=rec.sheet;t.xp ||= {earned:0,spent:0};t.resources ||= {};t.cultivation ||= freshSheet().cultivation;t.skills ||= [];
  if(!isFirstRealmName(t.cultivation.realm)){alert(`Reino atual não reconhecido: ${t.cultivation.realm||"(vazio)"}. O botão só funciona no Reino Embrionário.`);return;}
  const current=firstRealmStageIndex(t.cultivation.stage);
  if(current===null){alert(`Estágio atual não reconhecido: ${t.cultivation.stage||"(vazio)"}. Peça ao mestre para ajustar o campo Estágio atual.`);return;}
  if(current>=FIRST_REALM_STAGES.length){alert("O personagem já chegou ao sexto chakra, limite desta progressão.");return;}
  const next=FIRST_REALM_STAGES[current],xpAvailable=Math.max(0,n(t.xp.earned)-n(t.xp.spent));
  if(!isGM()&&xpAvailable<next.xp){alert(`São necessários ${next.xp} XP para avançar; há ${xpAvailable} XP disponível(is).`);return;}
  const xpCost=xpAvailable>=next.xp?next.xp:0,used=[...t.skills,...(t.specialSkills||[])].filter(x=>x.status==="approved").reduce((sum,x)=>sum+n(x.level),0);
  const message=`Avançar para o ${current+1}º Chakra — ${next.name}?\n\n${xpCost?`Custo: ${xpCost} XP`:"Avanço do mestre sem custo de XP"}\nGanho: +1 Ponto de Proficiência e +${next.qi} Qi máximo${current===4?"; +1 Físico, +1 Mente e +1 Destreza":""}.${Math.max(0,n(t.skillBudget)-used)>0?"\nPontos de proficiência não distribuídos serão perdidos.":""}`;
  if(!confirm(message))return;
  t.xp.spent=n(t.xp.spent)+xpCost;t.skillBudget=used+1;t.resources.qiMax=n(t.resources.qiMax)+next.qi;t.cultivation.stage=`${current+1}º Chakra — ${next.name}`;t.cultivation.unlockedBenefits ||= [];
  for(const benefit of next.benefits)if(!t.cultivation.unlockedBenefits.includes(benefit))t.cultivation.unlockedBenefits.push(benefit);
  if(current===4){if(t.attributeLocked)t.attributeFloor ||= {...t.attrs};for(const key of ["fisico","mente","destreza"]){t.attrs[key]=n(t.attrs[key])+1;if(t.attributeLocked)t.attributeFloor[key]=n(t.attributeFloor[key])+1;}t.cultivation.spiritualSense="Alcance de 1 metro de raio";}
  rec.sheet=t;rec.updatedAt=Date.now();rec.ownerName=t.name||rec.ownerName||"Jogador";if(!isGM())sheet=t;syncCatalogFromSheet(t);markDirty();render();
}
function openSidePanel(which){
  const workspace=$(".sheet-layout");
  if(!workspace){closeSidePanel();return;}
  sidePanelOpen=which;
  workspace.classList.add("panel-open");
  document.documentElement.classList.add("side-popover-open");
  document.body.classList.add("side-popover-open");
  $$(".sheet-side-panel[data-side-panel]").forEach(panel=>panel.hidden=panel.dataset.sidePanel!==which);
  if(!sidePopoverExpanded){sidePopoverExpanded=true;actionWidthQueue=actionWidthQueue.catch(()=>{}).then(()=>OBR.action.setWidth(1000));actionWidthQueue.catch(error=>console.warn("Não foi possível expandir o popover do Owlbear",error));}
}
function closeSidePanel(){
  const workspace=$(".sheet-layout");
  sidePanelOpen=null;
  workspace?.classList.remove("panel-open");
  document.documentElement.classList.remove("side-popover-open");
  document.body.classList.remove("side-popover-open");
  $$(".sheet-side-panel[data-side-panel]").forEach(panel=>panel.hidden=true);
  if(sidePopoverExpanded){sidePopoverExpanded=false;actionWidthQueue=actionWidthQueue.catch(()=>{}).then(()=>OBR.action.setWidth(580));actionWidthQueue.catch(error=>console.warn("Não foi possível restaurar o popover do Owlbear",error));}
}
function bind(){
  const main=$("#main");if(main)main.onclick=event=>{if(event.target.closest("#advance-first-realm")){event.preventDefault();advanceFirstRealm();}};
  $$ ("[data-open-view]").forEach(button=>button.addEventListener("click",()=>changeAppView(button.dataset.openView)));
  $("#show-view-menu")?.addEventListener("click",()=>changeAppView("launcher"));
  $$ ("[data-open-side-panel]").forEach(button=>button.addEventListener("click",()=>{const key=button.dataset.openSidePanel;if(sidePanelOpen===key)closeSidePanel();else openSidePanel(key);}));
  $$ ("[data-close-side-panel]").forEach(button=>button.addEventListener("click",closeSidePanel));
  $$('[data-inventory][data-key="quantity"]').forEach(el=>{const item=editableSheet()?.inventory[Number(el.dataset.inventory)];if(!isGM()&&!item?.quantityEditable)el.disabled=true;});
  $$ ("[data-row-edit]").forEach(b=>b.addEventListener("click",()=>{const row=b.closest(".sheet-item"),wasEditing=row?.classList.contains("editing"),menu=b.closest(".row-menu");if(menu)menu.open=false;if(wasEditing)render();else row?.classList.add("editing");}));
  $$ ("[data-path],[data-inventory],[data-trait-text],[data-trait-cost],[data-skill-text],[data-skill-level],[data-collection],[data-catalog-field],[data-xp],#xp-adjustment").forEach(el=>{el.addEventListener("input",markDirty);el.addEventListener("change",markDirty);});
  $("#save-changes")?.addEventListener("click",commitChanges);
  $$ ("[data-gm-tab]").forEach(b=>b.addEventListener("click",()=>{gmTab=b.dataset.gmTab;render();}));
  $("#configure-sheets")?.addEventListener("click",configureSheets);
  $("#clear-extension-data")?.addEventListener("click",async()=>{if(!isGM())return;if(!confirm("Apagar todas as fichas e dados desta extensão nesta sala? Isso também apaga a linha da planilha conectada."))return;try{if(sheetsConfig)await postSheetsRoom(sheetsConfig,{},"clear");clearInterval(sheetsPoll);sheetsConfig=null;roomData={};sheet=null;selectedId=null;selectedIndependentId=null;await OBR.room.setMetadata({[KEY]:{},[SHEETS_KEY]:null});await OBR.scene.setMetadata({[KEY]:{}});sheetsStatus="Dados apagados";render();}catch(error){alert(`Não foi possível limpar os dados: ${error.message||error}`);}});
  $$ ("[data-select]").forEach(b=>b.addEventListener("click",()=>{selectedId=b.dataset.select;render();}));
  $("#gm-character-switch")?.addEventListener("change",e=>{selectedId=e.target.value||null;render();});
  $("#toggle-initiative")?.addEventListener("click",async()=>{if(!isGM())return;const meta=await OBR.room.getMetadata(),previous=meta[BATTLE_KEY]||{};let next;if(previous.open)next={...previous,open:false};else if(["rolling","ready","battle"].includes(previous.phase))next={...previous,open:true,candidates:initiativeCandidates()};else next={open:true,visible:false,phase:"setup",entries:[],round:1,turn:0,candidates:initiativeCandidates()};await OBR.room.setMetadata({[BATTLE_KEY]:next});await OBR.broadcast.sendMessage(NS+"/initiative-state",next,{destination:"ALL"});});
  $$ ("[data-independent-mark]").forEach(input=>input.addEventListener("change",()=>{if(!isGM())return;const record=masterData().independent.find(r=>r.id===input.dataset.independentMark);if(!record)return;record.combatMark=Array.from(input.value).filter(ch=>/[\p{L}\p{N}]/u.test(ch)).slice(0,2).join("").toLocaleUpperCase("pt-BR");markDirty();render();}));

  $$ ("[data-combat-mark]").forEach(input=>input.addEventListener("change",()=>{if(!isGM())return;const record=roomData[input.dataset.combatMark];if(!record)return;record.combatMark=Array.from(input.value).filter(ch=>/[\p{L}\p{N}]/u.test(ch)).slice(0,2).join("").toLocaleUpperCase("pt-BR");markDirty();render();}));
  $$ ("[data-combat-sheet-select]").forEach(button=>button.addEventListener("click",()=>{if(!isGM())return;selectedId=button.dataset.combatSheetSelect;gmTab="characters";render();}));

  $$ ("[data-select-independent]").forEach(b=>b.addEventListener("click",()=>{selectedIndependentId=b.dataset.selectIndependent;render();}));
  $("#lock-identity")?.addEventListener("click",async()=>{const t=editableSheet();if(!t||isGM())return;t.identityLocked=true;await persist();render();});
  $("#choose-import")?.addEventListener("click",()=>{if(isGM())$("#import-sheets")?.click();});
  $("#export-selected")?.addEventListener("click",()=>{if(!isGM())return;const record=activeRecord();if(record)downloadJSON({format:"mundo-cultivo-sheet",version:1,exportedAt:new Date().toISOString(),ownerName:record.ownerName||"",sheet:record.sheet},`${safeFileName(record.sheet?.name||"ficha")}.json`);});
  $("#export-all")?.addEventListener("click",()=>{if(!isGM())return;const records=Object.entries(roomData).filter(([id,r])=>id!==MASTER_DATA_KEY&&r?.sheet).map(([,r])=>({ownerName:r.ownerName||"",sheet:r.sheet})).concat(masterData().independent.map(r=>({ownerName:r.ownerName||"",sheet:r.sheet})));downloadJSON({format:"mundo-cultivo-backup",version:1,exportedAt:new Date().toISOString(),sheets:records},"fichas-mundo-cultivo.json");});
  $("#import-sheets")?.addEventListener("change",async e=>{if(!isGM())return;const files=[...e.target.files||[]];if(!files.length)return;let imported=0;try{for(const file of files){const parsed=JSON.parse(await file.text());const candidates=parsed.format==="mundo-cultivo-backup"?parsed.sheets||[]:parsed.format==="mundo-cultivo-sheet"?[parsed]:parsed.sheet?[parsed]:parsed.attrs||parsed.name?[{sheet:parsed}]:[];for(const candidate of candidates){const incoming=candidate.sheet||candidate;if(!incoming||typeof incoming!=="object")continue;const normalized={...freshSheet(),...copyJSON(incoming),attrs:{...freshSheet().attrs,...incoming.attrs},resources:{...freshSheet().resources,...incoming.resources},cultivation:{...freshSheet().cultivation,...incoming.cultivation},xp:{...freshSheet().xp,...incoming.xp},collections:{...freshSheet().collections,...incoming.collections},collectionVisible:{...freshSheet().collectionVisible,...incoming.collectionVisible}};normalized.name=String(normalized.name||candidate.ownerName||"Ficha importada");const id=`ind-${crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)}`;const record={id,ownerName:candidate.ownerName||normalized.name,sheet:normalized,updatedAt:Date.now()};masterData().independent.push(record);syncCatalogFromSheet(normalized);imported++;}}if(!imported)throw new Error("Nenhuma ficha reconhecida nos arquivos.");markDirty();alert(`${imported} ficha(s) importada(s) como ficha(s) independente(s). Clique em Salvar mudanças para gravar.`);gmTab="independent";selectedIndependentId=masterData().independent.at(-1)?.id;render();}catch(error){alert(`Falha ao importar: ${error.message||error}`);}finally{e.target.value="";}});
  $("#create-own-character")?.addEventListener("click",async()=>{roomData[currentUser]={ownerId:currentUser,ownerName:currentName||currentUser,sheet:freshSheet(),updatedAt:Date.now()};sheet=roomData[currentUser].sheet;markDirty();render();});
  $("#create-character")?.addEventListener("click",async()=>{const id=$("#create-owner").value,p=partyPlayers.find(x=>x.id===id);if(!id||roomData[id])return;roomData[id]={ownerId:id,ownerName:p?.name||id,sheet:freshSheet(),updatedAt:Date.now()};selectedId=id;markDirty();render();});
  $$ ("[data-delete-character]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.deleteCharacter;if(!confirm(`Excluir a ficha de ${roomData[id]?.ownerName||"este jogador"}?`))return;delete roomData[id];if(selectedId===id)selectedId=Object.keys(roomData).find(k=>k!==MASTER_DATA_KEY&&roomData[k]?.ownerId)||null;markDirty();render();}));
  $("#create-independent")?.addEventListener("click",async()=>{const id=`ind-${crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)}`,record={id,ownerName:"Ficha independente",sheet:freshSheet(),updatedAt:Date.now()};masterData().independent.push(record);selectedIndependentId=id;markDirty();render();});
  $$ ("[data-delete-independent]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Excluir esta ficha independente?"))return;const data=masterData(),record=data.independent.find(x=>x.id===b.dataset.deleteIndependent);data.independent=data.independent.filter(x=>x.id!==b.dataset.deleteIndependent);if(selectedIndependentId===b.dataset.deleteIndependent)selectedIndependentId=data.independent[0]?.id||null;markDirty();render();}));
  $("#master-catalog-type")?.addEventListener("change",e=>{masterCatalogType=e.target.value;render();});
  $("#new-catalog-type")?.addEventListener("change",e=>{const field=$("#new-weapon-attributes");if(field)field.hidden=!sameItemType(e.target.value,"Arma");});
  $("#master-add-catalog")?.addEventListener("click",async()=>{const type=masterCatalogType,schema=CATALOG_SCHEMAS[type],item={};for(const [key,,kind] of schema){const el=$(`#new-catalog-${key}`);item[key]=kind==="categories"?$$('[data-new-category]:checked').map(x=>x.dataset.newCategory):kind==="multi"?$$('[data-new-specialization]:checked').map(x=>x.dataset.newSpecialization):kind==="weaponAttributes"?$$('[data-new-weapon-attribute]:checked').map(x=>x.dataset.newWeaponAttribute):kind==="toggle"?!!el?.checked:kind==="dice"?parseDamageDice(el?.value):kind==="number"?n(el?.value):el?.value?.trim()||"";}if(type==="skills"){item.level=Math.max(1,item.level);if(!item.categories.length){alert("Marque pelo menos uma categoria para esta proficiência.");return;}}if(!item.name){alert("Informe um nome para o registro.");return;}const entries=masterData().catalog[type]||[];if(entries.some(x=>catalogName(x.name)===catalogName(item.name))){alert("Esse nome já existe na ficha mestra.");return;}addCatalogEntry(type,item);markDirty();render();});
  $$ ("[data-catalog-field]").forEach(el=>el.addEventListener("change",async()=>{const type=masterCatalogType,index=Number(el.dataset.catalogIndex),key=el.dataset.catalogField,value=el.type==="checkbox"?el.checked:key==="damageDice"?parseDamageDice(el.value):el.multiple?[...el.selectedOptions].map(x=>x.value):el.type==="number"?n(el.value):el.value.trim(),items=masterData().catalog[type]||[];if(key==="name"&&items.some((x,i)=>i!==index&&catalogName(x.name)===catalogName(value))){alert("Esse nome já existe na ficha mestra.");render();return;}items[index][key]=value;markDirty();}));
  $$ ("[data-catalog-category]").forEach(el=>el.addEventListener("change",()=>{const index=Number(el.dataset.catalogCategory),items=masterData().catalog[masterCatalogType]||[];items[index].categories=$$(`[data-catalog-category="${index}"]:checked`).map(x=>x.dataset.category);markDirty();}));
  $$ ("[data-catalog-specialization]").forEach(el=>el.addEventListener("change",()=>{const index=Number(el.dataset.catalogSpecialization),item=(masterData().catalog[masterCatalogType]||[])[index];if(!item)return;item.specializations=$$(`[data-catalog-specialization="${index}"]:checked`).map(x=>x.dataset.specialization);markDirty();}));
  $$ ("[data-catalog-weapon-attribute]").forEach(el=>el.addEventListener("change",()=>{const index=Number(el.dataset.catalogWeaponAttribute),item=(masterData().catalog[masterCatalogType]||[])[index];if(!item)return;item.weaponAttributes=$$(`[data-catalog-weapon-attribute="${index}"]:checked`).map(x=>x.dataset.weaponAttribute);markDirty();}));
  $$ ('[data-catalog-field="type"]').forEach(el=>el.addEventListener("change",()=>{const panel=$(`[data-catalog-weapon-panel="${el.dataset.catalogIndex}"]`);if(panel)panel.hidden=!sameItemType(el.value,"Arma");}));
  $$ ("[data-catalog-remove]").forEach(b=>b.addEventListener("click",()=>{if(!confirm("Remover este registro do catálogo da ficha mestra? Ele não será removido das fichas onde já foi adicionado."))return;(masterData().catalog[masterCatalogType]||[]).splice(Number(b.dataset.catalogRemove),1);markDirty();render();}));
  $$ ("[data-path]").forEach(el=>el.addEventListener("change",async()=>{
    const target=editableSheet();if(!target)return;const path=el.dataset.path;
    if(path.startsWith("cultivation.")&&!isGM()){alert("Somente o mestre pode alterar o cultivo.");render();return;}
    if(["name","age","sex","appearance"].includes(path)&&target.identityLocked&&!isGM()){alert("A identidade está fixada. Somente o mestre pode alterá-la.");render();return;}
    if(path.startsWith("attrs.")){if(!isGM()&&target.attributeLocked){render();return;}const key=path.slice(6),prior=n(target.attrs[key]),floor=!isGM()&&target.attributeFloor?n(target.attributeFloor[key]||3):3,next=Math.max(floor,n(el.value)),used=Object.values(target.attrs).reduce((a,v)=>a+n(v),0)-20-prior+next;if(!isGM()&&used>n(target.attributeBudget)){alert("Pontos de atributos insuficientes.");render();return;}el.value=next;if(isGM()&&target.attributeFloor)target.attributeFloor[key]=next;}
    if(path.startsWith("resources.")&&!isGM()){
      const key=path.slice("resources.".length),isPv=key==="pv",isQi=key==="qi";
      if(isPv&&!target.playerCanEditPv||isQi&&!target.playerCanEditQi||!isPv&&!isQi){alert("O mestre não permitiu alterar esse recurso.");render();return;}
    }
    setPath(target,path,el.type==="checkbox"?el.checked:el.value);await persist();render();
  }));
  $$ ("[data-temp-bonus]").forEach(el=>el.addEventListener("change",async()=>{if(!isGM())return;const target=editableSheet(),key=el.dataset.tempBonus;if(!target||!ATTRIBUTE_FIELDS.some(([field])=>field===key))return;target.temporaryBonuses ||= {};target.temporaryBonuses[key]=n(el.value);await persist();render();}));
  $$ ("[data-reset-temp-bonuses]").forEach(button=>button.addEventListener("click",async()=>{if(!isGM())return;const target=editableSheet();if(!target)return;target.temporaryBonuses=Object.fromEntries(ATTRIBUTE_FIELDS.map(([key])=>[key,0]));await persist();render();}));
  $$ ("[data-resource-value]").forEach(el=>el.addEventListener("input",()=>{const button=$("[data-confirm-resource]");if(button)button.hidden=false;}));
  $$ ("[data-confirm-resource]").forEach(button=>button.addEventListener("click",async()=>{
    const target=editableSheet();if(!target)return;
    target.resources ||= {};
    for(const input of $$("[data-resource-value]")){
      const key=input.dataset.resourceValue;
      if(!isGM()&&((key==="pv"&&!target.playerCanEditPv)||(key==="qi"&&!target.playerCanEditQi)||!["pv","qi"].includes(key)))continue;
      if(!["pv","pvMax","qi","qiMax"].includes(key)||input.value.trim()==="")continue;
      target.resources[key]=n(input.value);
    }
    await persist();await commitChanges();
  }));
  $$ ("[data-resource-permission]").forEach(el=>el.addEventListener("change",async()=>{if(!isGM())return;const target=editableSheet();if(!target)return;target[el.dataset.resourcePermission==="pv"?"playerCanEditPv":"playerCanEditQi"]=el.checked;await persist();render();}));
  $("#lock-attributes")?.addEventListener("click",async()=>{const t=editableSheet();if(n(t.attributeBudget)-(Object.values(t.attrs).reduce((a,v)=>a+n(v),0)-20)>0){alert("Distribua todos os pontos disponíveis antes de fixar os atributos.");return;}t.attributeLocked=true;t.attributeFloor={...t.attrs};await persist();render();});
  $$ ("[data-points-adjust]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),amount=Number(prompt("Quantos pontos?","1"));if(!Number.isInteger(amount)||amount<=0)return;const sign=Number(b.dataset.sign),category=b.dataset.pointsAdjust;const field={attributes:"attributeBudget",destiny:"destinyBonus",skills:"skillBudget"}[category];if(sign>0){t[field]=n(t[field])+amount;if(category==="attributes")t.attributeLocked=false;}else{let minimum=0;if(category==="attributes")minimum=Object.values(t.attrs).reduce((a,v)=>a+n(v),0)-20;else if(category==="skills")minimum=[...t.skills,...t.specialSkills].filter(x=>x.status==="approved").reduce((a,x)=>a+n(x.level),0);else minimum=-(10+t.traits.filter(x=>x.status==="approved").reduce((a,x)=>a+(x.kind==="negative"?n(x.cost):-n(x.cost)),0));if(n(t[field])-amount<minimum){alert("Não é possível remover pontos que já foram distribuídos ou utilizados.");return;}t[field]=n(t[field])-amount;}await persist();render();}));
  $("#proficiency-add")?.addEventListener("click",async()=>{if(isGM())return;const t=editableSheet(),select=$("#proficiency-choice"),item=(masterData().catalog.skills||[])[Number(select?.value)];if(!t||!item)return;const used=[...t.skills,...t.specialSkills].filter(x=>x.status==="approved").reduce((sum,x)=>sum+n(x.level),0);if(n(t.skillBudget)-used<1){alert("Você precisa ter pelo menos 1 ponto disponível.");return;}if(t.skills.some(x=>catalogName(x.name)===catalogName(item.name))){alert("Essa arte ou proficiência já está na ficha.");return;}t.skills.push({name:item.name,level:1,notes:item.notes||"",categories:[...(item.categories||[])],status:"approved"});await persist();render();});
  const applyCategoryFilter=(filterSelector,selectId,emptyId,addId)=>{const filters=$$(filterSelector+":checked").map(x=>x.dataset.proficiencyFilter||x.dataset.specialProficiencyFilter||x.value),select=$(selectId),options=[...(select?.options||[])].filter(x=>x.value!=="");if(!select)return;options.forEach(option=>{const categories=(option.dataset.categories||"").split("|").filter(Boolean);option.hidden=filters.length>0&&categories.length>0&&!categories.some(category=>filters.includes(category));});const visible=options.filter(option=>!option.hidden),empty=$(emptyId),add=$(addId);if(select.selectedOptions[0]?.hidden&&visible.length)select.value=visible[0].value;if(empty)empty.hidden=visible.length>0;if(add)add.disabled=visible.length===0||skillAvailable<1;};
  $$ ("[data-proficiency-filter]").forEach(el=>el.addEventListener("change",()=>applyCategoryFilter("[data-proficiency-filter]","#proficiency-choice","#proficiency-filter-empty","#proficiency-add")));
  $$ ("[data-special-proficiency-filter]").forEach(el=>el.addEventListener("change",()=>applyCategoryFilter("[data-special-proficiency-filter]","#special-skill-choice","#special-proficiency-filter-empty","#special-skill-request")));
  $$ ("[data-proficiency-advance]").forEach(b=>b.addEventListener("click",async()=>{if(isGM())return;const t=editableSheet(),skill=t?.skills[Number(b.dataset.proficiencyAdvance)];if(!skill||skill.status!=="approved"||skill.requestStatus==="pending")return;const used=[...t.skills,...t.specialSkills].filter(x=>x.status==="approved").reduce((sum,x)=>sum+n(x.level),0);if(n(t.skillBudget)-used<1){alert("Você não tem pontos disponíveis para avançar.");return;}if(n(skill.level)>=9){alert("Essa proficiência já chegou ao nível máximo (9).");return;}if(n(skill.level)>=5){skill.requestStatus="pending";skill.requestedLevel=n(skill.level)+1;}else skill.level=n(skill.level)+1;await persist();render();}));
  $$ ("[data-xp]").forEach(el=>el.addEventListener("change",async()=>{const t=editableSheet();if(!t||!isGM())return;t.xp.checks[Number(el.dataset.xp)]=el.checked;await persist();}));
  $$ ("[data-skill-text]").forEach(el=>el.addEventListener("change",async()=>{const x=editableSheet().skills[Number(el.dataset.skillText)];x[el.dataset.key]=el.value.trim();await persist();}));
  $$ ("[data-skill-level]").forEach(el=>el.addEventListener("change",async()=>{editableSheet().skills[Number(el.dataset.skillLevel)].level=Math.min(9,Math.max(1,n(el.value)));await persist();}));
  $$ ("[data-special-skill-text]").forEach(el=>el.addEventListener("change",async()=>{const x=editableSheet().specialSkills[Number(el.dataset.specialSkillText)];x[el.dataset.key]=el.value.trim();await persist();}));
  $$ ("[data-special-skill-level]").forEach(el=>el.addEventListener("change",async()=>{editableSheet().specialSkills[Number(el.dataset.specialSkillLevel)].level=Math.min(9,Math.max(1,n(el.value)));await persist();}));
  $$ ("[data-skill-approve]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),x=t.skills[Number(b.dataset.skillApprove)],used=[...t.skills,...t.specialSkills].filter(y=>y.status==="approved").reduce((sum,y)=>sum+n(y.level),0);x.level=Math.max(1,n(x.level));if(x.level>n(t.skillBudget)-used){alert("Pontos de artes e proficiências insuficientes.");return;}x.status="approved";await persist();render();}));
  $$ ("[data-skill-request-approve]").forEach(b=>b.addEventListener("click",async()=>{if(!isGM())return;const t=editableSheet(),x=t.skills[Number(b.dataset.skillRequestApprove)],used=[...t.skills,...t.specialSkills].filter(y=>y.status==="approved").reduce((sum,y)=>sum+n(y.level),0);if(!x||x.requestStatus!=="pending")return;if(n(t.skillBudget)-used<1){alert("Pontos de artes e proficiências insuficientes.");return;}x.level=Math.min(9,Math.max(n(x.level)+1,n(x.requestedLevel)));delete x.requestStatus;delete x.requestedLevel;await persist();render();}));
  $("#toggle-special-skills")?.addEventListener("click",async()=>{if(!isGM())return;const t=editableSheet();t.specialSkillsVisible=!t.specialSkillsVisible;await persist();render();});
  $("#toggle-destiny-suggestions")?.addEventListener("click",async()=>{if(!isGM())return;const t=editableSheet();t.destinySuggestionsLocked=!t.destinySuggestionsLocked;await persist();render();});
  $("#special-skill-request")?.addEventListener("click",async()=>{if(isGM())return;const t=editableSheet(),item=(masterData().catalog.specialSkills||[])[Number($("#special-skill-choice")?.value)];if(!t||!item||!t.specialSkillsVisible)return;if(t.specialSkills.some(x=>catalogName(x.name)===catalogName(item.name))){alert("Essa proficiência especial já está na ficha.");return;}if(n(t.skillBudget)-[...t.skills,...t.specialSkills].filter(x=>x.status==="approved").reduce((sum,x)=>sum+n(x.level),0)<1){alert("Você precisa ter pelo menos 1 ponto disponível.");return;}t.specialSkills.push({name:item.name,notes:item.notes||"",categories:[...(item.categories||[])],level:0,status:"pending",requestType:"acquire"});await persist();render();});
  $$ ("[data-special-skill-advance]").forEach(b=>b.addEventListener("click",async()=>{if(isGM())return;const t=editableSheet(),x=t?.specialSkills[Number(b.dataset.specialSkillAdvance)];if(!x||x.status!=="approved"||x.requestStatus==="pending")return;if(n(t.skillBudget)-[...t.skills,...t.specialSkills].filter(y=>y.status==="approved").reduce((sum,y)=>sum+n(y.level),0)<1){alert("Você não tem pontos disponíveis para avançar.");return;}x.requestStatus="pending";x.requestedLevel=n(x.level)+1;await persist();render();}));
  $$ ("[data-special-skill-approve]").forEach(b=>b.addEventListener("click",async()=>{if(!isGM())return;const t=editableSheet(),x=t?.specialSkills[Number(b.dataset.specialSkillApprove)];if(!x)return;const used=[...t.skills,...t.specialSkills].filter(y=>y.status==="approved").reduce((sum,y)=>sum+n(y.level),0);if(n(t.skillBudget)-used<1){alert("Pontos de artes e proficiências insuficientes.");return;}if(x.status==="pending"){x.level=1;x.status="approved";delete x.requestType;}else if(x.requestStatus==="pending"){x.level=n(x.requestedLevel);delete x.requestStatus;delete x.requestedLevel;}await persist();render();}));
  $$ ("[data-special-skill-reject]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),i=Number(b.dataset.specialSkillReject),x=t?.specialSkills[i];if(!t||!x)return;if(x.status==="pending")t.specialSkills.splice(i,1);else{delete x.requestStatus;delete x.requestedLevel;}await persist();render();}));
  $$ ("[data-special-skill-remove]").forEach(b=>b.addEventListener("click",async()=>{if(!isGM())return;editableSheet().specialSkills.splice(Number(b.dataset.specialSkillRemove),1);await persist();render();}));
  $$ ("[data-skill-request-reject]").forEach(b=>b.addEventListener("click",async()=>{if(!isGM())return;const x=editableSheet().skills[Number(b.dataset.skillRequestReject)];if(!x)return;delete x.requestStatus;delete x.requestedLevel;await persist();render();}));
  $$ ("[data-skill-remove]").forEach(b=>b.addEventListener("click",async()=>{editableSheet().skills.splice(Number(b.dataset.skillRemove),1);await persist();render();}));
  $$ ("[data-collection]").forEach(el=>el.addEventListener("change",async()=>{if(!isGM())return;const s=editableSheet(),item=s.collections[el.dataset.collection][Number(el.dataset.index)];item[el.dataset.key]=el.value;await persist();}));
  $$ ("[data-collection-add]").forEach(b=>b.addEventListener("click",async()=>{if(!isGM())return;const s=editableSheet(),key=b.dataset.collectionAdd;const values=key==="recipes"?{kind:s.recipeTypes[0]||"Forja",name:"",ingredients:"",degree:"",description:""}:{name:"",description:"",grade:"",mastery:"",compatibility:""};s.collections[key].push(values);await persist();render();}));
  $$ ("[data-collection-remove]").forEach(b=>b.addEventListener("click",async()=>{if(!isGM())return;editableSheet().collections[b.dataset.collectionRemove].splice(Number(b.dataset.index),1);await persist();render();}));
  $$ ("[data-add-existing]").forEach(b=>b.addEventListener("click",async()=>{const s=editableSheet(),type=b.dataset.addExisting,target=b.dataset.target,select=$$('[data-existing-select]').find(x=>x.dataset.existingSelect===type&&x.dataset.target===target),index=Number(select?.value),item=(masterData().catalog[type]||[])[index];if(!s||!item||!select?.value)return;if(target==="traits"&&!isGM()&&s.destinySuggestionsLocked)return;if(!isGM()&&!inventoryNames(s).has(catalogName(item.name))){alert("Você precisa possuir esse item no inventário para adicioná-lo.");return;}const current=target==="traits"?s.traits:target==="skills"?s.skills:target==="specialSkills"?s.specialSkills:target==="inventory"?s.inventory:s.collections[target]||[];if(target!=="inventory"&&current.some(x=>catalogName(x.name)===catalogName(item.name))){alert("Esse registro já está nesta ficha.");return;}if(target==="specialSkills"){const used=[...s.skills,...s.specialSkills].filter(x=>x.status==="approved").reduce((sum,x)=>sum+n(x.level),0);if(n(s.skillBudget)-used<1){alert("Não há pontos disponíveis para adicionar essa proficiência especial.");return;}s.specialSkills.push({...structuredClone(item),status:"approved",level:1});}else if(target==="traits")s.traits.push({...structuredClone(item),status:isGM()?"pending":"approved",cost:n(item.cost)});else if(target==="skills")s.skills.push({...structuredClone(item),status:"approved",level:1,categories:[...(item.categories||[])]});else if(target==="inventory")s.inventory.push({...structuredClone(item),type:allInventoryTypes().includes(item.type)?item.type:"Outros",quantity:Math.max(1,n(item.quantity))});else s.collections[target].push(structuredClone(item));await persist();render();if(target==="inventory")openSidePanel("inventory");}));
  $$ ("[data-toggle-collection]").forEach(b=>b.addEventListener("click",async()=>{if(!isGM())return;const s=editableSheet(),key=b.dataset.toggleCollection;s.collectionVisible[key]=!s.collectionVisible[key];await persist();render();}));
  $("#add-recipe-type")?.addEventListener("click",async()=>{const type=prompt("Nome do novo tipo de receita:");if(!type?.trim())return;const types=masterData().recipeTypes;if(!types.some(x=>catalogName(x)===catalogName(type)))types.push(type.trim());markDirty();render();});
  $("#add-inventory-type")?.addEventListener("click",()=>{if(!isGM())return;const name=prompt("Nome do novo tipo de item:")?.trim();if(!name)return;const data=masterData();if(allInventoryTypes().some(type=>catalogName(type)===catalogName(name))){alert("Esse tipo de item já existe.");return;}data.inventoryTypes.push(name);markDirty();render();});
  $$ ("[data-inventory-specialization]").forEach(el=>el.addEventListener("change",async()=>{const index=Number(el.dataset.inventorySpecialization),item=editableSheet()?.inventory[index];if(!item)return;item.specializations=$$(`[data-inventory-specialization="${index}"]:checked`).map(x=>x.dataset.specialization);await persist();}));
  $$ ("[data-inventory-weapon-attribute]").forEach(el=>el.addEventListener("change",async()=>{const index=Number(el.dataset.inventoryWeaponAttribute),item=editableSheet()?.inventory[index];if(!item||!isGM())return;item.weaponAttributes=$$(`[data-inventory-weapon-attribute="${index}"]:checked`).map(x=>x.dataset.weaponAttribute);await persist();}));
  $$ ("[data-inventory]").forEach(el=>el.addEventListener("change",async()=>{const item=editableSheet().inventory[Number(el.dataset.inventory)],key=el.dataset.key;if(!item||!isGM()&&!item.sessionItem&&((key==="quantity"&&!item.quantityEditable)||key==="quantityEditable")||!isGM()&&item.sessionItem&&!["name","description","quantity"].includes(key))return;item[key]=el.type==="checkbox"?el.checked:key==="damageDice"?parseDamageDice(el.value):item.sessionItem&&key==="quantity"?Math.max(0,Math.floor(n(el.value))):["quantity","effectAmount","armorClass"].includes(key)?n(el.value):el.value;await persist();if(["type","damageVisible","armorClassVisible","damageDice","armorClass","quantityEditable"].includes(key))render();}));
  $$ ("[data-inventory-equip]").forEach(b=>b.addEventListener("click",async()=>{const item=editableSheet()?.inventory[Number(b.dataset.inventoryEquip)];if(!item||item.effectTrigger!=="equipped")return;item.equipped=!item.equipped;await persist();render();}));
  $$ ("[data-inventory-consume]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),item=t?.inventory[Number(b.dataset.inventoryConsume)];if(!t||!item||item.effectTrigger!=="consume"||n(item.quantity)<1)return;if(!applyConsumedItemEffect(t,item)){alert("O status configurado para este item não é válido.");return;}item.quantity=n(item.quantity)-1;await persist();render();openSidePanel("inventory");}));
  $("#session-item-open")?.addEventListener("click",()=>{const form=$("#session-item-form");if(!form)return;form.hidden=!form.hidden;if(!form.hidden)$("#session-item-name")?.focus();});
  $("#session-item-cancel")?.addEventListener("click",()=>{const form=$("#session-item-form");if(form)form.hidden=true;});
  $("#session-item-form")?.addEventListener("submit",async event=>{event.preventDefault();if(isGM())return;const name=$("#session-item-name")?.value.trim();if(!name){alert("Informe o nome do item.");return;}editableSheet().inventory.push({sessionItem:true,name,description:$("#session-item-description")?.value.trim()||"",quantity:Math.max(0,Math.floor(n($("#session-item-quantity")?.value)))});await persist();render();openSidePanel("inventory");});
  $("#inventory-add")?.addEventListener("click",async()=>{editableSheet().inventory.push({name:"",type:"Outros",quantity:1,specializations:[],realm:"",description:""});await persist();render();openSidePanel("inventory");});
  $$ ("[data-inventory-remove]").forEach(b=>b.addEventListener("click",async()=>{editableSheet().inventory.splice(Number(b.dataset.inventoryRemove),1);await persist();render();openSidePanel("inventory");}));
  $("#open-equipment")?.addEventListener("click",()=>openSidePanel("equipment"));
  $("#close-equipment")?.addEventListener("click",closeSidePanel);
  $("#open-inventory")?.addEventListener("click",()=>openSidePanel("inventory"));
  $("#close-inventory")?.addEventListener("click",closeSidePanel);
  $$ ("[data-equip-item]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),item=t?.inventory[Number(b.dataset.equipItem)],rules=normalizeEquipmentRules(t?.equipmentRules);if(!t||!item)return;const type=allInventoryTypes().find(x=>sameItemType(x,item.type))||"Outros",rule=rules[type],used=t.inventory.filter(x=>sameItemType(x.type,type)&&x.equipped).length;if(!rule?.enabled){alert(`O mestre não habilitou equipamentos do tipo ${type}.`);return;}if(used>=rule.limit){alert(`Todas as vagas de ${type} estão ocupadas (${used}/${rule.limit}).`);return;}if(n(item.quantity)<1){alert("A quantidade deste item precisa ser maior que zero.");return;}item.equipped=true;await persist();render();openSidePanel("equipment");}));
  $$ ("[data-unequip-item]").forEach(b=>b.addEventListener("click",async()=>{const item=editableSheet()?.inventory[Number(b.dataset.unequipItem)];if(!item)return;item.equipped=false;await persist();render();openSidePanel("equipment");}));
  $$ ("[data-combat-action]").forEach(b=>b.addEventListener("click",async()=>{
    const s=isGM()?combatSheet():editableSheet(),index=Number(b.dataset.weaponIndex),item=s?.inventory?.[index],kind=b.dataset.combatAction;
    if(!s||!item||!item.equipped||!sameItemType(item.type,"Arma"))return;
    const notation=kind==="attack"?"1d20":formatDamageDice(item.damageDice);if(!notation)return;
    const attribute=weaponCombatAttribute(s,item),proficiency=weaponProficiency(s,item);b.disabled=true;b.textContent="Rolando…";
    try{
      const result=await requestDicePlusRoll(notation);if(!result?.result)return;
      const dieTotal=n(result.result.totalValue);
      if(kind==="attack")lastCombatRoll={kind,weaponName:item.name||"Arma",dieTotal,attributeName:attribute.label,attributeValue:attribute.value,total:dieTotal+attribute.value};
      else{const attributeHalf=Math.floor(attribute.value/2),baseDamage=dieTotal+attributeHalf;lastCombatRoll={kind,weaponName:item.name||"Arma",dieTotal,attributeName:attribute.label,attributeValue:attribute.value,attributeHalf,level:proficiency.level,proficiencyName:proficiency.name,multiplier:proficiency.multiplier,total:Math.ceil(baseDamage*proficiency.multiplier)};}
      await OBR.broadcast.sendMessage(`${NS}/combat-result`,{...lastCombatRoll,playerName:currentName||await OBR.player.getName(),characterName:s.name||"Personagem",source:NS,rollId:result.rollId},{destination:"ALL"});
      render();
    }catch(error){alert(`Não foi possível concluir a rolagem no Dice+: ${error.message||error}`);}
    finally{if(b.isConnected){b.disabled=false;b.textContent=kind==="attack"?"Atacar":"Rolar dano";}}
  }));
  $$ ("[data-equipment-enabled]").forEach(el=>el.addEventListener("change",async()=>{if(!isGM())return;const t=editableSheet(),type=el.dataset.equipmentEnabled;t.equipmentRules=normalizeEquipmentRules(t.equipmentRules);t.equipmentRules[type].enabled=el.checked;if(!el.checked)t.inventory.filter(item=>sameItemType(item.type,type)).forEach(item=>item.equipped=false);await persist();render();openSidePanel("equipment");}));
  $$ ("[data-equipment-limit]").forEach(el=>el.addEventListener("change",async()=>{if(!isGM())return;const t=editableSheet(),type=el.dataset.equipmentLimit;t.equipmentRules=normalizeEquipmentRules(t.equipmentRules);const limit=Math.max(0,Math.floor(n(el.value)));t.equipmentRules[type].limit=limit;t.inventory.filter(item=>sameItemType(item.type,type)&&item.equipped).slice(limit).forEach(item=>item.equipped=false);await persist();render();openSidePanel("equipment");}));
  $$ ("[data-trait-remove]").forEach(b=>b.addEventListener("click",async()=>{editableSheet().traits.splice(Number(b.dataset.index),1);await persist();render();}));
  $$ ("[data-trait-cost]").forEach(el=>el.addEventListener("change",async()=>{editableSheet().traits[Number(el.dataset.traitCost)].cost=Math.max(0,n(el.value));await persist();}));
  $$ ("[data-trait-text]").forEach(el=>el.addEventListener("change",async()=>{const t=editableSheet().traits[Number(el.dataset.traitText)];t[el.dataset.key]=el.value.trim();await persist();}));
  $$ ("[data-trait-approve]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),trait=t.traits[Number(b.dataset.traitApprove)],total=10+n(t.destinyBonus)+t.traits.filter(x=>x.status==="approved").reduce((a,x)=>a+(x.kind==="negative"?n(x.cost):-n(x.cost)),0);if(trait.kind==="positive"&&n(trait.cost)>total){alert("Pontos de Destino insuficientes para propor esse custo.");return;}trait.status="awaiting-player";await persist();render();}));
  $$ ("[data-trait-response]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet().traits[Number(b.dataset.traitResponse)];t.status=b.dataset.answer==="accept"?"approved":"declined";await persist();render();}));
  $("#trait-propose")?.addEventListener("click",async()=>{const t=editableSheet();if(t.destinySuggestionsLocked){alert("O mestre bloqueou novas sugestões de características de Destino.");return;}const name=$("#trait-name").value.trim(),effect=$("#trait-effect").value.trim();if(!name||!effect){alert("Preencha nome e efeito.");return;}t.traits.push({name,effect,kind:$("#trait-kind").value,status:"pending",cost:0});await persist();render();});
  $("#force-add-trait")?.addEventListener("click",async()=>{if(!isGM())return;const t=editableSheet();if(!t)return;const name=prompt("Nome da característica:")?.trim(),effect=prompt("Efeito da característica:")?.trim();if(!name||!effect)return;if(t.traits.some(x=>catalogName(x.name)===catalogName(name))){alert("Essa característica já está nesta ficha.");return;}const kind=prompt("Tipo: positiva ou negativa?","positiva")?.trim().toLowerCase();if(!["positiva","positive","negativa","negative"].includes(kind)){alert("Informe positiva ou negativa.");return;}const costInput=prompt("Pontos de Destino (custo para positiva; pontos concedidos para negativa):","0");if(costInput===null)return;const cost=Number(costInput);if(!Number.isInteger(cost)||cost<0){alert("Informe uma quantidade inteira de pontos igual ou maior que zero.");return;}t.traits.push({name,effect,kind:kind.startsWith("neg")?"negative":"positive",cost,status:"approved"});await persist();render();});
  $("#open-progression")?.addEventListener("click",()=>{const t=editableSheet(),rows=XP_TASKS.map((x,i)=>`<label class="check-row"><input type="checkbox" data-xp="${i}" ${t.xp.checks[i]?"checked":""}><span>${x[0]}</span><b>${x[1]} XP</b></label>`).join("");document.body.insertAdjacentHTML("beforeend",`<div class="modal-backdrop" id="progress-modal"><section class="panel modal-panel"><div class="section-head"><h2>Checklist de progressão</h2><button class="icon-btn" id="close-progression">×</button></div><div id="progress-list">${rows}</div><label class="field"><span>Ajuste de XP do mestre</span><input id="xp-adjustment" type="number" value="${n(t.xp.adjustment)}"></label><div class="summary-line"><span>XP desta confirmação</span><strong id="xp-pending-total">${XP_TASKS.reduce((a,x,i)=>a+(t.xp.checks[i]?x[1]:0),0)+n(t.xp.adjustment)}</strong></div><button class="primary" id="confirm-progression">Confirmar e adicionar XP</button></section></div>`);const refresh=()=>{const current=editableSheet();$("#xp-pending-total").textContent=XP_TASKS.reduce((a,x,i)=>a+(current.xp.checks[i]?x[1]:0),0)+n(current.xp.adjustment);};$("#close-progression").onclick=()=>$("#progress-modal").remove();$("#progress-modal").onclick=e=>{if(e.target.id==="progress-modal")e.target.remove();};$$("#progress-list [data-xp]").forEach(e=>e.onchange=async()=>{editableSheet().xp.checks[Number(e.dataset.xp)]=e.checked;await persist();refresh();});$("#xp-adjustment").onchange=async e=>{editableSheet().xp.adjustment=n(e.target.value);await persist();refresh();};$("#confirm-progression").onclick=async()=>{const current=editableSheet(),gained=XP_TASKS.reduce((a,x,i)=>a+(current.xp.checks[i]?x[1]:0),0)+n(current.xp.adjustment);current.xp.earned=n(current.xp.earned)+gained;current.xp.history.push({at:Date.now(),amount:gained});current.xp.checks=XP_TASKS.map(()=>false);current.xp.adjustment=0;await persist();$("#progress-modal").remove();render();};});
  $("#new-sheet")?.addEventListener("click",async()=>{if(!isGM())return;if(confirm("Reiniciar a ficha? Isso apagará os dados atuais deste personagem.")){const rec=activeRecord();if(!rec)return;const lockedIdentity=!isGM()&&rec.sheet?.identityLocked?{name:rec.sheet.name,age:rec.sheet.age,sex:rec.sheet.sex,appearance:rec.sheet.appearance,identityLocked:true}:null;rec.sheet=freshSheet();if(lockedIdentity)Object.assign(rec.sheet,lockedIdentity);if(!isGM())sheet=rec.sheet;await persist();render();}});
  $("#save-now")?.addEventListener("click",commitChanges);
}

function $$(s){return [...document.querySelectorAll(s)];}

async function start(){
  await OBR.onReady(async()=>{
    try {
    await OBR.action.setWidth(230);
    currentUser=OBR.player.id;
    currentName=await OBR.player.getName();
    role=await OBR.player.getRole();
    await OBR.action.setHeight(isGM()?220:150);
    $("#role-pill").textContent=role==="GM"?"MESTRE":"JOGADOR";
    isReady=true;
    partyPlayers=await OBR.party.getPlayers();
    await loadRoomData();
    if(isGM()){
      const beforeCatalogSync=JSON.stringify(roomData);
      Object.entries(roomData).forEach(([id,rec])=>{if(id!==MASTER_DATA_KEY&&rec?.sheet)syncCatalogFromSheet(rec.sheet);});
      masterData().independent.forEach(rec=>syncCatalogFromSheet(rec.sheet));
      const entries=Object.keys(roomData).filter(k=>k!==MASTER_DATA_KEY&&roomData[k]?.ownerId);
      selectedId=entries[0]||null;
      if(JSON.stringify(roomData)!==beforeCatalogSync)markDirty();
    }else if(roomData[currentUser]) sheet=roomData[currentUser].sheet||freshSheet();
    render();
    OBR.action.onOpenChange(isOpen=>{if(isOpen&&appView!=="launcher")changeAppView("launcher");});
    OBR.room.onMetadataChange(async meta=>{
      const nextConfig=meta[SHEETS_KEY]&&typeof meta[SHEETS_KEY]==="object"?meta[SHEETS_KEY]:null;
      if(JSON.stringify(nextConfig)!==JSON.stringify(sheetsConfig)){
        clearInterval(sheetsPoll);sheetsConfig=nextConfig;
        try{roomData=sheetsConfig?await readSheetsRoom(sheetsConfig):(meta[KEY]&&typeof meta[KEY]==="object"?meta[KEY]:{});lastSyncedRoomData=copyJSON(roomData)||{};if(sheetsConfig)startSheetsPolling();if(!isGM())sheet=roomData[currentUser]?.sheet||sheet;render();}
        catch(error){sheetsStatus=`Falha na sincronização: ${error.message||error}`;render();}
      }else if(!sheetsConfig){if(hasUnsavedChanges){sheetsStatus="Há mudanças pendentes. Clique em Salvar mudanças para gravá-las.";updateSaveBar();return;}roomData=meta[KEY]&&typeof meta[KEY]==="object"?meta[KEY]:{};lastSyncedRoomData=copyJSON(roomData)||{};if(!isGM())sheet=roomData[currentUser]?.sheet||sheet;render();}
    });
    OBR.party.onChange(async players=>{
      partyPlayers=players;
      if(isGM()&&!hasUnsavedChanges){await loadRoomData();render();}
    });
    } catch(err) {
      console.error("Falha ao iniciar a ficha do Mundo de Cultivo", err);
      const main=$("#main");
      if(main)main.innerHTML=`<section class="panel error"><h2>Falha ao carregar a ficha</h2><p>${esc(err?.message||err)}</p><button class="secondary" id="retry-start">Tentar novamente</button></section>`;
      $("#retry-start")?.addEventListener("click",()=>location.reload());
    }
  });
}
start().catch(err=>{
  $("#main").innerHTML=`<section class="panel error"><h2>Não foi possível iniciar</h2><p>${esc(err?.message||err)}</p><p>Abra esta extensão dentro de uma sala do Owlbear Rodeo.</p></section>`;
});
