/* The UI reads published JSON only. Character ownership is a browser preference. */
const SELECTION_KEY = "guildbase.characters.v1";
const ENGLISH_PROFESSIONS = {129:"First Aid",164:"Blacksmithing",165:"Leatherworking",171:"Alchemy",182:"Herbalism",185:"Cooking",186:"Mining",197:"Tailoring",202:"Engineering",333:"Enchanting",356:"Fishing",393:"Skinning"};
const LEGACY_NAMES={"Primo Soccorso":129,Forgiatura:164,Conciatura:165,Alchimia:171,Erbalismo:182,Cucina:185,Estrazione:186,Sartoria:197,Ingegneria:202,Incantamento:333,Pesca:356,Scuoiatura:393};
const ENGLISH_CLASSES={1:"Warrior",2:"Paladin",3:"Hunter",4:"Rogue",5:"Priest",7:"Shaman",8:"Mage",9:"Warlock",11:"Druid"};
function professionName(p){return ENGLISH_PROFESSIONS[p.id||LEGACY_NAMES[p.name]]||p.name||"Professione";}
const state = { data:null, mapping:{version:1,players:[]}, mappingError:false, selection:null, editorOpen:false, query:"", route:"home", storageError:false };
const $ = (selector) => document.querySelector(selector);
const numeric = (value) => typeof value === "number" && Number.isFinite(value);
const node = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
};
function romeDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
  return ["year","month","day"].map(type=>parts.find(p=>p.type===type).value).join("-");
}
function formatDate(value) {
  if (!value || Number.isNaN(Date.parse(value))) return "data non disponibile";
  return new Intl.DateTimeFormat("it-IT",{timeZone:"Europe/Rome",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(value));
}
function nameOrder(a,b) { return a.name.localeCompare(b.name,"en") || String(a.id).localeCompare(String(b.id),"en"); }
function gainEvents(data) {
  const seen = new Set();
  return (data.events || []).filter(event=>{
    if (!(event.kind === "level" || event.kind?.startsWith("profession:")) || !numeric(event.before) || !numeric(event.after) || event.after <= event.before || !romeDay(event.observed_at)) return false;
    const key=event.id || JSON.stringify([event.member_id,event.kind,event.before,event.after,event.observed_at]);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).sort((a,b)=>b.observed_at.localeCompare(a.observed_at) || String(a.id).localeCompare(String(b.id)));
}
function todayChanges(data,now=new Date()) { return gainEvents(data).filter(event=>romeDay(event.observed_at)===romeDay(now)); }
function readSelection(storage) {
  try {
    const raw=(storage ?? window.localStorage).getItem(SELECTION_KEY);
    if (!raw) return {ids:[],dismissed:false};
    const value=JSON.parse(raw);
    if (![1,2].includes(value?.version) || !Array.isArray(value.ids) || !value.ids.every(id=>typeof id==="string" || (Number.isSafeInteger(id) && id>=0))) throw Error("Invalid preference");
    const result={ids:[...new Set(value.ids.map(String))],dismissed:value.dismissed===true};
    if (value.mainId!=null && result.ids.includes(String(value.mainId))) result.mainId=String(value.mainId);
    return result;
  } catch (_) { return {ids:[],dismissed:false}; }
}
function saveSelection(value,storage) {
  try { (storage ?? window.localStorage).setItem(SELECTION_KEY,JSON.stringify({...value,version:2})); return true; }
  catch (_) { return false; }
}
function personalMembers(data,ids) { return (data.members||[]).filter(m=>ids.includes(String(m.id))).sort((a,b)=>b.level-a.level || nameOrder(a,b)); }
function personalMain(data,selection) {
  const selected=personalMembers(data,selection.ids);
  return selected.find(m=>String(m.id)===selection.mainId) || selected[0] || null;
}
function professionGroups(data) {
  const groups=new Map();
  for (const member of data.members||[]) for (const p of [...(member.primary_professions||[]),...(member.secondary_professions||[])]) {
    const key=String(p.id ?? LEGACY_NAMES[p.name] ?? p.name);
    if (!groups.has(key)) groups.set(key,{id:key,name:professionName(p),people:new Map()});
    const item={...p,id:String(member.id),name:member.name,observed_at:p.observed_at||member.freshness?.professions};
    const old=groups.get(key).people.get(item.id);
    if (!old || (!numeric(old.current)&&numeric(item.current)) || item.current>old.current) groups.get(key).people.set(item.id,item);
  }
  return [...groups.values()].map(group=>{
    const people=[...group.people.values()].sort((a,b)=>(numeric(b.current)?b.current:-Infinity)-(numeric(a.current)?a.current:-Infinity)||nameOrder(a,b));
    const maximum=people.find(p=>numeric(p.current))?.current;
    return {...group,people,maximum,leaders:people.filter(p=>numeric(p.current)&&p.current===maximum)};
  }).sort((a,b)=>a.name.localeCompare(b.name,"en"));
}
function playerGroups(data,mapping) {
  const assigned=new Set(); const groups=[];
  for (const player of mapping.players || []) {
    const ids=(player.character_ids||[]).map(String).filter(id=>!assigned.has(id));
    ids.forEach(id=>assigned.add(id));
    const members=(data.members||[]).filter(m=>ids.includes(String(m.id))).sort((a,b)=>b.level-a.level||nameOrder(a,b));
    groups.push({...player,members,main:members.find(m=>String(m.id)===String(player.main_character_id))||null});
  }
  return {groups,unmapped:(data.members||[]).filter(m=>!assigned.has(String(m.id))).sort((a,b)=>b.level-a.level||nameOrder(a,b))};
}
function score(p) { return numeric(p.current) ? `${p.current}${numeric(p.max)?`/${p.max}`:""}` : "dato non disponibile"; }
function freshLabel(value) {
  if (!value) return "Osservazione non disponibile";
  const stale=Date.parse(value)<Date.parse(state.data.last_success_at) || Date.now()-Date.parse(value)>6*3600000;
  return `${stale?"Dato non aggiornato · ":"Osservato il "}${formatDate(value)}`;
}
function action(text,handler,primary=false) {
  const button=node("button",`button ${primary?"primary":"quiet"}`,text); button.type="button"; button.addEventListener("click",handler); return button;
}
function empty(text,button) {
  const box=node("div","empty-state"); box.append(node("p",null,text)); if (button) box.append(button); return box;
}
function availability(member) {
  if ((member.details_eligible ?? member.level>=10)===false) return "Dettagli disponibili dal livello 10";
  if (!member.freshness?.professions && !member.freshness?.equipment) return "Dettagli temporaneamente non disponibili";
  return null;
}
function skillList(professions,known) {
  const list=node("div","skill-list");
  if (!professions?.length) { list.append(node("span","muted",known?"Nessuna professione rilevata":"Punteggi non disponibili")); return list; }
  for (const p of professions) { const chip=node("span","skill",professionName(p));chip.append(node("strong",null,score(p)));list.append(chip); }
  return list;
}
function characterCard(member,label="",featured=false) {
  const card=node("article",`character-card${featured?" featured":""}`);card.dataset.memberId=String(member.id);
  card.style.setProperty("--class-color",member.class?.color||"#b8dd72");
  const top=node("div","character-top"),identity=node("div","identity");
  if(label) identity.append(node("span","card-label",label));
  identity.append(node("h3","character-name",member.name),node("p","class-name",ENGLISH_CLASSES[member.class?.id]||member.class?.name||"Classe non disponibile"));
  const level=node("div","level");level.append(node("small",null,"Livello"),document.createTextNode(String(member.level??"—")));top.append(identity,level);
  card.append(top,skillList(member.primary_professions,!!member.freshness?.professions));
  const notice=availability(member);if(notice)card.append(node("p","availability",notice));
  const button=action(`Dettagli di ${member.name}`,()=>openCharacter(member));button.dataset.characterId=String(member.id);card.append(button);
  return card;
}
function openCharacter(member) {
  const content=$("#dialog-content");content.replaceChildren();
  const title=node("h2",null,member.name);title.id="dialog-title";content.append(title,node("p","muted",`${ENGLISH_CLASSES[member.class?.id]||member.class?.name||"Classe non disponibile"} · livello ${member.level}`));
  const notice=availability(member);if(notice)content.append(node("p","availability",notice));
  for(const [key,title] of [["primary_professions","Professioni primarie"],["secondary_professions","Professioni secondarie"]]) {
    const section=node("section","detail-section");section.append(node("h3",null,title),skillList(member[key],!!member.freshness?.professions),node("small","freshness",freshLabel(member.freshness?.professions)));content.append(section);
  }
  const gear=node("section","detail-section");gear.append(node("h3",null,"Equipaggiamento"));
  if(member.equipment?.length) {
    const list=node("ul","equipment-list");
    const slots={HEAD:"Head",NECK:"Neck",SHOULDER:"Shoulder",CHEST:"Chest",BACK:"Back",WRIST:"Wrist",HANDS:"Hands",WAIST:"Waist",LEGS:"Legs",FEET:"Feet",MAIN_HAND:"Main Hand",OFF_HAND:"Off Hand",RANGED:"Ranged",SHIRT:"Shirt",TABARD:"Tabard",FINGER_1:"Finger 1",FINGER_2:"Finger 2",TRINKET_1:"Trinket 1",TRINKET_2:"Trinket 2"};
    for(const item of member.equipment) {const row=node("li",null,item.name||`Item #${item.item_id}`);row.append(node("small",null,`${slots[item.slot]||item.slot} · ID ${item.item_id}`));list.append(row);}gear.append(list);
  } else gear.append(node("p","muted",Array.isArray(member.equipment)&&member.freshness?.equipment?"Nessun oggetto equipaggiato rilevato.":"Equipaggiamento non disponibile dalla fonte."));
  gear.append(node("small","freshness",freshLabel(member.freshness?.equipment)));content.append(gear);
  const progress=node("section","detail-section");progress.append(node("h3",null,"Progressi osservati · ultimi 7 giorni"));
  renderFeed(progress,gainEvents(state.data).filter(e=>String(e.member_id)===String(member.id)),"Nessun incremento osservato nel periodo.",false);content.append(progress);
  $("#character-dialog").showModal();
}
function renderFeed(target,events,emptyText,replace=true) {
  if(replace)target.replaceChildren();
  if(!events.length){target.append(empty(emptyText));return;}
  const list=node("div","feed");let day=null;
  for(const event of events){
    const eventDay=romeDay(event.observed_at);
    if(eventDay!==day){list.append(node("h3","feed-day",new Intl.DateTimeFormat("it-IT",{timeZone:"Europe/Rome",weekday:"long",day:"numeric",month:"long"}).format(new Date(event.observed_at))));day=eventDay;}
    const row=node("article","feed-item"),body=node("div");
    row.append(node("span","event-icon",event.kind==="level"?"✦":"⚒"));
    const description=node("p");description.append(node("strong",null,event.member_name||"Personaggio"),document.createTextNode(` · ${event.kind==="level"?"Livello":professionName({id:event.detail?.profession_id,name:event.detail?.profession})} `),node("span","change-score",`${event.before} → ${event.after}`));
    body.append(description,node("small",null,event.detail?.observed_since?`Variazione osservata tra ${formatDate(event.detail.observed_since)} e ${formatDate(event.observed_at)}`:`Variazione tra scansioni, osservata il ${formatDate(event.observed_at)}`));row.append(body);list.append(row);
  }target.append(list);
}
function renderHome() {
  const data=state.data, selected=personalMembers(data,state.selection.ids),main=personalMain(data,state.selection);
  $("#onboarding").hidden=state.selection.dismissed||state.selection.ids.length>0;
  $("#home-main").replaceChildren(main?characterCard(main,"Il tuo principale",true):empty(state.selection.ids.length?"I personaggi selezionati non sono nel roster attuale.":"Il tuo personaggio principale ti aspetta qui.",action("Scegli i miei personaggi",()=>openEditor(),true)));
  const personalEvents=todayChanges(data).filter(e=>state.selection.ids.includes(String(e.member_id)));
  const message=!selected.length?"Seleziona i tuoi personaggi per vedere i loro progressi di oggi.":!data.history?.has_comparison?"Storico insufficiente: la prima osservazione stabilisce il punto di partenza.":"Nessun incremento osservato oggi per i tuoi personaggi.";
  renderFeed($("#today-feed"),personalEvents,message);
}
function renderPersonal() {
  const target=$("#selected-characters");target.replaceChildren();
  const selected=personalMembers(state.data,state.selection.ids),main=personalMain(state.data,state.selection);
  if(main){target.append(characterCard(main,"Principale",true));for(const member of selected.filter(m=>m!==main))target.append(characterCard(member,"Alt selezionato"));}
  else target.append(empty("Nessun personaggio selezionato nel roster. Usa il pulsante qui sotto per scegliere."));
  $("#edit-selection").textContent=selected.length?"Modifica selezione e principale":"Scegli i personaggi";
  $("#preference-status").textContent=state.storageError?"Il browser non consente il salvataggio. La selezione funziona per questa visita.":selected.length<state.selection.ids.length?"Alcuni personaggi salvati non sono più nel roster; puoi aggiornare la selezione.":"Selezione salvata soltanto in questo browser.";
  $("#selection-form").hidden=!state.editorOpen;
}
function updateMainOptions(preferred) {
  const ids=[...document.querySelectorAll('#selection-options input:checked')].map(input=>input.value);
  const members=personalMembers(state.data,ids),select=$("#main-choice");
  const keep=preferred||(state.draftMainTouched?select.value:undefined);select.replaceChildren();
  if(!members.length){const option=node("option",null,"Seleziona prima i personaggi");option.value="";select.append(option);select.disabled=true;return;}
  select.disabled=false;
  for(const member of members){const option=node("option",null,`${member.name} · livello ${member.level}`);option.value=String(member.id);select.append(option);}
  select.value=members.some(m=>String(m.id)===keep)?keep:String(members[0].id);
}
function openEditor() {
  state.editorOpen=true;state.draftMainTouched=!!state.selection.mainId;navigate("characters");
  const options=$("#selection-options");options.replaceChildren();
  for(const member of [...state.data.members].sort(nameOrder)) {
    const label=node("label"),input=node("input");input.type="checkbox";input.value=String(member.id);input.name="characters";input.checked=state.selection.ids.includes(input.value);
    input.addEventListener("change",()=>updateMainOptions());label.append(input,node("span",null,`${member.name} · livello ${member.level}`));options.append(label);
  }
  updateMainOptions(state.selection.mainId);renderPersonal();options.querySelector("input")?.focus();
}
function renderGuild() {
  const target=$("#player-groups");target.replaceChildren();
  const grouping=playerGroups(state.data,state.mapping),query=state.query.toLocaleLowerCase("it");
  $("#mapping-status").textContent=state.mappingError?"La configurazione condivisa non è disponibile. Tutti i personaggi restano consultabili qui.":`${state.data.member_count} personaggi · ${grouping.groups.length} gruppi configurati. Le associazioni sono condivise e indipendenti dalla tua selezione.`;
  const matches=m=>!query||m.name.toLocaleLowerCase("it").includes(query);
  for(const group of grouping.groups) {
    const members=group.nickname.toLocaleLowerCase("it").includes(query)?group.members:group.members.filter(matches);
    if(query&&!members.length)continue;
    const section=node("section","player-group"),heading=node("div","player-heading");heading.append(node("h2",null,group.nickname),node("span","badge",`${group.members.length} personaggi`));section.append(heading);
    if(group.main&&members.includes(group.main))section.append(characterCard(group.main,"Principale condiviso"));
    if(!group.main)section.append(node("p","muted","Il principale configurato non è presente nel roster attuale."));
    const alts=members.filter(m=>m!==group.main);
    if(alts.length){const details=node("details","alts"),cards=node("div","card-grid");details.append(node("summary",null,`Altri personaggi di ${group.nickname} (${alts.length})`));alts.forEach(m=>cards.append(characterCard(m,"Alt condiviso")));details.append(cards);section.append(details);}target.append(section);
  }
  const unmapped=grouping.unmapped.filter(matches);
  const section=node("section","player-group");const title=node("div","player-heading");title.append(node("h2",null,"Personaggi da associare"),node("span","badge",String(unmapped.length)));section.append(title);
  if(unmapped.length){const cards=node("div","card-grid");unmapped.forEach(m=>cards.append(characterCard(m)));section.append(cards);}else section.append(empty(query?"Nessun personaggio non associato corrisponde alla ricerca.":"Tutti i personaggi sono associati a un gruppo condiviso."));target.append(section);
}
function renderProfessions() {
  const target=$("#profession-list");target.replaceChildren();
  const unknown=state.data.members.filter(m=>!m.freshness?.professions).length;
  $("#profession-coverage").textContent=`Tutta la gilda · ${unknown} personaggi con dati non disponibili, distinti da chi non ha professioni rilevate.`;
  for(const group of professionGroups(state.data)) {
    const card=node("details","profession-card"),summary=node("summary"),title=node("span","profession-name",group.name);
    const leader=node("span","profession-lead",group.leaders.length?`${group.maximum} punti · ${group.leaders.map(p=>p.name).join(", ")}`:"Punteggio non disponibile");summary.append(title,leader);card.append(summary);
    const list=node("ol");for(const person of group.people){const row=node("li",null,`${person.name} · ${score(person)}`);row.append(node("small","freshness",freshLabel(person.observed_at)));list.append(row);}card.append(list);target.append(card);
  }if(!target.children.length)target.append(empty("Non sono ancora disponibili dati sulle professioni."));
}
function route() {
  const requested=location.hash.slice(1),known=["home","characters","news","guild","professions"];
  const view=known.includes(requested)?requested:"home";state.route=view;
  for(const id of known)$("#view-"+id).hidden=id!==view;
  for(const link of document.querySelectorAll('[data-route]')){if(link.dataset.route===view)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");}
  if(view==="home"&&state.data)renderHome();
  if(view==="characters"&&state.data)renderPersonal();
  if(view==="guild"&&state.data)renderGuild();
  $("#content").focus({preventScroll:true});window.scrollTo(0,0);
}
function navigate(view) {
  if(location.hash!==`#${view}`)history.pushState(null,"",`#${view}`);
  route();
}
async function start() {
  try {
    const response=await fetch("data/site.json",{cache:"no-store"});if(!response.ok)throw Error("Dati non disponibili");
    const data=await response.json();if(!Array.isArray(data.members)||!Array.isArray(data.events))throw Error("Formato dati non disponibile");state.data=data;
    try {const response=await fetch("data/players.json",{cache:"no-store"});if(!response.ok)throw Error();const mapping=await response.json();if(mapping.version!==1||!Array.isArray(mapping.players)||mapping.players.some(p=>typeof p.nickname!=="string"||!Array.isArray(p.character_ids)))throw Error();state.mapping=mapping;}catch(_){state.mappingError=true;}
    state.selection=readSelection();
    $("#roster-count").textContent=`${data.members.length} personaggi`;
    $("#refresh-date").textContent=`Aggiornato il ${formatDate(data.last_success_at)}`;
    const status=$("#source-status");status.dataset.status=data.scan?.status||"error";
    status.textContent=data.scan?.status==="ok"?"Roster aggiornato. Tutti i dati disponibili sono stati verificati.":data.scan?.status==="partial"?"Roster aggiornato · alcuni dettagli non sono disponibili. Gli ultimi valori validi sono conservati.":data.scan?.message||"Mostriamo gli ultimi dati disponibili.";
    renderHome();renderPersonal();renderGuild();renderProfessions();
    renderFeed($("#guild-feed"),gainEvents(data),data.history?.has_comparison?"Nessun incremento osservato negli ultimi sette giorni.":"Storico insufficiente: la prima osservazione stabilisce il punto di partenza.");
    route();
  } catch(_){$("#source-status").dataset.status="error";$("#source-status").textContent="Impossibile caricare i dati. Ricarica la pagina tra poco.";}
}
if(typeof document!=="undefined") {
  window.addEventListener("hashchange",route);
  window.addEventListener("popstate",route);
  for(const link of document.querySelectorAll('[data-route],.brand a'))link.addEventListener("click",event=>{
    event.preventDefault();navigate(link.dataset.route||"home");
  });
  $("#edit-selection").addEventListener("click",()=>{if(state.data)openEditor();});
  $("#cancel-selection").addEventListener("click",()=>{state.editorOpen=false;renderPersonal();$("#edit-selection").focus();});
  $("#main-choice").addEventListener("change",()=>{state.draftMainTouched=true;});
  $("#selection-form").addEventListener("submit",event=>{
    event.preventDefault();const ids=[...document.querySelectorAll('#selection-options input:checked')].map(input=>input.value);
    state.selection={ids,mainId:$("#main-choice").value||undefined,dismissed:true};state.storageError=!saveSelection(state.selection);state.editorOpen=false;renderPersonal();renderHome();$("#edit-selection").focus();
  });
  $("#dismiss-onboarding").addEventListener("click",()=>{if(!state.selection)return;state.selection.dismissed=true;state.storageError=!saveSelection(state.selection);renderHome();renderPersonal();});
  $("#onboarding a").addEventListener("click",event=>{event.preventDefault();if(state.data)openEditor();});
  $("#guild-search").addEventListener("input",event=>{state.query=event.target.value;if(state.data)renderGuild();});
  setInterval(()=>{if(state.data)renderHome();},60000);
  start();
}
if(typeof module!=="undefined")module.exports={romeDay,todayChanges,readSelection,saveSelection,personalMembers,personalMain,professionGroups,playerGroups,gainEvents};
