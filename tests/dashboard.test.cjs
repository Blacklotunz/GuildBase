const { test } = require('node:test');
const assert = require('node:assert/strict');
const { romeDay, todayChanges, readSelection, saveSelection, personalMembers, professionGroups, filterCraftables, craftableTooltipStats } = require('../web/app.js');
const { personalMain, playerGroups, gainEvents } = require('../web/app.js');
const { recommendedDungeons } = require('../web/app.js');
test('dungeon recommendations use explicit main and verified Forever ranges only',()=>{
 const catalog={dungeons:[{id:'verified',recommended_min:24,recommended_max:29},{id:'unknown',recommended_min:null,recommended_max:null}]};
 assert.deepEqual(recommendedDungeons(catalog,{level:26}).map(d=>d.id),['verified']);
 assert.deepEqual(recommendedDungeons(catalog,{level:30}),[]);
 assert.deepEqual(recommendedDungeons(catalog,null),[]);
});

test('explicit main overrides suggestion and legacy numeric IDs migrate', () => {
  const data={members:[{id:'1',name:'Ada',level:30},{id:'2',name:'Zed',level:10}]};
  assert.equal(personalMain(data,{ids:['1','2'],mainId:'2'}).id,'2');
  assert.equal(personalMain(data,{ids:['1','2'],mainId:'missing'}).id,'1');
  const storage={getItem:()=>JSON.stringify({version:1,ids:[1,'2'],dismissed:true})};
  assert.deepEqual(readSelection(storage),{ids:['1','2'],dismissed:true});
});

test('shared mappings are separate, with designated main and unmapped characters', () => {
  const data={members:[{id:'1',name:'Ada',level:30},{id:'2',name:'Zed',level:10},{id:'3',name:'Other',level:1}]};
  const result=playerGroups(data,{players:[{id:'p',nickname:'Test',character_ids:['1','2'],main_character_id:'2'}]});
  assert.equal(result.groups[0].main.id,'2');
  assert.deepEqual(result.unmapped.map(m=>m.id),['3']);
  assert.equal(playerGroups(data,{players:[]}).unmapped.length,3);
});

test('guild feed keeps prior days and removes repeated event IDs', () => {
  const event={id:'a',kind:'level',before:10,after:11,member_id:'1',observed_at:'2026-11-29T10:00:00Z'};
  assert.equal(gainEvents({events:[event,{...event}]}).length,1);
  assert.equal(todayChanges({events:[event]},new Date('2026-11-30T10:00:00Z')).length,0);
});

test('Rome calendar respects midnight and both DST boundaries', () => {
  assert.equal(romeDay('2026-11-30T23:05:00Z'), '2026-12-01');
  assert.equal(romeDay('2026-07-01T22:05:00Z'), '2026-07-02');
  assert.equal(romeDay('2026-03-29T00:59:00Z'), '2026-03-29');
  assert.equal(romeDay('2026-03-29T01:01:00Z'), '2026-03-29');
  assert.equal(romeDay('2026-10-25T00:30:00Z'), romeDay('2026-10-25T01:30:00Z'));
});

test('daily feed uses observation day, includes cross-midnight deltas, excludes non-gains', () => {
  const event = {kind:'profession:164', before:92, after:100, observed_at:'2026-11-30T23:05:00Z', detail:{observed_since:'2026-11-30T20:00:00Z'}};
  const data = {events:[event, {...event,kind:'equipment:HEAD'}, {...event,after:90}, {...event,before:null}]};
  assert.deepEqual(todayChanges(data,new Date('2026-12-01T08:00:00Z')),[event]);
  assert.deepEqual(todayChanges(data,new Date('2026-11-30T12:00:00Z')),[]);
});

test('selection persists, dismisses, edits, and tolerates malformed or blocked storage', () => {
  let raw=null; const storage={getItem:()=>raw,setItem:(_,value)=>{raw=value;}};
  assert.equal(readSelection(storage).dismissed,false);
  assert.equal(saveSelection({ids:['1','2'],dismissed:true},storage),true);
  assert.deepEqual(readSelection(storage),{ids:['1','2'],dismissed:true});
  saveSelection({ids:[],dismissed:true},storage);
  assert.deepEqual(readSelection(storage),{ids:[],dismissed:true});
  raw='{'; assert.deepEqual(readSelection(storage),{ids:[],dismissed:false});
  raw='{"version":1,"ids":[null]}'; assert.deepEqual(readSelection(storage).ids,[]);
  const blocked={getItem(){throw Error();},setItem(){throw Error();}};
  assert.deepEqual(readSelection(blocked).ids,[]);
  assert.equal(saveSelection({ids:['1']},blocked),false);
});

