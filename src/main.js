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
const POSITIVE = [
  ["Chama Alquímica Básica",5,"Concede chama alquímica básica, permitindo atividades alquímicas que exigem chama própria."],
  ["Dote da Criação",7,"Concede capacidade de criar artefatos."],
  ["Físico do Grande Guerreiro",4,"+3 Físico."],
  ["Sentido Espiritual Precoce",6,"Sentido espiritual rudimentar, valor 1 em cada chakra; ao alcançar o quinto chakra, passa a ser 10."],
  ["Constituição Robusta",3,"+5 PV máximos."],["Memória Excepcional",3,"Facilidade extraordinária para memorizar informações, ensinamentos e técnicas."],
  ["Afinidade Elemental",4,"Afinidade natural com um elemento, facilitando aprendizado e utilização de técnicas relacionadas."],
  ["Ossos de Jade",5,"Constituição óssea excepcionalmente resistente."],
  ["Compreensão Natural",5,"Facilidade para compreender princípios complexos de cultivo e técnicas."],
  ["Sangue Espiritual",6,"Sangue com propriedades espirituais incomuns, potencialmente útil em práticas especiais."],
  ["Longevidade Natural",4,"Expectativa de vida naturalmente superior à de humanos comuns."],
  ["Afinidade Alquímica",4,"Talento natural para compreender e executar processos alquímicos."]
];
const NEGATIVE = [
  ["Constituição Frágil",3,"Constituição debilitada e maior vulnerabilidade a doenças e enfermidades."],
  ["Corpo Doentio",2,"Condição crônica que prejudica o bem-estar físico."],
  ["Memória Ruim",2,"Dificuldade para memorizar informações e ensinamentos."],
  ["Baixa Compreensão",3,"Dificuldade para compreender princípios complexos e adquirir conhecimentos."],
  ["Espírito Instável",4,"Dificuldade para manter estabilidade espiritual sob pressão."],
  ["Corpo Desajeitado",2,"Dificuldade de coordenação motora e precisão."],
  ["Vontade Fraca",3,"Dificuldade para resistir a pressões psicológicas, tentações e intimidação."],
  ["Má Sorte",4,"Frequentemente envolvido em situações desfavoráveis e acontecimentos inconvenientes."],
  ["Constituição Sem Afinidade",3,"Dificuldade natural para desenvolver determinadas práticas relacionadas ao cultivo."],
  ["Sono Profundo",1,"Dificuldade para despertar rapidamente e pode não perceber acontecimentos durante o sono."]
];
const PROFICIENCY_LEVELS = ["Não iniciado","Iniciante","Amador","Intermediário","Avançado","Especialista","Mestre","Grão-mestre","Pseudo-santo","Santo"];
const defaultSheet = () => ({
  name:"", age:"", sex:"", appearance:"",
  attrs:{fisico:5,mente:5,destreza:5,vontade:5},
  resources:{pv:10,pvMax:10,qi:0,qiMax:0,destiny:10},
  cultivation:{realm:"Reino Embrionário",stage:"",method:"Só no segundo reino",qiType:"Só no segundo reino",spiritualSense:"só no quinto estágio do primeiro reino"},
  proficiencies:[], arts:[], traitsPositive:[], traitsNegative:[],
  xp:{earned:0,adjustment:0,checks:XP_TASKS.map(()=>false), history:[]},
  notes:""
});
let currentUser, role, roomData={}, selectedId=null, sheet=null, isReady=false;

const $ = (s,root=document)=>root.querySelector(s);
const esc = (v="")=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const n = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const isGM = ()=>role==="GM";
const playerLabel = p => p?.name || p?.id || "Jogador";

