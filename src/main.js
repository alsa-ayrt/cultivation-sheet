import OBR from "@owlbear-rodeo/sdk";
import "./style.css";

const NS = "com.mundodecultivo.sheet";
const KEY = `${NS}/room-data`;
const SHEETS_KEY = `${NS}/sheets-config`;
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

const defaultSheet = () => ({
  name:"", age:"", sex:"", appearance:"",
  identityLocked:false,
  attrs:{fisico:5,mente:5,destreza:5,vontade:5}, attributeBudget:5, attributeLocked:false, destinyBonus:0, skillBudget:0,
  resources:{pv:10,pvMax:10,qi:0,qiMax:0,destiny:10},
  cultivation:{realm:"Reino Embrionário",stage:"",method:"Só no segundo reino",qiType:"Só no segundo reino",spiritualSense:"só no quinto estágio do primeiro reino",unlockedBenefits:[]},
  skills:[], specialSkills:[], specialSkillsVisible:false, traits:[], destinySuggestionsLocked:false,
  collections:{martialArts:[],forms:[],techniques:[],magic:[],recipes:[]},
  collectionVisible:{martialArts:false,forms:false,techniques:false,magic:false,recipes:false},
  recipeTypes:["Forja","Alquimia","Talismãs","Formações"],inventory:[],
  xp:{earned:0,spent:0,adjustment:0,checks:XP_TASKS.map(()=>false), history:[]},
  notes:""
});
let currentUser, currentName="", role, roomData={}, lastSyncedRoomData={}, dirtyBase=null, hasUnsavedChanges=false, sheetsConfig=null, sheetsVersionSupported=true, sheetsPoll=null, sheetsPollBusy=false, sheetsStatus="", selectedId=null, selectedIndependentId=null, sheet=null, isReady=false, partyPlayers=[], gmTab="characters", masterCatalogType="destiny", roomWriteQueue=Promise.resolve();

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
function masterData(){const data=roomData[MASTER_DATA_KEY] ||= {independent:[],catalog:{},recipeTypes:["Forja","Alquimia","Talismãs","Formações"]};delete data.changeLog;data.independent ||= [];data.catalog ||= {};data.recipeTypes ||= ["Forja","Alquimia","Talismãs","Formações"];return data;}
function activeRecord(){ return isGM() ? (gmTab==="master"?null:gmTab==="independent"?masterData().independent.find(x=>x.id===selectedIndependentId):roomData[selectedId]) : roomData[currentUser]; }
function activeSheet(){ return activeRecord()?.sheet || freshSheet(); }
function editableSheet(){ if(isGM())return activeRecord()?.sheet; const own=currentRecord()?.sheet;if(own)sheet=own;return sheet; }
function catalogName(v){return String(v||"").trim().toLocaleLowerCase("pt-BR");}
function addCatalogEntry(type,item){
  const data=masterData();data.catalog ||= {};data.catalog[type] ||= [];
  const name=catalogName(item?.name);if(!name)return;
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
  inventory:[["name","Nome"],["quantity","Quantidade","number"],["realm","Reino"],["description","Descrição","textarea"]]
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
  (s.inventory||[]).forEach(x=>addCatalogEntry("inventory",x));
}
function inventoryNames(s){return new Set((s.inventory||[]).map(x=>catalogName(x.name)).filter(Boolean));}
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
function attrCard(key,label,value,locked=false,min=3){
  return `<label class="attr"><span>${label}</span><input data-path="attrs.${key}" type="number" min="${n(min)}" max="99" value="${n(value)}" ${locked?"disabled":""}></label>`;
}
function gmNavigation(){return `<nav class="gm-tabs"><button data-gm-tab="characters" class="${gmTab==="characters"?"active":""}">Fichas dos jogadores</button><button data-gm-tab="independent" class="${gmTab==="independent"?"active":""}">Fichas independentes</button><button data-gm-tab="master" class="${gmTab==="master"?"active":""}">Ficha mestra</button></nav>`;}
function renderTransferTools(){return `<section class="panel transfer-tools"><div class="section-head"><h2>Importar e exportar fichas</h2><small>Disponível apenas para o mestre</small></div><div class="transfer-actions"><button class="secondary" id="export-selected" ${activeRecord()?"":"disabled"}>Exportar ficha selecionada</button><button class="secondary" id="export-all">Exportar todas as fichas</button><button class="secondary" id="choose-import">Importar ficha(s)</button><input id="import-sheets" type="file" accept="application/json,.json" multiple hidden></div></section>`;}
function safeFileName(value){return String(value||"ficha").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9_-]+/g,"-").replace(/^-|-$/g,"").toLowerCase()||"ficha";}
function downloadJSON(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function renderIndependentTab(){
  const records=masterData().independent;
  if(!selectedIndependentId&&records.length)selectedIndependentId=records[0].id;
  const list=`<section class="panel"><div class="section-head"><h2>Fichas independentes</h2><button class="primary" id="create-independent">+ Criar ficha independente</button></div><div class="player-list">${records.map(r=>`<div class="player-choice ${selectedIndependentId===r.id?"active":""}"><button class="player-select" data-select-independent="${esc(r.id)}"><span>${esc(r.sheet?.name||"Ficha sem nome")}</span><small>Ficha do mestre</small></button><button class="icon-btn" data-delete-independent="${esc(r.id)}" title="Excluir ficha">×</button></div>`).join("")||'<p class="muted">Nenhuma ficha independente criada.</p>'}</div></section>`;
  return list+(selectedIndependentId&&activeRecord()?renderSheet(activeRecord().sheet,false):'<section class="panel muted">Crie ou selecione uma ficha independente.</section>');
}
function renderMasterTab(){
  Object.entries(roomData).forEach(([id,r])=>{if(id!==MASTER_DATA_KEY&&r?.sheet)syncCatalogFromSheet(r.sheet);});
  masterData().independent.forEach(r=>syncCatalogFromSheet(r.sheet));
  const data=masterData();data.recipeTypes ||= ["Forja","Alquimia","Talismãs","Formações"];
  const type=masterCatalogType,schema=CATALOG_SCHEMAS[type],items=data.catalog[type]||[];
  const formField=([key,label,kind,opts])=>{const options=key==="kind"&&type==="recipes"?data.recipeTypes:opts||[];if(kind==="categories")return proficiencyCategoryChecks();if(kind==="textarea")return `<label class="field"><span>${label}</span><textarea id="new-catalog-${key}" rows="2"></textarea></label>`;if(kind==="select")return `<label class="field"><span>${label}</span><select id="new-catalog-${key}">${options.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join("")}</select></label>`;return `<label class="field"><span>${label}</span><input id="new-catalog-${key}" ${kind==="number"?`type="number" min="${["skills","specialSkills"].includes(type)?1:0}" ${["skills","specialSkills"].includes(type)?'value="1"':''}`:''}></label>`;};
  const fields=schema.map(formField).join("");
  const rows=items.map((item,i)=>{const details=schema.filter(([key])=>key!=="name").map(([key,label,kind])=>{const value=key==="categories"?(item.categories||[]).join(" · "):item[key];return value!==undefined&&value!==""?`<div><b>${esc(label)}:</b> ${esc(value)}</div>`:"";}).join("");const editor=schema.map(([key,label,kind,opts])=>{const options=key==="kind"&&type==="recipes"?data.recipeTypes:opts||[];if(kind==="categories")return proficiencyCategoryChecks(i,item.categories||[]);if(kind==="textarea")return `<label class="field"><span>${label}</span><textarea data-catalog-field="${key}" data-catalog-index="${i}" rows="2">${esc(item[key]||"")}</textarea></label>`;if(kind==="select")return `<label class="field"><span>${label}</span><select data-catalog-field="${key}" data-catalog-index="${i}">${options.map(x=>`<option value="${esc(x)}" ${item[key]===x?"selected":""}>${esc(x)}</option>`).join("")}</select></label>`;return `<label class="field"><span>${label}</span><input data-catalog-field="${key}" data-catalog-index="${i}" ${kind==="number"?`type="number" min="${["skills","specialSkills"].includes(type)?1:0}`:''} value="${esc(key==="level"&&["skills","specialSkills"].includes(type)?Math.max(1,n(item[key])):item[key]??"")}"></label>`;}).join("");return `<div class="catalog-row sheet-item"><span class="item-main"><b>${esc(item.name||"Sem nome")}</b>${details?`<details class="compact-details"><summary>Ver detalhes</summary><div>${details}</div></details>`:""}</span>${rowMenu('<button type="button" data-row-edit>Editar</button>',`<button type="button" data-catalog-remove="${i}">Excluir</button>`)}<div class="row-editor">${editor}</div></div>`;}).join("");
  const customTypes=type==="recipes"?`<div class="recipe-types"><b>Tipos de receita:</b> ${data.recipeTypes.map(x=>`<span>${esc(x)}</span>`).join(" · ")}</div>`:"";
  return `<section class="panel"><div class="section-head"><h2>Ficha mestra</h2><small>Catálogo compartilhado da sala</small></div><div class="sheets-config-row"><span>${esc(sheetsStatus||(sheetsConfig?"Google Sheets conectado":"Salvamento atual: Owlbear"))}</span><button class="secondary" id="configure-sheets">${sheetsConfig?"Alterar Google Sheets":"Conectar Google Sheets"}</button></div><label class="field"><span>Tipo de registro</span><select id="master-catalog-type">${Object.entries(CATALOG_TITLES).map(([key,label])=>`<option value="${key}" ${type===key?"selected":""}>${label}</option>`).join("")}</select></label><div class="grid two catalog-create">${fields}</div><button class="primary" id="master-add-catalog">+ Adicionar ao catálogo</button>${type==="recipes"?'<button class="secondary" id="add-recipe-type">+ Novo tipo de receita</button>':''}${customTypes}</section><section class="panel"><div class="section-head"><h2>${CATALOG_TITLES[type]}</h2><small>${items.length} registro(s)</small></div>${rows||'<p class="muted">Ainda não há registros neste catálogo.</p>'}</section><section class="panel"><h2>Manutenção</h2><p class="muted">Apaga os dados desta extensão da sala e, se conectado, a linha correspondente da planilha.</p><button class="danger" id="clear-extension-data">Limpar dados e metadados</button></section>`;
}
function render(){
  const main=$("#main");
  if(!isReady){main.innerHTML='<section class="panel">Aguardando o Owlbear Rodeo…</section>';return;}
  if(isGM()){
    if(gmTab==="master"){main.innerHTML=gmNavigation()+renderMasterTab()+renderTransferTools()+saveChangesBar();bind();return;}
    if(gmTab==="independent"){main.innerHTML=gmNavigation()+renderIndependentTab()+renderTransferTools()+saveChangesBar();bind();return;}
    const people=Object.entries(roomData).filter(([id,r])=>id!==MASTER_DATA_KEY&&r?.sheet&&r?.ownerId);
    const absent=partyPlayers.filter(p=>!roomData[p.id]);
    const selector=`<section class="panel"><div class="section-head"><h2>Painel do Mestre</h2><small>${people.length} ficha(s) registrada(s)</small></div>
      ${absent.length?`<div class="grid two"><label class="field"><span>Criar ficha para</span><select id="create-owner">${absent.map(p=>`<option value="${esc(p.id)}">${esc(p.name||p.id)}</option>`).join("")}</select></label><button class="primary" id="create-character">+ Criar ficha</button></div>`:""}
      <div class="player-list">${people.length?people.map(([id,r])=>`<div class="player-choice ${selectedId===id?"active":""}"><button class="player-select" data-select="${esc(id)}"><span>${esc(r.ownerName||r.sheet?.name||"Jogador")}</span><small>${esc(r.sheet?.name||"Ficha sem nome")}</small></button><button class="icon-btn" title="Excluir ficha" data-delete-character="${esc(id)}">×</button></div>`).join(""):'<p class="muted">Nenhuma ficha criada ainda.</p>'}</div></section>`;
    main.innerHTML=gmNavigation()+selector+(selectedId&&roomData[selectedId]?renderSheet(roomData[selectedId].sheet,false):'<section class="panel muted">Selecione uma ficha ou crie uma para um jogador.</section>')+renderTransferTools()+saveChangesBar();
  } else {
    const rec=currentRecord();
    if(!rec) main.innerHTML='<section class="panel"><h2>Personagem</h2><p class="muted">Você ainda não tem uma ficha nesta sala.</p><button class="primary" id="create-own-character">+ Criar personagem</button></section>'+saveChangesBar();
    else {if(!rec.ownerName)rec.ownerName=currentUser;sheet=rec.sheet||freshSheet();main.innerHTML=renderSheet(sheet,false)+saveChangesBar();}
  }
  bind();
}
function renderSheet(s,readonly){
  s.attrs ||= {fisico:5,mente:5,destreza:5,vontade:5}; s.resources ||= {pv:10,pvMax:10,qi:0,qiMax:0,destiny:10}; s.xp ||= {earned:0,spent:0,adjustment:0,checks:XP_TASKS.map(()=>false),history:[]}; s.xp.checks ||= XP_TASKS.map(()=>false);s.xp.spent ??=0;
  s.cultivation ||= freshSheet().cultivation;if(!Array.isArray(s.cultivation.unlockedBenefits))s.cultivation.unlockedBenefits=[];
  s.attributeBudget ??= 5; if(s.attributeBudget>=20)s.attributeBudget-=20; s.attributeLocked ??= false; s.skillBudget ??= 0; s.destinyBonus ??= 0;
  if(!s.attributeFloor&&s.attributeLocked)s.attributeFloor={...s.attrs};else s.attributeFloor ||= null;
  s.skills ||= [...(s.proficiencies||[]).map(p=>({name:p.name||"",level:Math.max(1,n(p.level)),notes:"",status:"approved"})),...(s.arts||[]).map(a=>({name:a.name||"",level:Math.max(1,n(a.level)),notes:a.notes||"",status:"approved"}))];
  s.skills.forEach(skill=>{skill.level=Math.max(1,n(skill.level));skill.status ||= "approved";});
  s.specialSkills ||= [];s.specialSkillsVisible ??= false;s.specialSkills.forEach(skill=>{skill.level=Math.max(0,n(skill.level));skill.status ||= "approved";});
  s.collections ||= {martialArts:[],forms:[],techniques:[],magic:[],recipes:[]};
  s.collectionVisible ||= {martialArts:false,forms:false,techniques:false,magic:false,recipes:false};
  s.recipeTypes=masterData().recipeTypes;
  s.inventory ||= [];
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
  const attributes=`<div class="attr-grid">${attrCard("fisico","Físico",s.attrs.fisico,attributeLocked,attrMin("fisico"))}${attrCard("mente","Mente",s.attrs.mente,attributeLocked,attrMin("mente"))}${attrCard("destreza","Destreza",s.attrs.destreza,attributeLocked,attrMin("destreza"))}${attrCard("vontade","Força de Vontade",s.attrs.vontade,attributeLocked,attrMin("vontade"))}</div><div class="summary-line"><span>Pontos de atributos disponíveis</span><strong>${Math.max(0,attrAvailable)}</strong>${isGM()&&!readonly?`<button class="secondary" data-points-adjust="attributes" data-sign="1">+ Adicionar</button><button class="secondary" data-points-adjust="attributes" data-sign="-1">− Remover</button>`:!readonly?`<button class="secondary" id="lock-attributes" ${s.attributeLocked||attrAvailable>0?"disabled":""}>Fixar atributos</button>`:""}</div><p class="hint">Na primeira distribuição, você pode reduzir atributos até 3 para redistribuir pontos. Depois de fixar, não poderá baixar nenhum atributo abaixo do valor fixado.</p>`;
  const approved=traits.filter(t=>t.status==="approved"); const destinyTotal=10+n(s.destinyBonus)+approved.reduce((sum,t)=>sum+(t.kind==="negative"?n(t.cost):-n(t.cost)),0);
  const resources=`<div class="grid three">${field("PV atual","resources.pv",s.resources.pv,"number",dis)}${field("PV máximo","resources.pvMax",s.resources.pvMax,"number",dis)}${field("Qi atual","resources.qi",s.resources.qi,"number",dis)}${field("Qi máximo","resources.qiMax",s.resources.qiMax,"number",dis)}</div>`;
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
  const specialtySections=[
    collectionSection(s,"martialArts","Artes marciais",[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],readonly,{name:"",description:"",grade:"",mastery:"",compatibility:""}),
    collectionSection(s,"forms","Formas",[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],readonly,{name:"",description:"",grade:"",mastery:"",compatibility:""}),
    collectionSection(s,"techniques","Técnicas",[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],readonly,{name:"",description:"",grade:"",mastery:"",compatibility:""}),
    collectionSection(s,"magic","Magias",[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],readonly,{name:"",description:"",grade:"",mastery:"",compatibility:""}),
    collectionSection(s,"recipes","Receitas",[["kind","Tipo","select"],["name","Nome"],["ingredients","Ingredientes","textarea"],["degree","Grau"],["description","Descrição","textarea"]],readonly,{kind:s.recipeTypes[0]||"Forja",name:"",ingredients:"",degree:"",description:""})
  ].join("");
  const inventoryRows=s.inventory.map((item,i)=>isGM()&&!readonly?`<div class="inventory-row sheet-item"><span class="item-main"><b>${esc(item.name||"Item sem nome")}</b><small>Quantidade: ${n(item.quantity)}${item.realm?` · ${esc(item.realm)}`:""}</small>${item.description?`<details class="compact-details"><summary>Ver descrição</summary><div>${esc(item.description)}</div></details>`:""}</span>${rowMenu('<button type="button" data-row-edit>Editar</button>',`<button type="button" data-inventory-remove="${i}">Excluir</button>`)}<div class="row-editor"><label class="field"><span>Nome</span><input data-inventory="${i}" data-key="name" value="${esc(item.name||"")}"></label><label class="field"><span>Quantidade</span><input data-inventory="${i}" data-key="quantity" type="number" min="0" value="${n(item.quantity)}"></label><label class="field"><span>Reino</span><input data-inventory="${i}" data-key="realm" value="${esc(item.realm||"")}"></label><label class="field"><span>Descrição</span><textarea data-inventory="${i}" data-key="description" rows="2">${esc(item.description||"")}</textarea></label></div></div>`:`<div class="inventory-row"><input data-inventory="${i}" data-key="name" placeholder="Nome" value="${esc(item.name||"")}"><input data-inventory="${i}" data-key="quantity" type="number" min="0" placeholder="Qtd." value="${n(item.quantity)}"><input data-inventory="${i}" data-key="realm" placeholder="Reino" value="${esc(item.realm||"")}"><input data-inventory="${i}" data-key="description" placeholder="Descrição" value="${esc(item.description||"")}"><button class="icon-btn" data-inventory-remove="${i}" title="Remover item">×</button></div>`).join("");
  const inventoryBody=`${inventoryRows||'<p class="muted">Inventário vazio.</p>'}<button class="secondary" id="inventory-add">+ Adicionar item</button>${addExistingControl("inventory",s,"inventory")}`;
  const notes=`<label class="field"><span>Anotações</span><textarea data-path="notes" rows="4" ${dis}>${esc(s.notes||"")}</textarea></label>`;
  return `<div class="sheet-title"><div><div class="eyebrow">${isGM()?"MODO MESTRE":"SUA PERSONAGEM"}</div><h2>${esc(s.name||"Nova personagem")}</h2></div>${readonly?'<span class="read-only">Somente leitura</span>':'<button class="primary" id="new-sheet">Reiniciar ficha</button>'}</div>
    ${section("Identificação",identification)}
    ${section("Atributos principais",attributes,"Valores-base e distribuição")}
    ${section("Recursos",resources)}
    ${section("Cultivo",cult)}
    ${section("Artes e proficiências",skillsBody)}
    ${isGM()||specialSkillsVisible?section("Proficiências especiais",specialSkillsBody):""}
    ${section("Destino",`<div class="summary-line"><span>Pontos disponíveis</span><strong>${destinyTotal}</strong>${isGM()&&!readonly?'<button class="secondary" data-points-adjust="destiny" data-sign="1">+ Adicionar</button><button class="secondary" data-points-adjust="destiny" data-sign="-1">− Remover</button>':''}</div>${destinyLockButton}${traitRows||'<p class="muted">Nenhuma característica cadastrada.</p>'}${isGM()&&!readonly?'<button class="secondary" id="force-add-trait">+ Adicionar característica diretamente</button>':''}${traitForm}${traitAddExisting}`)}
    ${specialtySections}
    ${section("Inventário",inventoryBody)}
    ${section("Anotações",notes)}
    ${readonly?"":'<div class="save-line"><span id="save-status">As alterações ficam pendentes até serem salvas.</span></div>'}`;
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
function bind(){
  const main=$("#main");if(main)main.onclick=event=>{if(event.target.closest("#advance-first-realm")){event.preventDefault();advanceFirstRealm();}};
  $$ ("[data-row-edit]").forEach(b=>b.addEventListener("click",()=>{const row=b.closest(".sheet-item"),wasEditing=row?.classList.contains("editing"),menu=b.closest(".row-menu");if(menu)menu.open=false;if(wasEditing)render();else row?.classList.add("editing");}));
  $$ ("[data-path],[data-inventory],[data-trait-text],[data-trait-cost],[data-skill-text],[data-skill-level],[data-collection],[data-catalog-field],[data-xp],#xp-adjustment").forEach(el=>{el.addEventListener("input",markDirty);el.addEventListener("change",markDirty);});
  $("#save-changes")?.addEventListener("click",commitChanges);
  $$ ("[data-gm-tab]").forEach(b=>b.addEventListener("click",()=>{gmTab=b.dataset.gmTab;render();}));
  $("#configure-sheets")?.addEventListener("click",configureSheets);
  $("#clear-extension-data")?.addEventListener("click",async()=>{if(!isGM())return;if(!confirm("Apagar todas as fichas e dados desta extensão nesta sala? Isso também apaga a linha da planilha conectada."))return;try{if(sheetsConfig)await postSheetsRoom(sheetsConfig,{},"clear");clearInterval(sheetsPoll);sheetsConfig=null;roomData={};sheet=null;selectedId=null;selectedIndependentId=null;await OBR.room.setMetadata({[KEY]:{},[SHEETS_KEY]:null});await OBR.scene.setMetadata({[KEY]:{}});sheetsStatus="Dados apagados";render();}catch(error){alert(`Não foi possível limpar os dados: ${error.message||error}`);}});
  $$ ("[data-select]").forEach(b=>b.addEventListener("click",()=>{selectedId=b.dataset.select;render();}));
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
  $("#master-add-catalog")?.addEventListener("click",async()=>{const type=masterCatalogType,schema=CATALOG_SCHEMAS[type],item={};for(const [key,,kind] of schema){const el=$(`#new-catalog-${key}`);item[key]=kind==="categories"?$$('[data-new-category]:checked').map(x=>x.dataset.newCategory):kind==="number"?n(el?.value):el?.value?.trim()||"";}if(type==="skills"){item.level=Math.max(1,item.level);if(!item.categories.length){alert("Marque pelo menos uma categoria para esta proficiência.");return;}}if(!item.name){alert("Informe um nome para o registro.");return;}const entries=masterData().catalog[type]||[];if(entries.some(x=>catalogName(x.name)===catalogName(item.name))){alert("Esse nome já existe na ficha mestra.");return;}addCatalogEntry(type,item);markDirty();render();});
  $$ ("[data-catalog-field]").forEach(el=>el.addEventListener("change",async()=>{const type=masterCatalogType,index=Number(el.dataset.catalogIndex),key=el.dataset.catalogField,value=el.type==="number"?n(el.value):el.value.trim(),items=masterData().catalog[type]||[];if(key==="name"&&items.some((x,i)=>i!==index&&catalogName(x.name)===catalogName(value))){alert("Esse nome já existe na ficha mestra.");render();return;}items[index][key]=value;markDirty();}));
  $$ ("[data-catalog-category]").forEach(el=>el.addEventListener("change",()=>{const index=Number(el.dataset.catalogCategory),items=masterData().catalog[masterCatalogType]||[];items[index].categories=$$(`[data-catalog-category="${index}"]:checked`).map(x=>x.dataset.category);markDirty();}));
  $$ ("[data-catalog-remove]").forEach(b=>b.addEventListener("click",()=>{if(!confirm("Remover este registro do catálogo da ficha mestra? Ele não será removido das fichas onde já foi adicionado."))return;(masterData().catalog[masterCatalogType]||[]).splice(Number(b.dataset.catalogRemove),1);markDirty();render();}));
  $$ ("[data-path]").forEach(el=>el.addEventListener("change",async()=>{
    const target=editableSheet();if(!target)return;const path=el.dataset.path;
    if(path.startsWith("cultivation.")&&!isGM()){alert("Somente o mestre pode alterar o cultivo.");render();return;}
    if(["name","age","sex","appearance"].includes(path)&&target.identityLocked&&!isGM()){alert("A identidade está fixada. Somente o mestre pode alterá-la.");render();return;}
    if(path.startsWith("attrs.")){if(!isGM()&&target.attributeLocked){render();return;}const key=path.slice(6),prior=n(target.attrs[key]),floor=!isGM()&&target.attributeFloor?n(target.attributeFloor[key]||3):3,next=Math.max(floor,n(el.value)),used=Object.values(target.attrs).reduce((a,v)=>a+n(v),0)-20-prior+next;if(!isGM()&&used>n(target.attributeBudget)){alert("Pontos de atributos insuficientes.");render();return;}el.value=next;if(isGM()&&target.attributeFloor)target.attributeFloor[key]=next;}
    if(path.startsWith("resources.")&&!isGM()){alert("Somente o mestre pode alterar recursos.");render();return;}
    setPath(target,path,el.type==="checkbox"?el.checked:el.value);await persist();render();
  }));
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
  $$ ("[data-add-existing]").forEach(b=>b.addEventListener("click",async()=>{const s=editableSheet(),type=b.dataset.addExisting,target=b.dataset.target,select=$$('[data-existing-select]').find(x=>x.dataset.existingSelect===type&&x.dataset.target===target),index=Number(select?.value),item=(masterData().catalog[type]||[])[index];if(!s||!item||!select?.value)return;if(target==="traits"&&!isGM()&&s.destinySuggestionsLocked)return;if(!isGM()&&!inventoryNames(s).has(catalogName(item.name))){alert("Você precisa possuir esse item no inventário para adicioná-lo.");return;}const current=target==="traits"?s.traits:target==="skills"?s.skills:target==="specialSkills"?s.specialSkills:target==="inventory"?s.inventory:s.collections[target]||[];if(target!=="inventory"&&current.some(x=>catalogName(x.name)===catalogName(item.name))){alert("Esse registro já está nesta ficha.");return;}if(target==="specialSkills"){const used=[...s.skills,...s.specialSkills].filter(x=>x.status==="approved").reduce((sum,x)=>sum+n(x.level),0);if(n(s.skillBudget)-used<1){alert("Não há pontos disponíveis para adicionar essa proficiência especial.");return;}s.specialSkills.push({...structuredClone(item),status:"approved",level:1});}else if(target==="traits")s.traits.push({...structuredClone(item),status:isGM()?"pending":"approved",cost:n(item.cost)});else if(target==="skills")s.skills.push({...structuredClone(item),status:"approved",level:1,categories:[...(item.categories||[])]});else if(target==="inventory")s.inventory.push({...structuredClone(item),quantity:Math.max(1,n(item.quantity))});else s.collections[target].push(structuredClone(item));await persist();render();}));
  $$ ("[data-toggle-collection]").forEach(b=>b.addEventListener("click",async()=>{if(!isGM())return;const s=editableSheet(),key=b.dataset.toggleCollection;s.collectionVisible[key]=!s.collectionVisible[key];await persist();render();}));
  $("#add-recipe-type")?.addEventListener("click",async()=>{const type=prompt("Nome do novo tipo de receita:");if(!type?.trim())return;const types=masterData().recipeTypes;if(!types.some(x=>catalogName(x)===catalogName(type)))types.push(type.trim());markDirty();render();});
  $$ ("[data-inventory]").forEach(el=>el.addEventListener("change",async()=>{const item=editableSheet().inventory[Number(el.dataset.inventory)];item[el.dataset.key]=el.dataset.key==="quantity"?Math.max(0,n(el.value)):el.value;await persist();}));
  $("#inventory-add")?.addEventListener("click",async()=>{editableSheet().inventory.push({name:"",quantity:1,realm:"",description:""});await persist();render();});
  $$ ("[data-inventory-remove]").forEach(b=>b.addEventListener("click",async()=>{editableSheet().inventory.splice(Number(b.dataset.inventoryRemove),1);await persist();render();}));
  $$ ("[data-trait-remove]").forEach(b=>b.addEventListener("click",async()=>{editableSheet().traits.splice(Number(b.dataset.index),1);await persist();render();}));
  $$ ("[data-trait-cost]").forEach(el=>el.addEventListener("change",async()=>{editableSheet().traits[Number(el.dataset.traitCost)].cost=Math.max(0,n(el.value));await persist();}));
  $$ ("[data-trait-text]").forEach(el=>el.addEventListener("change",async()=>{const t=editableSheet().traits[Number(el.dataset.traitText)];t[el.dataset.key]=el.value.trim();await persist();}));
  $$ ("[data-trait-approve]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),trait=t.traits[Number(b.dataset.traitApprove)],total=10+n(t.destinyBonus)+t.traits.filter(x=>x.status==="approved").reduce((a,x)=>a+(x.kind==="negative"?n(x.cost):-n(x.cost)),0);if(trait.kind==="positive"&&n(trait.cost)>total){alert("Pontos de Destino insuficientes para propor esse custo.");return;}trait.status="awaiting-player";await persist();render();}));
  $$ ("[data-trait-response]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet().traits[Number(b.dataset.traitResponse)];t.status=b.dataset.answer==="accept"?"approved":"declined";await persist();render();}));
  $("#trait-propose")?.addEventListener("click",async()=>{const t=editableSheet();if(t.destinySuggestionsLocked){alert("O mestre bloqueou novas sugestões de características de Destino.");return;}const name=$("#trait-name").value.trim(),effect=$("#trait-effect").value.trim();if(!name||!effect){alert("Preencha nome e efeito.");return;}t.traits.push({name,effect,kind:$("#trait-kind").value,status:"pending",cost:0});await persist();render();});
  $("#force-add-trait")?.addEventListener("click",async()=>{if(!isGM())return;const t=editableSheet();if(!t)return;const name=prompt("Nome da característica:")?.trim(),effect=prompt("Efeito da característica:")?.trim();if(!name||!effect)return;if(t.traits.some(x=>catalogName(x.name)===catalogName(name))){alert("Essa característica já está nesta ficha.");return;}const kind=prompt("Tipo: positiva ou negativa?","positiva")?.trim().toLowerCase();if(!["positiva","positive","negativa","negative"].includes(kind)){alert("Informe positiva ou negativa.");return;}const costInput=prompt("Pontos de Destino (custo para positiva; pontos concedidos para negativa):","0");if(costInput===null)return;const cost=Number(costInput);if(!Number.isInteger(cost)||cost<0){alert("Informe uma quantidade inteira de pontos igual ou maior que zero.");return;}t.traits.push({name,effect,kind:kind.startsWith("neg")?"negative":"positive",cost,status:"approved"});await persist();render();});
  $("#open-progression")?.addEventListener("click",()=>{const t=editableSheet(),rows=XP_TASKS.map((x,i)=>`<label class="check-row"><input type="checkbox" data-xp="${i}" ${t.xp.checks[i]?"checked":""}><span>${x[0]}</span><b>${x[1]} XP</b></label>`).join("");document.body.insertAdjacentHTML("beforeend",`<div class="modal-backdrop" id="progress-modal"><section class="panel modal-panel"><div class="section-head"><h2>Checklist de progressão</h2><button class="icon-btn" id="close-progression">×</button></div><div id="progress-list">${rows}</div><label class="field"><span>Ajuste de XP do mestre</span><input id="xp-adjustment" type="number" value="${n(t.xp.adjustment)}"></label><div class="summary-line"><span>XP desta confirmação</span><strong id="xp-pending-total">${XP_TASKS.reduce((a,x,i)=>a+(t.xp.checks[i]?x[1]:0),0)+n(t.xp.adjustment)}</strong></div><button class="primary" id="confirm-progression">Confirmar e adicionar XP</button></section></div>`);const refresh=()=>{const current=editableSheet();$("#xp-pending-total").textContent=XP_TASKS.reduce((a,x,i)=>a+(current.xp.checks[i]?x[1]:0),0)+n(current.xp.adjustment);};$("#close-progression").onclick=()=>$("#progress-modal").remove();$("#progress-modal").onclick=e=>{if(e.target.id==="progress-modal")e.target.remove();};$$("#progress-list [data-xp]").forEach(e=>e.onchange=async()=>{editableSheet().xp.checks[Number(e.dataset.xp)]=e.checked;await persist();refresh();});$("#xp-adjustment").onchange=async e=>{editableSheet().xp.adjustment=n(e.target.value);await persist();refresh();};$("#confirm-progression").onclick=async()=>{const current=editableSheet(),gained=XP_TASKS.reduce((a,x,i)=>a+(current.xp.checks[i]?x[1]:0),0)+n(current.xp.adjustment);current.xp.earned=n(current.xp.earned)+gained;current.xp.history.push({at:Date.now(),amount:gained});current.xp.checks=XP_TASKS.map(()=>false);current.xp.adjustment=0;await persist();$("#progress-modal").remove();render();};});
  $("#new-sheet")?.addEventListener("click",async()=>{if(confirm("Reiniciar a ficha? Isso apagará os dados atuais deste personagem.")){const rec=activeRecord();if(!rec)return;const lockedIdentity=!isGM()&&rec.sheet?.identityLocked?{name:rec.sheet.name,age:rec.sheet.age,sex:rec.sheet.sex,appearance:rec.sheet.appearance,identityLocked:true}:null;rec.sheet=freshSheet();if(lockedIdentity)Object.assign(rec.sheet,lockedIdentity);if(!isGM())sheet=rec.sheet;await persist();render();}});
  $("#save-now")?.addEventListener("click",commitChanges);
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
      const beforeCatalogSync=JSON.stringify(roomData);
      Object.entries(roomData).forEach(([id,rec])=>{if(id!==MASTER_DATA_KEY&&rec?.sheet)syncCatalogFromSheet(rec.sheet);});
      masterData().independent.forEach(rec=>syncCatalogFromSheet(rec.sheet));
      const entries=Object.keys(roomData).filter(k=>k!==MASTER_DATA_KEY&&roomData[k]?.ownerId);
      selectedId=entries[0]||null;
      if(JSON.stringify(roomData)!==beforeCatalogSync)markDirty();
    }else if(roomData[currentUser]) sheet=roomData[currentUser].sheet||freshSheet();
    render();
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
  });
}
start().catch(err=>{
  $("#main").innerHTML=`<section class="panel error"><h2>Não foi possível iniciar</h2><p>${esc(err?.message||err)}</p><p>Abra esta extensão dentro de uma sala do Owlbear Rodeo.</p></section>`;
});
