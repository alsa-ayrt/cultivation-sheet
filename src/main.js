import OBR from "@owlbear-rodeo/sdk";
import "./style.css";

const NS = "com.mundodecultivo.sheet";
const KEY = `${NS}/room-data`;
const MASTER_DATA_KEY = "__master_data__";
const XP_TASKS = [
  ["Participou de uma nova sessão",1],["Enfrentou um desafio fácil",1],
  ["Enfrentou um desafio médio",2],["Enfrentou um desafio difícil",3],
  ["Interpretou o personagem (Roleplay)",0],["Buscou desenvolver uma das 1001 Artes",1],
  ["Explorou o mundo ou novos locais",1],["Sobreviveu a uma situação de quase morte",1],
  ["Evento marcante",0]
];

const defaultSheet = () => ({
  name:"", age:"", sex:"", appearance:"",
  identityLocked:false,
  attrs:{fisico:5,mente:5,destreza:5,vontade:5}, attributeBudget:5, attributeLocked:false, destinyBonus:0, skillBudget:0,
  resources:{pv:10,pvMax:10,qi:0,qiMax:0,destiny:10},
  cultivation:{realm:"Reino Embrionário",stage:"",method:"Só no segundo reino",qiType:"Só no segundo reino",spiritualSense:"só no quinto estágio do primeiro reino"},
  skills:[], traits:[],
  collections:{martialArts:[],forms:[],techniques:[],magic:[],recipes:[]},
  collectionVisible:{martialArts:false,forms:false,techniques:false,magic:false,recipes:false},
  recipeTypes:["Forja","Alquimia","Talismãs","Formações"],inventory:[],
  xp:{earned:0,adjustment:0,checks:XP_TASKS.map(()=>false), history:[]},
  notes:""
});
let currentUser, currentName="", role, roomData={}, selectedId=null, selectedIndependentId=null, sheet=null, isReady=false, partyPlayers=[], gmTab="characters", masterCatalogType="destiny", sheetSnapshots={};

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
function masterData(){const data=roomData[MASTER_DATA_KEY] ||= {independent:[],catalog:{},recipeTypes:["Forja","Alquimia","Talismãs","Formações"],changeLog:[]};data.independent ||= [];data.catalog ||= {};data.recipeTypes ||= ["Forja","Alquimia","Talismãs","Formações"];data.changeLog ||= [];return data;}
function activeRecord(){ return isGM() ? (gmTab==="master"||gmTab==="log"?null:gmTab==="independent"?masterData().independent.find(x=>x.id===selectedIndependentId):roomData[selectedId]) : roomData[currentUser]; }
function activeSheet(){ return activeRecord()?.sheet || freshSheet(); }
function editableSheet(){ return isGM() ? activeRecord()?.sheet : sheet; }
function catalogName(v){return String(v||"").trim().toLocaleLowerCase("pt-BR");}
function addCatalogEntry(type,item){
  const data=masterData();data.catalog ||= {};data.catalog[type] ||= [];
  const name=catalogName(item?.name);if(!name)return;
  if(data.catalog[type].some(x=>catalogName(x.name)===name))return;
  data.catalog[type].push(structuredClone(item));
}
const CATALOG_SCHEMAS={
  destiny:[["name","Nome"],["effect","Efeito","textarea"],["kind","Tipo","select",["positive","negative"]],["cost","Pontos de Destino","number"]],
  skills:[["name","Nome"],["level","Nível","number"],["notes","Descrição","textarea"]],
  martialArts:[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],
  forms:[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],
  techniques:[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],
  magic:[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],
  recipes:[["kind","Tipo de receita","select",["Forja","Alquimia","Talismãs","Formações"]],["name","Nome"],["ingredients","Ingredientes","textarea"],["degree","Grau"],["description","Descrição","textarea"]],
  inventory:[["name","Nome"],["quantity","Quantidade","number"],["realm","Reino"],["description","Descrição","textarea"]]
};
const CATALOG_TITLES={destiny:"Características de Destino",skills:"Artes e proficiências",martialArts:"Artes marciais",forms:"Formas",techniques:"Técnicas",magic:"Magias",recipes:"Receitas",inventory:"Itens de inventário"};
function syncCatalogFromSheet(s){
  if(!s)return;
  (s.traits||[]).filter(x=>x.status==="approved").forEach(x=>addCatalogEntry("destiny",x));
  (s.skills||[]).filter(x=>x.status==="approved").forEach(x=>addCatalogEntry("skills",x));
  for(const key of ["martialArts","forms","techniques","magic","recipes"])(s.collections?.[key]||[]).forEach(x=>addCatalogEntry(key,x));
  (s.inventory||[]).forEach(x=>addCatalogEntry("inventory",x));
}
function inventoryNames(s){return new Set((s.inventory||[]).map(x=>catalogName(x.name)).filter(Boolean));}
function copyJSON(value){return value==null?value:JSON.parse(JSON.stringify(value));}
function sheetSnapshotKey(recordId){return isGM()&&gmTab==="independent"?`ind:${recordId}`:String(recordId);}
function primeSheetSnapshots(){sheetSnapshots={};for(const [id,record] of Object.entries(roomData)){if(id!==MASTER_DATA_KEY&&record?.sheet)sheetSnapshots[String(id)]=copyJSON(record.sheet);}for(const record of masterData().independent)if(record?.sheet)sheetSnapshots[`ind:${record.id}`]=copyJSON(record.sheet);}
function compactLogValue(value){if(value===undefined)return "—";if(value===null)return "vazio";if(Array.isArray(value)){const names=value.map(x=>x?.name||x?.kind).filter(Boolean);return `${value.length} registro(s)${names.length?`: ${names.slice(0,5).join(", ")}${names.length>5?"…":""}`:""}`;}if(typeof value==="object"){const out=JSON.stringify(value);return out.length>180?`${out.slice(0,177)}…`:out;}return String(value);}
function collectChanges(before,after,path="",out=[]){
  if(JSON.stringify(before)===JSON.stringify(after))return out;
  const plain=x=>x&&typeof x==="object"&&!Array.isArray(x);
  if(plain(before)&&plain(after)){for(const key of new Set([...Object.keys(before),...Object.keys(after)]))collectChanges(before[key],after[key],path?`${path}.${key}`:key,out);}
  else out.push({path:path||"Ficha",before:compactLogValue(before),after:compactLogValue(after)});
  return out;
}
function pushChangeLog(sheetName,changes,action="Alteração"){
  const log=masterData().changeLog;log.unshift({at:Date.now(),actor:currentName||currentUser||"Mestre",sheet:sheetName||"Ficha sem nome",action,changes});if(log.length>500)log.length=500;
}
function logRecordAction(record,action){pushChangeLog(record?.sheet?.name||record?.ownerName,[],action);}
function addExistingControl(type,s,target){
  const list=masterData().catalog[type]||[],owned=inventoryNames(s),already=target==="inventory"?new Set():new Set((target==="traits"?s.traits:target==="skills"?s.skills:target==="inventory"?s.inventory:s.collections[target]||[]).map(x=>catalogName(x.name)));
  const eligible=list.map((item,index)=>({item,index})).filter(({item})=>(isGM()||owned.has(catalogName(item.name)))&&(!already.has(catalogName(item.name))||target==="inventory"));
  return `<div class="existing-entry"><select data-existing-select="${type}" data-target="${target}" ${eligible.length?"":"disabled"}><option value="">${eligible.length?"Adicionar algo já existente…":"Nenhum registro disponível"}</option>${eligible.map(({item,index})=>`<option value="${index}">${esc(item.name)}</option>`).join("")}</select><button class="secondary" data-add-existing="${type}" data-target="${target}" ${eligible.length?"":"disabled"}>Adicionar existente</button></div>`;
}
function field(label,key,value,type="text",attrs=""){
  return `<label class="field"><span>${label}</span><input data-path="${key}" type="${type}" value="${esc(value??"")}" ${attrs}></label>`;
}
function section(title,body,sub=""){
  return `<section class="panel"><div class="section-head"><h2>${title}</h2>${sub?`<small>${sub}</small>`:""}</div>${body}</section>`;
}
function collectionSection(s,key,title,fields,readonly,defaults,options={}){
  const gm=isGM()&&!readonly, visible=s.collectionVisible[key]===true;
  if(!gm&&!visible)return "";
  const rows=(s.collections[key]||[]).map((item,i)=>`<div class="collection-row">${fields.map(([field,label,type="text"])=>{
    const disabled=gm?"":'disabled';
    if(type==="textarea")return `<label class="field"><span>${label}</span><textarea data-collection="${key}" data-index="${i}" data-key="${field}" rows="2" ${disabled}>${esc(item[field]||"")}</textarea></label>`;
    if(type==="select")return `<label class="field"><span>${label}</span><select data-collection="${key}" data-index="${i}" data-key="${field}" ${disabled}>${(field==="kind"?s.recipeTypes:options[field]||[]).map(x=>`<option ${item[field]===x?"selected":""}>${esc(x)}</option>`).join("")}</select></label>`;
    return `<label class="field"><span>${label}</span><input data-collection="${key}" data-index="${i}" data-key="${field}" value="${esc(item[field]||"")}" ${type==="number"?'type="number" min="0"':''} ${disabled}></label>`;
  }).join("")}${gm?`<button class="icon-btn" data-collection-remove="${key}" data-index="${i}" title="Remover">×</button>`:""}</div>`).join("");
  const visibility=gm?`<button class="secondary" data-toggle-collection="${key}">${visible?"Ocultar dos jogadores":"Permitir que jogadores vejam"}</button>`:"";
  const add=gm?`<button class="secondary" data-collection-add="${key}">+ Adicionar</button>`:"";
  const existing=addExistingControl(key,s,key);
  return section(title,`${visibility}${rows||'<p class="muted">Nenhum registro.</p>'}${add}${existing}`);
}
function attrCard(key,label,value,locked=false,min=3){
  return `<label class="attr"><span>${label}</span><input data-path="attrs.${key}" type="number" min="${n(min)}" max="99" value="${n(value)}" ${locked?"disabled":""}></label>`;
}
function gmNavigation(){return `<nav class="gm-tabs"><button data-gm-tab="characters" class="${gmTab==="characters"?"active":""}">Fichas dos jogadores</button><button data-gm-tab="independent" class="${gmTab==="independent"?"active":""}">Fichas independentes</button><button data-gm-tab="master" class="${gmTab==="master"?"active":""}">Ficha mestra</button><button data-gm-tab="log" class="${gmTab==="log"?"active":""}">Registro de mudanças</button></nav>`;}
function renderTransferTools(){return `<section class="panel transfer-tools"><div class="section-head"><h2>Importar e exportar fichas</h2><small>Disponível apenas para o mestre</small></div><div class="transfer-actions"><button class="secondary" id="export-selected" ${activeRecord()?"":"disabled"}>Exportar ficha selecionada</button><button class="secondary" id="export-all">Exportar todas as fichas</button><button class="secondary" id="choose-import">Importar ficha(s)</button><input id="import-sheets" type="file" accept="application/json,.json" multiple hidden></div></section>`;}
function safeFileName(value){return String(value||"ficha").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9_-]+/g,"-").replace(/^-|-$/g,"").toLowerCase()||"ficha";}
function downloadJSON(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function renderLogTab(){const entries=masterData().changeLog||[];return `<section class="panel"><div class="section-head"><h2>Registro de mudanças</h2><small>${entries.length} registro(s)</small></div>${entries.length?`<div class="audit-list">${entries.map(entry=>`<article class="audit-entry"><div class="audit-heading"><strong>${esc(entry.sheet)}</strong><span>${new Date(entry.at).toLocaleString("pt-BR")}</span></div><div class="audit-meta">${esc(entry.action)} · por ${esc(entry.actor)}</div>${entry.changes?.length?`<ul>${entry.changes.map(change=>`<li><code>${esc(change.path)}</code>: <span>${esc(change.before)}</span> → <span>${esc(change.after)}</span></li>`).join("")}</ul>`:""}</article>`).join("")}</div>`:'<p class="muted">Ainda não há mudanças registradas.</p>'}</section>`;}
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
  const fields=schema.map(([key,label,kind,opts])=>{const options=key==="kind"&&type==="recipes"?data.recipeTypes:opts||[];if(kind==="textarea")return `<label class="field"><span>${label}</span><textarea id="new-catalog-${key}" rows="2"></textarea></label>`;if(kind==="select")return `<label class="field"><span>${label}</span><select id="new-catalog-${key}">${options.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join("")}</select></label>`;return `<label class="field"><span>${label}</span><input id="new-catalog-${key}" ${kind==="number"?'type="number" min="0"':''}></label>`;}).join("");
  const rows=items.map((item,i)=>`<div class="catalog-row">${schema.map(([key,label,kind,opts])=>{const options=key==="kind"&&type==="recipes"?data.recipeTypes:opts||[];if(kind==="textarea")return `<label class="field"><span>${label}</span><textarea data-catalog-field="${key}" data-catalog-index="${i}" rows="2">${esc(item[key]||"")}</textarea></label>`;if(kind==="select")return `<label class="field"><span>${label}</span><select data-catalog-field="${key}" data-catalog-index="${i}">${options.map(x=>`<option value="${esc(x)}" ${item[key]===x?"selected":""}>${esc(x)}</option>`).join("")}</select></label>`;return `<label class="field"><span>${label}</span><input data-catalog-field="${key}" data-catalog-index="${i}" ${kind==="number"?'type="number" min="0"':''} value="${esc(item[key]??"")}"></label>`;}).join("")}</div>`).join("");
  const customTypes=type==="recipes"?`<div class="recipe-types"><b>Tipos de receita:</b> ${data.recipeTypes.map(x=>`<span>${esc(x)}</span>`).join(" · ")}</div>`:"";
  return `<section class="panel"><div class="section-head"><h2>Ficha mestra</h2><small>Catálogo compartilhado da sala</small></div><label class="field"><span>Tipo de registro</span><select id="master-catalog-type">${Object.entries(CATALOG_TITLES).map(([key,label])=>`<option value="${key}" ${type===key?"selected":""}>${label}</option>`).join("")}</select></label><div class="grid two catalog-create">${fields}</div><button class="primary" id="master-add-catalog">+ Adicionar ao catálogo</button>${type==="recipes"?'<button class="secondary" id="add-recipe-type">+ Novo tipo de receita</button>':''}${customTypes}</section><section class="panel"><div class="section-head"><h2>${CATALOG_TITLES[type]}</h2><small>${items.length} registro(s)</small></div>${rows||'<p class="muted">Ainda não há registros neste catálogo.</p>'}</section>`;
}
function render(){
  const main=$("#main");
  if(!isReady){main.innerHTML='<section class="panel">Aguardando o Owlbear Rodeo…</section>';return;}
  if(isGM()){
    if(gmTab==="master"){main.innerHTML=gmNavigation()+renderMasterTab()+renderTransferTools();bind();return;}
    if(gmTab==="log"){main.innerHTML=gmNavigation()+renderLogTab()+renderTransferTools();bind();return;}
    if(gmTab==="independent"){main.innerHTML=gmNavigation()+renderIndependentTab()+renderTransferTools();bind();return;}
    const people=Object.entries(roomData).filter(([id,r])=>id!==MASTER_DATA_KEY&&r?.sheet&&r?.ownerId);
    const absent=partyPlayers.filter(p=>!roomData[p.id]);
    const selector=`<section class="panel"><div class="section-head"><h2>Painel do Mestre</h2><small>${people.length} ficha(s) registrada(s)</small></div>
      ${absent.length?`<div class="grid two"><label class="field"><span>Criar ficha para</span><select id="create-owner">${absent.map(p=>`<option value="${esc(p.id)}">${esc(p.name||p.id)}</option>`).join("")}</select></label><button class="primary" id="create-character">+ Criar ficha</button></div>`:""}
      <div class="player-list">${people.length?people.map(([id,r])=>`<div class="player-choice ${selectedId===id?"active":""}"><button class="player-select" data-select="${esc(id)}"><span>${esc(r.ownerName||r.sheet?.name||"Jogador")}</span><small>${esc(r.sheet?.name||"Ficha sem nome")}</small></button><button class="icon-btn" title="Excluir ficha" data-delete-character="${esc(id)}">×</button></div>`).join(""):'<p class="muted">Nenhuma ficha criada ainda.</p>'}</div></section>`;
    main.innerHTML=gmNavigation()+selector+(selectedId&&roomData[selectedId]?renderSheet(roomData[selectedId].sheet,false):'<section class="panel muted">Selecione uma ficha ou crie uma para um jogador.</section>')+renderTransferTools();
  } else {
    const rec=currentRecord();
    if(!rec) main.innerHTML='<section class="panel"><h2>Personagem</h2><p class="muted">Você ainda não tem uma ficha nesta sala.</p><button class="primary" id="create-own-character">+ Criar personagem</button></section>';
    else {if(!rec.ownerName)rec.ownerName=currentUser;sheet=rec.sheet||freshSheet();main.innerHTML=renderSheet(sheet,false);}
  }
  bind();
}
function renderSheet(s,readonly){
  s.attrs ||= {fisico:5,mente:5,destreza:5,vontade:5}; s.resources ||= {pv:10,pvMax:10,qi:0,qiMax:0,destiny:10}; s.xp ||= {earned:0,adjustment:0,checks:XP_TASKS.map(()=>false),history:[]}; s.xp.checks ||= XP_TASKS.map(()=>false);
  s.attributeBudget ??= 5; if(s.attributeBudget>=20)s.attributeBudget-=20; s.attributeLocked ??= false; s.skillBudget ??= 0; s.destinyBonus ??= 0;
  if(!s.attributeFloor&&s.attributeLocked)s.attributeFloor={...s.attrs};else s.attributeFloor ||= null;
  s.skills ||= [...(s.proficiencies||[]).map(p=>({name:p.name||"",level:Number(p.level)||0,notes:"",status:"approved"})),...(s.arts||[]).map(a=>({name:a.name||"",level:Number(a.level)||0,notes:a.notes||"",status:"approved"}))];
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
  const skillUsed=skills.filter(x=>x.status==="approved").reduce((sum,x)=>sum+n(x.level),0);
  const traits=s.traits;
  const identityDis=readonly||(!isGM()&&s.identityLocked)?"disabled":"";
  const identification=`<div class="grid two">${field("Nome","name",s.name,"text",identityDis)}${field("Idade","age",s.age,"number",identityDis)}${field("Sexo","sex",s.sex,"text",identityDis)}${field("Aparência","appearance",s.appearance,"text",identityDis+" class='wide'")}</div>${!readonly&&!isGM()?`<div class="summary-line"><span>${s.identityLocked?"Identidade fixada; só o mestre pode alterar.":"Você pode fixar sua identidade para que só o mestre possa alterá-la."}</span><button class="secondary" id="lock-identity" ${s.identityLocked?"disabled":""}>${s.identityLocked?"Identidade fixada":"Fixar identidade"}</button></div>`:""}`;
  const attrMin=key=>!isGM()&&s.attributeFloor?n(s.attributeFloor[key]||3):3;
  const attributes=`<div class="attr-grid">${attrCard("fisico","Físico",s.attrs.fisico,attributeLocked,attrMin("fisico"))}${attrCard("mente","Mente",s.attrs.mente,attributeLocked,attrMin("mente"))}${attrCard("destreza","Destreza",s.attrs.destreza,attributeLocked,attrMin("destreza"))}${attrCard("vontade","Força de Vontade",s.attrs.vontade,attributeLocked,attrMin("vontade"))}</div><div class="summary-line"><span>Pontos de atributos disponíveis</span><strong>${Math.max(0,attrAvailable)}</strong>${isGM()&&!readonly?`<button class="secondary" data-points-adjust="attributes" data-sign="1">+ Adicionar</button><button class="secondary" data-points-adjust="attributes" data-sign="-1">− Remover</button>`:!readonly?`<button class="secondary" id="lock-attributes" ${s.attributeLocked||attrAvailable>0?"disabled":""}>Fixar atributos</button>`:""}</div><p class="hint">Na primeira distribuição, você pode reduzir atributos até 3 para redistribuir pontos. Depois de fixar, não poderá baixar nenhum atributo abaixo do valor fixado.</p>`;
  const approved=traits.filter(t=>t.status==="approved"); const destinyTotal=10+n(s.destinyBonus)+approved.reduce((sum,t)=>sum+(t.kind==="negative"?n(t.cost):-n(t.cost)),0);
  const resources=`<div class="grid three">${field("PV atual","resources.pv",s.resources.pv,"number",dis)}${field("PV máximo","resources.pvMax",s.resources.pvMax,"number",dis)}${field("Qi atual","resources.qi",s.resources.qi,"number",dis)}${field("Qi máximo","resources.qiMax",s.resources.qiMax,"number",dis)}</div>`;
  const cult=`<div class="grid two">${field("Reino atual","cultivation.realm",s.cultivation.realm,"text",cultivationDis)}${field("Estágio atual","cultivation.stage",s.cultivation.stage,"text",cultivationDis)}${field("Método de cultivo","cultivation.method",s.cultivation.method,"text",cultivationDis)}${field("Tipo de Qi","cultivation.qiType",s.cultivation.qiType,"text",cultivationDis)}${field("Sentido espiritual / alcance","cultivation.spiritualSense",s.cultivation.spiritualSense,"text",cultivationDis+" class='wide'")}</div><div class="metric xp-metric"><span>XP acumulado</span><strong>${n(s.xp.earned)}</strong>${isGM()&&!readonly?'<button class="secondary" id="open-progression">Checklist de progressão</button>':''}</div>`;
  const skillRows=skills.map((x,i)=>`<div class="skill-row">${!readonly&&isGM()&&x.status==="pending"?`<input data-skill-text="${i}" data-key="name" value="${esc(x.name)}" placeholder="Nome"><input data-skill-text="${i}" data-key="notes" value="${esc(x.notes||"")}" placeholder="Descrição">`:`<span><b>${esc(x.name)}</b><small>${esc(x.notes||"")}</small></span>`}${!readonly&&isGM()&&x.status==="pending"?`<input data-skill-level="${i}" type="number" min="0" max="9" value="${n(x.level)}">`:`<strong>Nível ${n(x.level)}</strong>`}${x.status==="pending"?'<em>Aguardando mestre</em>':""}${!readonly&&isGM()&&x.status==="pending"?`<button class="secondary" data-skill-approve="${i}">Aprovar</button><button class="icon-btn" data-skill-remove="${i}">×</button>`:""}${!readonly&&!isGM()&&x.status==="pending"?`<button class="icon-btn" data-skill-remove="${i}">×</button>`:""}</div>`).join("");
  const skillsBody=`<div class="summary-line"><span>Pontos de artes e proficiências usados / disponíveis</span><strong>${skillUsed} / ${n(s.skillBudget)}</strong>${isGM()&&!readonly?'<button class="secondary" data-points-adjust="skills" data-sign="1">+ Adicionar</button><button class="secondary" data-points-adjust="skills" data-sign="-1">− Remover</button>':''}</div>${skillRows||'<p class="muted">Nenhuma arte ou proficiência.</p>'}${!readonly&&!isGM()?'<div class="grid two"><label class="field"><span>Nome</span><input id="skill-name"></label><label class="field"><span>Nível desejado (0–9)</span><input id="skill-level" type="number" min="0" max="9" value="1"></label><label class="field wide"><span>Descrição</span><input id="skill-notes"></label></div><button class="secondary" id="skill-propose">+ Propor arte ou proficiência</button>':''}${addExistingControl("skills",s,"skills")}<p class="hint">Aprovação do mestre desconta o nível do saldo de pontos.</p>`;
  const traitRows=traits.map((t,i)=>`<div class="trait-row">${!readonly&&isGM()&&t.status==="pending"?`<div class="trait-edit"><input data-trait-text="${i}" data-key="name" value="${esc(t.name)}" aria-label="Nome"><textarea data-trait-text="${i}" data-key="effect" rows="2" aria-label="Efeito">${esc(t.effect||"")}</textarea></div>`:`<span><b>${esc(t.name)}</b><br><small>${esc(t.effect||"")}</small></span>`}<small>${t.status==="pending"?"Aguardando mestre":t.status==="awaiting-player"?"Proposta do mestre — aguardando você":t.status==="declined"?"Proposta recusada":`${t.kind==="positive"?"Custa":"Concede"}: ${n(t.cost)} PD`}</small>${!readonly&&isGM()&&t.status==="pending"?`<input data-trait-cost="${i}" type="number" min="0" value="${n(t.cost)}"><button class="secondary" data-trait-approve="${i}">Aprovar</button><button class="icon-btn" data-trait-remove="${i}">×</button>`:""}${!readonly&&!isGM()&&t.status==="pending"?`<button class="icon-btn" data-trait-remove="${i}">×</button>`:""}${!readonly&&!isGM()&&t.status==="awaiting-player"?`<button class="secondary" data-trait-response="${i}" data-answer="accept">Aceitar</button><button class="icon-btn" data-trait-response="${i}" data-answer="decline">Recusar</button>`:""}</div>`).join("");
  const traitForm=!readonly&&!isGM()?'<div class="grid two"><label class="field"><span>Nome</span><input id="trait-name" placeholder="Nome da característica"></label><label class="field"><span>Tipo</span><select id="trait-kind"><option value="positive">Positiva</option><option value="negative">Negativa</option></select></label><label class="field wide"><span>Efeito desejado</span><textarea id="trait-effect" rows="2"></textarea></label></div><button class="secondary" id="trait-propose">+ Adicionar nova característica</button>':'';
  const specialtySections=[
    collectionSection(s,"martialArts","Artes marciais",[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],readonly,{name:"",description:"",grade:"",mastery:"",compatibility:""}),
    collectionSection(s,"forms","Formas",[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],readonly,{name:"",description:"",grade:"",mastery:"",compatibility:""}),
    collectionSection(s,"techniques","Técnicas",[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],readonly,{name:"",description:"",grade:"",mastery:"",compatibility:""}),
    collectionSection(s,"magic","Magias",[["name","Nome"],["description","Descrição","textarea"],["grade","Grau"],["mastery","Maestria"],["compatibility","Compatibilidade"]],readonly,{name:"",description:"",grade:"",mastery:"",compatibility:""}),
    collectionSection(s,"recipes","Receitas",[["kind","Tipo","select"],["name","Nome"],["ingredients","Ingredientes","textarea"],["degree","Grau"],["description","Descrição","textarea"]],readonly,{kind:s.recipeTypes[0]||"Forja",name:"",ingredients:"",degree:"",description:""})
  ].join("");
  const inventoryRows=s.inventory.map((item,i)=>`<div class="inventory-row"><input data-inventory="${i}" data-key="name" placeholder="Nome" value="${esc(item.name||"")}"><input data-inventory="${i}" data-key="quantity" type="number" min="0" placeholder="Qtd." value="${n(item.quantity)}"><input data-inventory="${i}" data-key="realm" placeholder="Reino" value="${esc(item.realm||"")}"><input data-inventory="${i}" data-key="description" placeholder="Descrição" value="${esc(item.description||"")}"><button class="icon-btn" data-inventory-remove="${i}" title="Remover item">×</button></div>`).join("");
  const inventoryBody=`${inventoryRows||'<p class="muted">Inventário vazio.</p>'}<button class="secondary" id="inventory-add">+ Adicionar item</button>${addExistingControl("inventory",s,"inventory")}`;
  const notes=`<label class="field"><span>Anotações</span><textarea data-path="notes" rows="4" ${dis}>${esc(s.notes||"")}</textarea></label>`;
  return `<div class="sheet-title"><div><div class="eyebrow">${isGM()?"MODO MESTRE":"SUA PERSONAGEM"}</div><h2>${esc(s.name||"Nova personagem")}</h2></div>${readonly?'<span class="read-only">Somente leitura</span>':'<button class="primary" id="new-sheet">Reiniciar ficha</button>'}</div>
    ${section("Identificação",identification)}
    ${section("Atributos principais",attributes,"Valores-base e distribuição")}
    ${section("Recursos",resources)}
    ${section("Cultivo",cult)}
    ${section("Artes e proficiências",skillsBody)}
    ${section("Destino",`<div class="summary-line"><span>Pontos disponíveis</span><strong>${destinyTotal}</strong>${isGM()&&!readonly?'<button class="secondary" data-points-adjust="destiny" data-sign="1">+ Adicionar</button><button class="secondary" data-points-adjust="destiny" data-sign="-1">− Remover</button>':''}</div>${traitRows||'<p class="muted">Nenhuma característica cadastrada.</p>'}${traitForm}${addExistingControl("destiny",s,"traits")}`)}
    ${specialtySections}
    ${section("Inventário",inventoryBody)}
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
  const recordId=isGM()&&gmTab==="independent"?`ind:${selectedIndependentId}`:String(isGM()?selectedId:currentUser);
  const before=sheetSnapshots[recordId]||copyJSON(active),changes=collectChanges(before,active);
  if(changes.length)pushChangeLog(active.name||rec.ownerName,changes);
  sheetSnapshots[recordId]=copyJSON(active);
  rec.sheet=active; rec.updatedAt=Date.now(); rec.ownerName=active.name||rec.ownerName||"Jogador";
  if(!isGM()) roomData[currentUser]=rec;
  syncCatalogFromSheet(active);
  await saveRoomData();
  const status=$("#save-status"); if(status) status.textContent="Salvo no Owlbear Rodeo.";
}
function bind(){
  $$ ("[data-gm-tab]").forEach(b=>b.addEventListener("click",()=>{gmTab=b.dataset.gmTab;render();}));
  $$ ("[data-select]").forEach(b=>b.addEventListener("click",()=>{selectedId=b.dataset.select;render();}));
  $$ ("[data-select-independent]").forEach(b=>b.addEventListener("click",()=>{selectedIndependentId=b.dataset.selectIndependent;render();}));
  $("#lock-identity")?.addEventListener("click",async()=>{const t=editableSheet();if(!t||isGM())return;t.identityLocked=true;await persist();render();});
  $("#choose-import")?.addEventListener("click",()=>{if(isGM())$("#import-sheets")?.click();});
  $("#export-selected")?.addEventListener("click",()=>{if(!isGM())return;const record=activeRecord();if(record)downloadJSON({format:"mundo-cultivo-sheet",version:1,exportedAt:new Date().toISOString(),ownerName:record.ownerName||"",sheet:record.sheet},`${safeFileName(record.sheet?.name||"ficha")}.json`);});
  $("#export-all")?.addEventListener("click",()=>{if(!isGM())return;const records=Object.entries(roomData).filter(([id,r])=>id!==MASTER_DATA_KEY&&r?.sheet).map(([,r])=>({ownerName:r.ownerName||"",sheet:r.sheet})).concat(masterData().independent.map(r=>({ownerName:r.ownerName||"",sheet:r.sheet})));downloadJSON({format:"mundo-cultivo-backup",version:1,exportedAt:new Date().toISOString(),sheets:records},"fichas-mundo-cultivo.json");});
  $("#import-sheets")?.addEventListener("change",async e=>{if(!isGM())return;const files=[...e.target.files||[]];if(!files.length)return;let imported=0;try{for(const file of files){const parsed=JSON.parse(await file.text());const candidates=parsed.format==="mundo-cultivo-backup"?parsed.sheets||[]:parsed.format==="mundo-cultivo-sheet"?[parsed]:parsed.sheet?[parsed]:parsed.attrs||parsed.name?[{sheet:parsed}]:[];for(const candidate of candidates){const incoming=candidate.sheet||candidate;if(!incoming||typeof incoming!=="object")continue;const normalized={...freshSheet(),...copyJSON(incoming),attrs:{...freshSheet().attrs,...incoming.attrs},resources:{...freshSheet().resources,...incoming.resources},cultivation:{...freshSheet().cultivation,...incoming.cultivation},xp:{...freshSheet().xp,...incoming.xp},collections:{...freshSheet().collections,...incoming.collections},collectionVisible:{...freshSheet().collectionVisible,...incoming.collectionVisible}};normalized.name=String(normalized.name||candidate.ownerName||"Ficha importada");const id=`ind-${crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)}`;const record={id,ownerName:candidate.ownerName||normalized.name,sheet:normalized,updatedAt:Date.now()};masterData().independent.push(record);sheetSnapshots[`ind:${id}`]=copyJSON(normalized);syncCatalogFromSheet(normalized);pushChangeLog(normalized.name,[],"Ficha importada");imported++;}}if(!imported)throw new Error("Nenhuma ficha reconhecida nos arquivos.");await saveRoomData();alert(`${imported} ficha(s) importada(s) como ficha(s) independente(s).`);gmTab="independent";selectedIndependentId=masterData().independent.at(-1)?.id;render();}catch(error){alert(`Falha ao importar: ${error.message||error}`);}finally{e.target.value="";}});
  $("#create-own-character")?.addEventListener("click",async()=>{roomData[currentUser]={ownerId:currentUser,ownerName:currentName||currentUser,sheet:freshSheet(),updatedAt:Date.now()};sheet=roomData[currentUser].sheet;sheetSnapshots[String(currentUser)]=copyJSON(sheet);pushChangeLog(sheet.name||currentName,[],"Ficha criada");await saveRoomData();render();});
  $("#create-character")?.addEventListener("click",async()=>{const id=$("#create-owner").value,p=partyPlayers.find(x=>x.id===id);if(!id||roomData[id])return;roomData[id]={ownerId:id,ownerName:p?.name||id,sheet:freshSheet(),updatedAt:Date.now()};selectedId=id;sheetSnapshots[String(id)]=copyJSON(roomData[id].sheet);pushChangeLog(p?.name||id,[],"Ficha criada");await saveRoomData();render();});
  $$ ("[data-delete-character]").forEach(b=>b.addEventListener("click",async()=>{const id=b.dataset.deleteCharacter;if(!confirm(`Excluir a ficha de ${roomData[id]?.ownerName||"este jogador"}?`))return;pushChangeLog(roomData[id]?.sheet?.name||roomData[id]?.ownerName,[],"Ficha excluída");delete roomData[id];delete sheetSnapshots[String(id)];if(selectedId===id)selectedId=Object.keys(roomData).find(k=>k!==MASTER_DATA_KEY&&roomData[k]?.ownerId)||null;await saveRoomData();render();}));
  $("#create-independent")?.addEventListener("click",async()=>{const id=`ind-${crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2)}`,record={id,ownerName:"Ficha independente",sheet:freshSheet(),updatedAt:Date.now()};masterData().independent.push(record);selectedIndependentId=id;sheetSnapshots[`ind:${id}`]=copyJSON(record.sheet);pushChangeLog(record.sheet.name,[],"Ficha independente criada");await saveRoomData();render();});
  $$ ("[data-delete-independent]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Excluir esta ficha independente?"))return;const data=masterData(),record=data.independent.find(x=>x.id===b.dataset.deleteIndependent);pushChangeLog(record?.sheet?.name,[],"Ficha independente excluída");data.independent=data.independent.filter(x=>x.id!==b.dataset.deleteIndependent);delete sheetSnapshots[`ind:${b.dataset.deleteIndependent}`];if(selectedIndependentId===b.dataset.deleteIndependent)selectedIndependentId=data.independent[0]?.id||null;await saveRoomData();render();}));
  $("#master-catalog-type")?.addEventListener("change",e=>{masterCatalogType=e.target.value;render();});
  $("#master-add-catalog")?.addEventListener("click",async()=>{const type=masterCatalogType,schema=CATALOG_SCHEMAS[type],item={};for(const [key,,kind] of schema){const el=$(`#new-catalog-${key}`);item[key]=kind==="number"?n(el?.value):el?.value?.trim()||"";}if(!item.name){alert("Informe um nome para o registro.");return;}const entries=masterData().catalog[type]||[];if(entries.some(x=>catalogName(x.name)===catalogName(item.name))){alert("Esse nome já existe na ficha mestra.");return;}addCatalogEntry(type,item);await saveRoomData();render();});
  $$ ("[data-catalog-field]").forEach(el=>el.addEventListener("change",async()=>{const type=masterCatalogType,index=Number(el.dataset.catalogIndex),key=el.dataset.catalogField,value=el.type==="number"?n(el.value):el.value.trim(),items=masterData().catalog[type]||[];if(key==="name"&&items.some((x,i)=>i!==index&&catalogName(x.name)===catalogName(value))){alert("Esse nome já existe na ficha mestra.");render();return;}items[index][key]=value;await saveRoomData();}));
  $$ ("[data-path]").forEach(el=>el.addEventListener("change",async()=>{
    const target=editableSheet();if(!target)return;const path=el.dataset.path;
    if(path.startsWith("cultivation.")&&!isGM()){alert("Somente o mestre pode alterar o cultivo.");render();return;}
    if(["name","age","sex","appearance"].includes(path)&&target.identityLocked&&!isGM()){alert("A identidade está fixada. Somente o mestre pode alterá-la.");render();return;}
    if(path.startsWith("attrs.")){if(!isGM()&&target.attributeLocked){render();return;}const key=path.slice(6),prior=n(target.attrs[key]),floor=!isGM()&&target.attributeFloor?n(target.attributeFloor[key]||3):3,next=Math.max(floor,n(el.value)),used=Object.values(target.attrs).reduce((a,v)=>a+n(v),0)-20-prior+next;if(!isGM()&&used>n(target.attributeBudget)){alert("Pontos de atributos insuficientes.");render();return;}el.value=next;if(isGM()&&target.attributeFloor)target.attributeFloor[key]=next;}
    if(path.startsWith("resources.")&&!isGM()){alert("Somente o mestre pode alterar recursos.");render();return;}
    setPath(target,path,el.type==="checkbox"?el.checked:el.value);await persist();render();
  }));
  $("#lock-attributes")?.addEventListener("click",async()=>{const t=editableSheet();if(n(t.attributeBudget)-(Object.values(t.attrs).reduce((a,v)=>a+n(v),0)-20)>0){alert("Distribua todos os pontos disponíveis antes de fixar os atributos.");return;}t.attributeLocked=true;t.attributeFloor={...t.attrs};await persist();render();});
  $$ ("[data-points-adjust]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),amount=Number(prompt("Quantos pontos?","1"));if(!Number.isInteger(amount)||amount<=0)return;const sign=Number(b.dataset.sign),category=b.dataset.pointsAdjust;const field={attributes:"attributeBudget",destiny:"destinyBonus",skills:"skillBudget"}[category];if(sign>0){t[field]=n(t[field])+amount;if(category==="attributes")t.attributeLocked=false;}else{let minimum=0;if(category==="attributes")minimum=Object.values(t.attrs).reduce((a,v)=>a+n(v),0)-20;else if(category==="skills")minimum=t.skills.filter(x=>x.status==="approved").reduce((a,x)=>a+n(x.level),0);else minimum=-(10+t.traits.filter(x=>x.status==="approved").reduce((a,x)=>a+(x.kind==="negative"?n(x.cost):-n(x.cost)),0));if(n(t[field])-amount<minimum){alert("Não é possível remover pontos que já foram distribuídos ou utilizados.");return;}t[field]=n(t[field])-amount;}await persist();render();}));
  $$ ("[data-xp]").forEach(el=>el.addEventListener("change",async()=>{const t=editableSheet();if(!t||!isGM())return;t.xp.checks[Number(el.dataset.xp)]=el.checked;await persist();}));
  $$ ("[data-skill-text]").forEach(el=>el.addEventListener("change",async()=>{const x=editableSheet().skills[Number(el.dataset.skillText)];x[el.dataset.key]=el.value.trim();await persist();}));
  $$ ("[data-skill-level]").forEach(el=>el.addEventListener("change",async()=>{editableSheet().skills[Number(el.dataset.skillLevel)].level=Math.min(9,Math.max(0,n(el.value)));await persist();}));
  $$ ("[data-skill-approve]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),x=t.skills[Number(b.dataset.skillApprove)],used=t.skills.filter(y=>y.status==="approved").reduce((sum,y)=>sum+n(y.level),0);if(n(x.level)>n(t.skillBudget)-used){alert("Pontos de artes e proficiências insuficientes.");return;}x.status="approved";await persist();render();}));
  $$ ("[data-skill-remove]").forEach(b=>b.addEventListener("click",async()=>{editableSheet().skills.splice(Number(b.dataset.skillRemove),1);await persist();render();}));
  $("#skill-propose")?.addEventListener("click",async()=>{const name=$("#skill-name").value.trim();if(!name){alert("Informe o nome da arte ou proficiência.");return;}const t=editableSheet();t.skills.push({name,level:Math.min(9,Math.max(0,n($("#skill-level").value))),notes:$("#skill-notes").value.trim(),status:"pending"});await persist();render();});
  $$ ("[data-collection]").forEach(el=>el.addEventListener("change",async()=>{if(!isGM())return;const s=editableSheet(),item=s.collections[el.dataset.collection][Number(el.dataset.index)];item[el.dataset.key]=el.value;await persist();}));
  $$ ("[data-collection-add]").forEach(b=>b.addEventListener("click",async()=>{if(!isGM())return;const s=editableSheet(),key=b.dataset.collectionAdd;const values=key==="recipes"?{kind:s.recipeTypes[0]||"Forja",name:"",ingredients:"",degree:"",description:""}:{name:"",description:"",grade:"",mastery:"",compatibility:""};s.collections[key].push(values);await persist();render();}));
  $$ ("[data-collection-remove]").forEach(b=>b.addEventListener("click",async()=>{if(!isGM())return;editableSheet().collections[b.dataset.collectionRemove].splice(Number(b.dataset.index),1);await persist();render();}));
  $$ ("[data-add-existing]").forEach(b=>b.addEventListener("click",async()=>{const s=editableSheet(),type=b.dataset.addExisting,target=b.dataset.target,select=$$('[data-existing-select]').find(x=>x.dataset.existingSelect===type&&x.dataset.target===target),index=Number(select?.value),item=(masterData().catalog[type]||[])[index];if(!s||!item||!select?.value)return;if(!isGM()&&!inventoryNames(s).has(catalogName(item.name))){alert("Você precisa possuir esse item no inventário para adicioná-lo.");return;}const current=target==="traits"?s.traits:target==="skills"?s.skills:target==="inventory"?s.inventory:s.collections[target]||[];if(target!=="inventory"&&current.some(x=>catalogName(x.name)===catalogName(item.name))){alert("Esse registro já está nesta ficha.");return;}if(target==="traits")s.traits.push({...structuredClone(item),status:"pending",cost:n(item.cost)});else if(target==="skills")s.skills.push({...structuredClone(item),status:"pending",level:Math.min(9,Math.max(0,n(item.level)))});else if(target==="inventory")s.inventory.push({...structuredClone(item),quantity:Math.max(1,n(item.quantity))});else s.collections[target].push(structuredClone(item));await persist();render();}));
  $$ ("[data-toggle-collection]").forEach(b=>b.addEventListener("click",async()=>{if(!isGM())return;const s=editableSheet(),key=b.dataset.toggleCollection;s.collectionVisible[key]=!s.collectionVisible[key];await persist();render();}));
  $("#add-recipe-type")?.addEventListener("click",async()=>{const type=prompt("Nome do novo tipo de receita:");if(!type?.trim())return;const types=masterData().recipeTypes;if(!types.some(x=>catalogName(x)===catalogName(type)))types.push(type.trim());await saveRoomData();render();});
  $$ ("[data-inventory]").forEach(el=>el.addEventListener("change",async()=>{const item=editableSheet().inventory[Number(el.dataset.inventory)];item[el.dataset.key]=el.dataset.key==="quantity"?Math.max(0,n(el.value)):el.value;await persist();}));
  $("#inventory-add")?.addEventListener("click",async()=>{editableSheet().inventory.push({name:"",quantity:1,realm:"",description:""});await persist();render();});
  $$ ("[data-inventory-remove]").forEach(b=>b.addEventListener("click",async()=>{editableSheet().inventory.splice(Number(b.dataset.inventoryRemove),1);await persist();render();}));
  $$ ("[data-trait-remove]").forEach(b=>b.addEventListener("click",async()=>{editableSheet().traits.splice(Number(b.dataset.index),1);await persist();render();}));
  $$ ("[data-trait-cost]").forEach(el=>el.addEventListener("change",async()=>{editableSheet().traits[Number(el.dataset.traitCost)].cost=Math.max(0,n(el.value));await persist();}));
  $$ ("[data-trait-text]").forEach(el=>el.addEventListener("change",async()=>{const t=editableSheet().traits[Number(el.dataset.traitText)];t[el.dataset.key]=el.value.trim();await persist();}));
  $$ ("[data-trait-approve]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet(),trait=t.traits[Number(b.dataset.traitApprove)],total=10+n(t.destinyBonus)+t.traits.filter(x=>x.status==="approved").reduce((a,x)=>a+(x.kind==="negative"?n(x.cost):-n(x.cost)),0);if(trait.kind==="positive"&&n(trait.cost)>total){alert("Pontos de Destino insuficientes para propor esse custo.");return;}trait.status="awaiting-player";await persist();render();}));
  $$ ("[data-trait-response]").forEach(b=>b.addEventListener("click",async()=>{const t=editableSheet().traits[Number(b.dataset.traitResponse)];t.status=b.dataset.answer==="accept"?"approved":"declined";await persist();render();}));
  $("#trait-propose")?.addEventListener("click",async()=>{const name=$("#trait-name").value.trim(),effect=$("#trait-effect").value.trim();if(!name||!effect){alert("Preencha nome e efeito.");return;}editableSheet().traits.push({name,effect,kind:$("#trait-kind").value,status:"pending",cost:0});await persist();render();});
  $("#open-progression")?.addEventListener("click",()=>{const t=editableSheet(),rows=XP_TASKS.map((x,i)=>`<label class="check-row"><input type="checkbox" data-xp="${i}" ${t.xp.checks[i]?"checked":""}><span>${x[0]}</span><b>${x[1]} XP</b></label>`).join("");document.body.insertAdjacentHTML("beforeend",`<div class="modal-backdrop" id="progress-modal"><section class="panel modal-panel"><div class="section-head"><h2>Checklist de progressão</h2><button class="icon-btn" id="close-progression">×</button></div><div id="progress-list">${rows}</div><label class="field"><span>Ajuste de XP do mestre</span><input id="xp-adjustment" type="number" value="${n(t.xp.adjustment)}"></label><div class="summary-line"><span>XP desta confirmação</span><strong id="xp-pending-total">${XP_TASKS.reduce((a,x,i)=>a+(t.xp.checks[i]?x[1]:0),0)+n(t.xp.adjustment)}</strong></div><button class="primary" id="confirm-progression">Confirmar e adicionar XP</button></section></div>`);const refresh=()=>{const current=editableSheet();$("#xp-pending-total").textContent=XP_TASKS.reduce((a,x,i)=>a+(current.xp.checks[i]?x[1]:0),0)+n(current.xp.adjustment);};$("#close-progression").onclick=()=>$("#progress-modal").remove();$("#progress-modal").onclick=e=>{if(e.target.id==="progress-modal")e.target.remove();};$$("#progress-list [data-xp]").forEach(e=>e.onchange=async()=>{editableSheet().xp.checks[Number(e.dataset.xp)]=e.checked;await persist();refresh();});$("#xp-adjustment").onchange=async e=>{editableSheet().xp.adjustment=n(e.target.value);await persist();refresh();};$("#confirm-progression").onclick=async()=>{const current=editableSheet(),gained=XP_TASKS.reduce((a,x,i)=>a+(current.xp.checks[i]?x[1]:0),0)+n(current.xp.adjustment);current.xp.earned=n(current.xp.earned)+gained;current.xp.history.push({at:Date.now(),amount:gained});current.xp.checks=XP_TASKS.map(()=>false);current.xp.adjustment=0;await persist();$("#progress-modal").remove();render();};});
  $("#new-sheet")?.addEventListener("click",async()=>{if(confirm("Reiniciar a ficha? Isso apagará os dados atuais deste personagem.")){const rec=activeRecord();if(!rec)return;const lockedIdentity=!isGM()&&rec.sheet?.identityLocked?{name:rec.sheet.name,age:rec.sheet.age,sex:rec.sheet.sex,appearance:rec.sheet.appearance,identityLocked:true}:null;rec.sheet=freshSheet();if(lockedIdentity)Object.assign(rec.sheet,lockedIdentity);if(!isGM())sheet=rec.sheet;await persist();render();}});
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
    primeSheetSnapshots();
    if(isGM()){
      Object.entries(roomData).forEach(([id,rec])=>{if(id!==MASTER_DATA_KEY&&rec?.sheet)syncCatalogFromSheet(rec.sheet);});
      masterData().independent.forEach(rec=>syncCatalogFromSheet(rec.sheet));
      const entries=Object.keys(roomData).filter(k=>k!==MASTER_DATA_KEY&&roomData[k]?.ownerId);
      selectedId=entries[0]||null;
      await saveRoomData();
    }else if(roomData[currentUser]) sheet=roomData[currentUser].sheet||freshSheet();
    render();
    OBR.room.onMetadataChange(async meta=>{
      roomData=meta[KEY]&&typeof meta[KEY]==="object"?meta[KEY]:{};
      primeSheetSnapshots();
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