function freshSheet(){ return defaultSheet(); }
async function loadRoomData(){
  const meta = await OBR.scene.getMetadata();
  roomData = meta[KEY] && typeof meta[KEY]==="object" ? meta[KEY] : {};
}
async function saveRoomData(){
  await OBR.scene.setMetadata({[KEY]:roomData});
}
function currentRecord(){
  if(!roomData[currentUser]) roomData[currentUser]={ownerId:currentUser,ownerName:"",sheet:freshSheet(),updatedAt:Date.now()};
  return roomData[currentUser];
}
function activeRecord(){ return isGM() ? roomData[selectedId] : roomData[currentUser]; }
function activeSheet(){ return activeRecord()?.sheet || freshSheet(); }
function editableSheet(){ return isGM() ? activeRecord()?.sheet : sheet; }
function field(label,key,value,type="text",attrs=""){
  return `<label class="field"><span>${label}</span><input data-path="${key}" type="${type}" value="${esc(value??"")}" ${attrs}></label>`;
}
function section(title,body,sub=""){
  return `<section class="panel"><div class="section-head"><h2>${title}</h2>${sub?`<small>${sub}</small>`:""}</div>${body}</section>`;
}
function attrCard(key,label,value){
  return `<label class="attr"><span>${label}</span><input data-path="attrs.${key}" type="number" min="3" max="99" value="${n(value)}"></label>`;
}
function render(){
  const main=$("#main");
  if(!isReady){main.innerHTML='<section class="panel">Aguardando o Owlbear Rodeo…</section>';return;}
  if(isGM()){
    const people=Object.entries(roomData);
    const selector=`<section class="panel"><div class="section-head"><h2>Painel do Mestre</h2><small>${people.length} ficha(s) registrada(s)</small></div>
      <div class="player-list">${people.length?people.map(([id,r])=>`<button class="player-choice ${selectedId===id?"active":""}" data-select="${esc(id)}"><span>${esc(r.ownerName||r.sheet?.name||"Jogador")}</span><small>${esc(r.sheet?.name||"Ficha sem nome")}</small></button>`).join(""):'<p class="muted">Nenhuma ficha registrada. Peça aos jogadores para abrirem a extensão e criarem suas fichas.</p>'}</div></section>`;
    main.innerHTML=selector+(selectedId&&roomData[selectedId]?renderSheet(roomData[selectedId].sheet,false):'<section class="panel muted">Selecione uma ficha para visualizar.</section>');
  } else {
    const rec=currentRecord();
    if(!rec.ownerName) rec.ownerName=currentUser;
    main.innerHTML=renderSheet(rec.sheet,false);
  }
  bind();
}
function renderSheet(s,readonly){
  const dis=readonly?'disabled':'';
  const attrTotal=Object.values(s.attrs||{}).reduce((a,b)=>a+n(b),0);
  const xpBase=XP_TASKS.reduce((sum,t,i)=>sum+(s.xp?.checks?.[i]?t[1]:0),0);
  const xpTotal=xpBase+n(s.xp?.adjustment);
  const arts=(s.arts||[]);
  const profs=(s.proficiencies||[]);
  const positives=(s.traitsPositive||[]);
  const negatives=(s.traitsNegative||[]);
  const identification=`<div class="grid two">${field("Nome","name",s.name,"text",dis)}${field("Idade","age",s.age,"number",dis)}${field("Sexo","sex",s.sex,"text",dis)}${field("Aparência","appearance",s.appearance,"text",dis+" class='wide'")}</div>`;
  const attributes=`<div class="attr-grid">${attrCard("fisico","Físico",s.attrs.fisico)}${attrCard("mente","Mente",s.attrs.mente)}${attrCard("destreza","Destreza",s.attrs.destreza)}${attrCard("vontade","Força de Vontade",s.attrs.vontade)}</div><div class="summary-line"><span>Total de atributos</span><strong>${attrTotal}</strong><span class="muted">Base: 20 · Pontos extras iniciais: 5</span></div>`;
  const resources=`<div class="grid three">${field("PV atual","resources.pv",s.resources.pv,"number",dis)}${field("PV máximo","resources.pvMax",s.resources.pvMax,"number",dis)}${field("Qi atual","resources.qi",s.resources.qi,"number",dis)}${field("Qi máximo","resources.qiMax",s.resources.qiMax,"number",dis)}${field("Pontos de Destino","resources.destiny",s.resources.destiny,"number",dis)}</div><p class="hint">A ficha mantém os valores atuais e máximos editáveis. Bônus automáticos de atributos/características ainda precisam ser confirmados antes de alterar os máximos.</p>`;
  const cult=`<div class="grid two">${field("Reino atual","cultivation.realm",s.cultivation.realm,"text",dis)}${field("Estágio atual","cultivation.stage",s.cultivation.stage,"text",dis)}${field("Método de cultivo","cultivation.method",s.cultivation.method,"text",dis)}${field("Tipo de Qi","cultivation.qiType",s.cultivation.qiType,"text",dis)}${field("Sentido espiritual / alcance","cultivation.spiritualSense",s.cultivation.spiritualSense,"text",dis+" class='wide'")}</div>`;
  const xpRows=XP_TASKS.map((t,i)=>`<label class="check-row"><input type="checkbox" data-xp="${i}" ${s.xp.checks?.[i]?"checked":""} ${dis}><span>${t[0]}</span><b>${t[1]} XP</b></label>`).join("");
  const xp=`<div class="checklist">${xpRows}</div><div class="grid two">${field("Ajuste adicional de XP (Mestre)","xp.adjustment",s.xp.adjustment,"number",dis)}<div class="metric"><span>XP da sessão</span><strong>${xpTotal}</strong><small>Base ${xpBase} + ajuste ${n(s.xp.adjustment)}</small></div></div><details><summary>XP necessário para avançar</summary><div class="stage-list">${XP_STAGES.map(x=>`<div><span>${x[0]} · ${x[1]}</span><b>${x[2]} XP</b></div>`).join("")}</div></details>`;
  const profBody=`<div id="prof-list">${profs.map((p,i)=>`<div class="repeat-row"><input data-array="proficiencies" data-index="${i}" data-key="name" placeholder="Nome da proficiência" value="${esc(p.name||"")}" ${dis}><select data-array="proficiencies" data-index="${i}" data-key="level" ${dis}>${PROFICIENCY_LEVELS.map((l,j)=>`<option ${p.level===j?"selected":""} value="${j}">${l}</option>`).join("")}</select>${readonly?"":`<button class="icon-btn" data-remove="proficiencies" data-index="${i}">×</button>`}</div>`).join("")}</div>${readonly?"":'<button class="secondary" data-add="proficiencies">+ Adicionar proficiência</button>'}`;
  const artBody=`<div id="art-list">${arts.map((a,i)=>`<div class="art-row"><input data-array="arts" data-index="${i}" data-key="name" placeholder="Arte / Proficiência" value="${esc(a.name||"")}" ${dis}><input data-array="arts" data-index="${i}" data-key="category" placeholder="Categoria" value="${esc(a.category||"")}" ${dis}><input data-array="arts" data-index="${i}" data-key="level" type="number" min="0" max="9" value="${n(a.level)}" ${dis}><input data-array="arts" data-index="${i}" data-key="notes" placeholder="Observações" value="${esc(a.notes||"")}" ${dis}>${readonly?"":`<button class="icon-btn" data-remove="arts" data-index="${i}">×</button>`}</div>`).join("")}</div>${readonly?"":'<button class="secondary" data-add="arts">+ Adicionar arte</button>'}<p class="hint">Níveis de 0 a 9. Manifestações registradas no sistema: 3 = aura, 5 = Qi, 7 = essência, 9 = intenção.</p>`;
  const traitRows=(items,kind)=>items.map((name,i)=>`<div class="trait-row"><span>${esc(name)}</span><small>${kind==="positive"?"Característica positiva":"Característica negativa"}</small>${readonly?"":`<button class="icon-btn" data-trait-remove="${kind}" data-index="${i}">×</button>`}</div>`).join("");
  const traitCatalog=(list,kind)=>`<details><summary>Adicionar característica (${kind==="positive"?"positiva":"negativa"})</summary><div class="catalog">${list.map((t,i)=>`<button class="catalog-item" data-trait-add="${kind}" data-index="${i}"><span>${esc(t[0])}</span><small>${kind==="positive"?"Custo":"Pontos recebidos"}: ${t[1]} PD</small><em>${esc(t[2])}</em></button>`).join("")}</div></details>`;
  const notes=`<label class="field"><span>Anotações</span><textarea data-path="notes" rows="4" ${dis}>${esc(s.notes||"")}</textarea></label>`;
  return `<div class="sheet-title"><div><div class="eyebrow">${isGM()?"MODO MESTRE":"SUA PERSONAGEM"}</div><h2>${esc(s.name||"Nova personagem")}</h2></div>${readonly?'<span class="read-only">Somente leitura</span>':'<button class="primary" id="new-sheet">Reiniciar ficha</button>'}</div>
    ${section("Identificação",identification)}
    ${section("Atributos principais",attributes,"Valores-base e distribuição")}
    ${section("Recursos",resources)}
    ${section("Cultivo",cult)}
    ${section("Proficiências",profBody)}
    ${section("1001 Artes",artBody,"Registro de artes e técnicas")}
    ${section("Progressão",xp)}
    ${section("Características",`<h3>Positivas</h3>${traitRows(positives,"positive")}${traitCatalog(POSITIVE,"positive")}<h3>Negativas</h3>${traitRows(negatives,"negative")}${traitCatalog(NEGATIVE,"negative")}`)}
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
  $$("[data-select]").forEach(b=>b.addEventListener("click",()=>{selectedId=b.dataset.select;render();}));
  $$("[data-path]").forEach(el=>el.addEventListener("change",async()=>{
    const target=editableSheet(); if(!target) return;
    setPath(target,el.dataset.path,el.type==="checkbox"?el.checked:el.value);
    await persist(); render();
  }));
  $$("[data-xp]").forEach(el=>el.addEventListener("change",async()=>{
    const target=editableSheet(); if(!target) return;
    target.xp.checks[Number(el.dataset.xp)]=el.checked; await persist(); render();
  }));
  $$("[data-array]").forEach(el=>el.addEventListener("change",async()=>{
    const target=editableSheet(); if(!target) return;
    const arr=target[el.dataset.array], item=arr[Number(el.dataset.index)];
    item[el.dataset.key]=el.dataset.key==="level"?n(el.value):el.value; await persist(); render();
  }));
  $$("[data-add]").forEach(b=>b.addEventListener("click",async()=>{
    const target=editableSheet(); if(!target) return;
    const k=b.dataset.add; target[k].push(k==="arts"?{name:"",category:"",level:0,notes:""}:{name:"",level:0}); await persist(); render();
  }));
  $$("[data-remove]").forEach(b=>b.addEventListener("click",async()=>{
    const target=editableSheet(); if(!target) return;
    target[b.dataset.remove].splice(Number(b.dataset.index),1); await persist(); render();
  }));
  $$("[data-trait-add]").forEach(b=>b.addEventListener("click",async()=>{
    const list=b.dataset.traitAdd==="positive"?POSITIVE:NEGATIVE;
    const active=editableSheet(); if(!active) return;
    const target=b.dataset.traitAdd==="positive"?active.traitsPositive:active.traitsNegative;
    const name=list[Number(b.dataset.index)][0]; if(!target.includes(name)) target.push(name);
    await persist(); render();
  }));
  $$("[data-trait-remove]").forEach(b=>b.addEventListener("click",async()=>{
    const active=editableSheet(); if(!active) return;
    const target=b.dataset.traitRemove==="positive"?active.traitsPositive:active.traitsNegative;
    target.splice(Number(b.dataset.index),1); await persist(); render();
  }));
  $("#new-sheet")?.addEventListener("click",async()=>{
    if(confirm("Reiniciar a ficha? Isso apagará os dados atuais deste personagem.")){
      if(isGM()) roomData[selectedId].sheet=freshSheet(); else sheet=freshSheet();
      await persist();render();
    }
  });
  $("#save-now")?.addEventListener("click",persist);
}
function $$(s){return [...document.querySelectorAll(s)];}

async function start(){
  await OBR.onReady(async()=>{
    currentUser=OBR.player.id;
    role=await OBR.player.getRole();
    $("#role-pill").textContent=role==="GM"?"MESTRE":"JOGADOR";
    isReady=true;
    await loadRoomData();
    if(isGM()){
      const entries=Object.keys(roomData);
      selectedId=entries[0]||null;
    }else{
      if(!roomData[currentUser]) roomData[currentUser]={ownerId:currentUser,ownerName:"",sheet:freshSheet(),updatedAt:Date.now()};
      sheet=roomData[currentUser].sheet||freshSheet();
      roomData[currentUser].sheet=sheet;
      await saveRoomData();
    }
    render();
    OBR.scene.onMetadataChange(async meta=>{
      roomData=meta[KEY]&&typeof meta[KEY]==="object"?meta[KEY]:{};
      if(!isGM()) sheet=roomData[currentUser]?.sheet||sheet;
      render();
    });
    OBR.party.onChange(async players=>{
      if(isGM()){await loadRoomData();render();}
    });
  });
}
start().catch(err=>{
  $("#main").innerHTML=`<section class="panel error"><h2>Não foi possível iniciar</h2><p>${esc(err?.message||err)}</p><p>Abra esta extensão dentro de uma sala do Owlbear Rodeo.</p></section>`;
});