test('personal main character chooses level, name, then ID; missing IDs ignored', () => {
  const members=[{id:'2',name:'Zed',level:25},{id:'3',name:'Ada',level:26},{id:'1',name:'Ada',level:26}];
  assert.deepEqual(personalMembers({members},['1','2','3','missing']).map(m=>m.id),['1','3','2']);
});

test('profession rankings include secondary skills, ties, localized names, unknown and zero', () => {
  const members=[
    {id:'1',name:'Zed',primary_professions:[{id:164,name:'Forgiatura',current:125,max:150}]},
    {id:'2',name:'Ada',primary_professions:[{id:164,name:'Blacksmithing',current:125,max:225}],secondary_professions:[{id:185,name:'Cucina',current:0,max:75}]},
    {id:'3',name:'Unknown',primary_professions:[{id:164,name:'Blacksmithing',current:null,max:null}]},
    {id:'4',name:'Unavailable',primary_professions:[]}
  ];
  const groups=professionGroups({members});
  const smith=groups.find(g=>g.id==='164');
  assert.equal(smith.name,'Blacksmithing');
  assert.deepEqual(smith.leaders.map(m=>m.name),['Ada','Zed']);
  assert.equal(smith.people.at(-1).current,null);
  assert.equal(groups.find(g=>g.id==='185').maximum,0);
  assert.equal(groups.find(g=>g.id==='185').name,'Cooking');
});

test('craftable search and profession filter combine case-insensitively',()=>{
 const crafts=[{name:'Copper Dagger'},{name:'Rough Grinding Stone'}];
 assert.deepEqual(filterCraftables(crafts,'  dagger '),[crafts[0]]);
 assert.deepEqual(filterCraftables([{name:'Plans: Copper Dagger',crafted_item:{name:'Copper Dagger'}}],'dagger'),[{name:'Plans: Copper Dagger',crafted_item:{name:'Copper Dagger'}}]);
 const professions=[{name:'Copper Dagger',profession:'Blacksmithing'},{name:'Copper Dagger',profession:'Engineering'}];
 assert.deepEqual(filterCraftables(professions,'dagger','blacksmithing'),[professions[0]]);
 assert.deepEqual(filterCraftables(professions,'stone','Blacksmithing'),[]);
 assert.deepEqual(filterCraftables([...crafts,{recipe_id:3}],''),[...crafts,{recipe_id:3}]);
 assert.deepEqual(filterCraftables(crafts,'   '),crafts);
 assert.deepEqual(filterCraftables(crafts,'unknown'),[]);
 assert.deepEqual(filterCraftables(null,'dagger'),[]);
});

test('craftable tooltip reports rarity and item stats without profession duplication or invented stats',()=>{
 const item={profession:'Blacksmithing',crafted_item:{id:910,quality:'RARE',item_level:12,armor:8,stats:[{type:{name:'Stamina'},value:3}]}};
 assert.deepEqual(craftableTooltipStats(item),[
  {label:'Rarità',value:'Raro'},
  {label:'ID oggetto',value:'910'},
  {label:'Livello oggetto',value:'12'},
  {label:'Armatura',value:'8'},
  {label:'Stamina',value:'+3'}
 ]);
 assert.deepEqual(craftableTooltipStats({crafted_item:{}}),[]);
});

test('display filtering preserves source roster, history and unknown IDs',()=>{const {displayedData}=require('../web/app.js');const data={members:[{id:1},{id:2}],events:[{member_id:2}]};assert.deepEqual(displayedData(data,['2','999']).members,[{id:1}]);assert.equal(data.members.length,2);assert.equal(displayedData(data,['2']).events,data.events);});

test('XP needs a verified current-level numerator and denominator; missing is never zero',()=>{
 const {reliableXP}=require('../web/app.js');
 for(const experience of [53039,null,{current:0,max:100},{verified:true,current:3,max:100,level:27},{verified:true,current:3,max:0,level:26}])assert.equal(reliableXP({level:26,experience}),null);
 const experience={verified:true,current:0,max:100,level:26};assert.equal(reliableXP({level:26,experience}),experience);
});
test('top-three cutoff is stable for tied scores, including localized professions',()=>{
 const members=['Zed','Ada','Ben','Cal'].map((name,i)=>({name,id:String(i),primary_professions:[{id:164,name:i?'Blacksmithing':'Forgiatura',current:100,max:150}]}));
 assert.deepEqual(professionGroups({members}).at(0).people.slice(0,3).map(p=>p.name),['Ada','Ben','Cal']);
 assert.deepEqual(professionGroups({members:members.reverse()}).at(0).people.slice(0,3).map(p=>p.name),['Ada','Ben','Cal']);
});

