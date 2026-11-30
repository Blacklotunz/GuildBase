const { test } = require('node:test');
const assert = require('node:assert/strict');
const { romeDay, todayChanges, readSelection, saveSelection, personalMembers, professionGroups } = require('../web/app.js');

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