test('dungeon filters combine confirmations with inclusive levels and half-open decade bands',()=>{
 const {filterDungeons,completionPeople}=require('../web/app.js');
 const catalog={dungeons:[{id:'span',recommended_min:28,recommended_max:33},{id:'starts',recommended_min:30,recommended_max:40},{id:'unknown',recommended_min:null,recommended_max:null}]};
 const member={id:'a',name:'A',level:28,dungeon_evidence:[{dungeon_id:'span',kind:'boss_statistic',count:10}]};
 assert.deepEqual(filterDungeons(catalog,member,[]).map(d=>d.id),['span']);
 for(const level of [28,33])assert.deepEqual(filterDungeons(catalog,{...member,level},[],{completion:'all',range:'mine'}).map(d=>d.id),level===28?['span']:['span','starts']);
 assert.deepEqual(filterDungeons(catalog,member,[],{completion:'all',range:'20'}).map(d=>d.id),['span']);
 assert.deepEqual(filterDungeons(catalog,member,[],{completion:'all',range:'30'}).map(d=>d.id),['span','starts']);
 const confirmations=[{character_id:'a',dungeon_id:'span'}];assert.deepEqual(filterDungeons(catalog,member,confirmations),[]);
 assert.deepEqual(filterDungeons(catalog,member,confirmations,{completion:'completed',range:'30'}).map(d=>d.id),['span']);
 assert.deepEqual(filterDungeons(catalog,member,[],{completion:'missing',range:'unknown'}).map(d=>d.id),['unknown']);
 assert.equal(filterDungeons(catalog,{...member,level:null},[],{completion:'all',range:'mine'}).length,0);
 assert.equal(filterDungeons(catalog,null,[],{completion:'all',range:'all'}).length,3);
 const people=[member,{id:'b',name:'B',level:60},{id:'c',name:'C',level:null}];
 assert.deepEqual(completionPeople(catalog.dungeons[0],people,[{character_id:'b',dungeon_id:'span'}]).completed.map(m=>m.id),['b']);
 assert.deepEqual(completionPeople(catalog.dungeons[0],people,[{character_id:'b',dungeon_id:'span'}]).missing.map(m=>m.id),['a']);
 assert.equal(completionPeople(catalog.dungeons[2],people,[]).missing.length,0);
});

test('calendar respects Rome DST and keeps grace slots until exact expiry',()=>{
 const {nextRomeMidnight,visibleCalendarSlots}=require('../web/app.js');
 for(const [now,next] of [['2026-03-28T23:00:00Z','2026-03-29T22:00:00Z'],['2026-10-24T22:00:00Z','2026-10-25T23:00:00Z'],['2026-12-01T22:59:59Z','2026-12-01T23:00:00Z']])assert.equal(new Date(nextRomeMidnight(new Date(now))).toISOString(),new Date(next).toISOString());
 const slots=[{slot:'2026-12-01/21:00',starts_at:'2026-12-01T20:00:00Z'},{slot:'2026-12-08/21:00',starts_at:'2026-12-08T20:00:00Z'}];
 assert.deepEqual(visibleCalendarSlots(slots,new Date('2026-12-01T20:59:59.999Z')),slots);
 assert.deepEqual(visibleCalendarSlots(slots,new Date('2026-12-01T21:00:00Z')),slots.slice(1));
 assert.deepEqual(visibleCalendarSlots(slots,new Date('2026-12-01T23:00:00Z')),slots.slice(1));
});

test('verified final encounter inference, missing statistics and persistent manual precedence',()=>{
 const {completionState,filterDungeons,completionPeople}=require('../web/app.js');
 const d={id:'verified',recommended_min:13,recommended_max:18,final_encounters:[{verified:true,statistic_id:12,statistic_name:'Final Boss Kills'}]},m={id:'1',name:'Member',level:60,dungeon_evidence:[{dungeon_id:'verified',kind:'boss_statistic',statistic_id:12,name:'Final Boss Kills',count:3,observed_at:'2026-11-30T00:00:00Z'}]};
 assert.deepEqual(completionState(m,d),{completed:true,provenance:'Boss finale sconfitto',observed_at:'2026-11-30T00:00:00Z',statistic_id:12});
 assert.equal(completionPeople(d,[m],[]).completed.length,1);
 const correction=[{character_id:'1',dungeon_id:'verified'}];
 for(const count of [3,4])assert.equal(completionState({...m,dungeon_evidence:m.dungeon_evidence.map(e=>({...e,count,observed_at:'2026-12-01T00:00:00Z'}))},d,[],correction).completed,false);
 assert.equal(completionState(m,d,[{character_id:'1',dungeon_id:'verified'}]).provenance,'Confermato manualmente');
 assert.equal(completionState({...m,dungeon_evidence:[]},d).completed,null);
 assert.equal(completionState({...m,dungeon_evidence:m.dungeon_evidence.map(e=>({...e,count:0}))},d).completed,false);
 for(const field of [{name:'Wrong boss'},{statistic_id:99},{count:null},{dungeon_id:'other'}])assert.equal(completionState({...m,dungeon_evidence:m.dungeon_evidence.map(e=>({...e,...field}))},d).completed,null);
 assert.equal(completionState(m,{...d,final_encounters:[]}).completed,null);
 const eligible={...m,level:15};assert.equal(filterDungeons({dungeons:[d]},eligible,[]).length,0);assert.equal(filterDungeons({dungeons:[d]},eligible,[],{},correction).length,1);
});


test('guild feed name search and independent type filters compose without changing full history',()=>{
 const {filterGuildEvents}=require('../web/app.js'),events=[{member_name:'Muriz Zone',kind:'level'},{member_name:'Muriz Zone',kind:'profession:186'},{member_name:'Wazza Gana',kind:'profession:164'}];
 assert.equal(filterGuildEvents(events).length,3);assert.deepEqual(filterGuildEvents(events,{query:'  MURIZ ',levels:false}),[events[1]]);
 assert.deepEqual(filterGuildEvents(events,{professions:false}),[events[0]]);assert.equal(filterGuildEvents(events,{levels:false,professions:false}).length,0);
 assert.equal(filterGuildEvents(events,{query:'absent'}).length,0);assert.equal(events.length,3);
});
test('profession summary uses latest valid observation while each stale or unknown value stays honest',()=>{
 const {latestProfessionObservation,professionObservationStatus}=require('../web/app.js'),data={last_success_at:'2026-12-01T12:00:00Z',members:[{primary_professions:[],freshness:{professions:'2026-12-01T12:00:00Z'}},{secondary_professions:[{current:0}],freshness:{professions:'2026-11-30T12:00:00Z'}},{primary_professions:null,freshness:{professions:'invalid'}}]};
 assert.equal(latestProfessionObservation(data),'2026-12-01T12:00:00Z');assert.equal(professionObservationStatus(data.members[1].freshness.professions,data,Date.parse(data.last_success_at)),'Dato non aggiornato');assert.equal(professionObservationStatus(null,data),'Osservazione non disponibile');
 assert.equal(professionObservationStatus(data.last_success_at,data,Date.parse(data.last_success_at)),'');assert.equal(latestProfessionObservation({members:[]}),null);
});
test('coin parts omit zero denominations while unknown and zero remain distinct',()=>{
 const {copperParts}=require('../web/app.js');assert.deepEqual(copperParts(10000),[{name:'gold',amount:1}]);assert.deepEqual(copperParts(282),[{name:'silver',amount:2},{name:'copper',amount:82}]);assert.deepEqual(copperParts(0),[{name:'copper',amount:0}]);assert.deepEqual(copperParts(null),[]);assert.deepEqual(copperParts(-1),[]);
});


test('auction deadline covers a stalled response/body and permits the next attempt',async()=>{
 const {requestWithinDeadline}=require('../web/app.js'),controller=new AbortController();let finish;
 await assert.rejects(requestWithinDeadline(()=>new Promise(r=>finish=r),15,controller),/Tempo di attesa esaurito/);assert.equal(controller.signal.aborted,true);
 finish('late stale response');assert.equal(await requestWithinDeadline(()=>Promise.resolve('next result'),100),'next result');
 const newer=new AbortController(),old=requestWithinDeadline(()=>new Promise(()=>{}),100,newer);newer.abort();await assert.rejects(old,/interrotta/);
});
test('retaining a valid auction quote never advances its source timestamp or invents a price',()=>{
 const {retainedAuctionQuotes}=require('../web/app.js'),items=[{id:17056,name:'Light Feather',copper:282,quantity:4,observed_at:'2026-12-01T10:00:00Z'},{id:7067,copper:null,observed_at:null}];const retained=retainedAuctionQuotes(items,'Light');assert.equal(retained[0].copper,282);assert.equal(retained[0].observed_at,items[0].observed_at);assert.equal(retained[0].stale,true);assert.equal(retained[1].copper,null);assert.equal(retained[1].observed_at,null);assert.equal(items[0].stale,undefined);
});
