import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handle,cleanup} from '../backend/worker.mjs';
import {localDB} from '../backend/local-db.mjs';
import {agendaSlots,romeStart} from '../backend/calendar.mjs';
const NOW=new Date('2026-11-30T16:00:00Z');
async function setup(){
 const env={DB:localDB(),LEGACY_AUTH_ENABLED:'true',ORGANIZER_KEY:'fixture-organizer-key-not-for-production-000',ALLOWED_ORIGINS:'http://127.0.0.1:8080',TEST_ROSTER:{members:Array.from({length:8},(_,i)=>({id:String(i)})).concat({id:'alt0'})},TEST_CATALOG:{dungeons:[{id:'a',party_size:5},{id:'b',party_size:5}]}};
 async function call(path,credential,body,now=NOW){const response=await handle(new Request('http://api.local'+path,{method:body?'POST':'GET',headers:{'Origin':'http://127.0.0.1:8080',...(credential?{Authorization:'Bearer '+credential}:{}),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env,now);return {status:response.status,data:await response.json()};}
 const users=[];for(let i=0;i<8;i++){const r=await call('/admin/participants',env.ORGANIZER_KEY,{nickname:'Fixture '+i,character_ids:i===0?['0','alt0']:[String(i)]});assert.equal(r.status,201);users.push(r.data);}
 const slot=agendaSlots(NOW)[0].slot;
 const cmd=body=>({request_id:crypto.randomUUID(),...body});
 const propose=(i=0,extra={})=>call('/propose',users[i].credential,cmd({slot,dungeon_id:'a',...extra}));
 const reserve=(i,role,extra={})=>call('/reserve',users[i].credential,cmd({slot,character_id:String(i),role,revision:1,...extra}));
 return {env,call,users,slot,cmd,propose,reserve};
}
test('Rome slots cover seven local dates, correct weekdays and DST offsets',()=>{
 assert.equal(romeStart('2026-03-28',21),'2026-03-28T20:00:00.000Z');
 assert.equal(romeStart('2026-03-29',21),'2026-03-29T19:00:00.000Z');
 assert.equal(romeStart('2026-10-24',23),'2026-10-24T21:00:00.000Z');
 assert.equal(romeStart('2026-10-25',23),'2026-10-25T22:00:00.000Z');
 const slots=agendaSlots(NOW);assert.equal(slots.length,8);
 assert.equal(slots.every(s=>['21:00','23:00'].some(t=>s.slot.endsWith(t))),true);
 assert.equal(new Set(slots.map(s=>s.slot)).size,8);
 assert.equal(slots.every(s=>s.slot.slice(0,10)>='2026-11-30'&&s.slot.slice(0,10)<='2026-12-06'),true);
 assert.equal(agendaSlots(new Date('2026-12-01T20:00:00Z')).some(s=>s.slot==='2026-12-01/21:00'),false);
 assert.equal(agendaSlots(new Date('2026-03-28T23:01:00Z'))[0].starts_at,'2026-03-29T19:00:00.000Z');
 assert.equal(agendaSlots(new Date('2026-10-24T22:01:00Z'))[0].starts_at,'2026-10-25T20:00:00.000Z');
});

test('a retained booking enters the seven-date window after Rome midnight without recreation',async()=>{
 const s=await setup();try{
  const slot='2026-12-08/21:00',at=new Date('2026-12-02T12:00:00Z');
  assert.equal((await s.call('/propose',s.users[0].credential,s.cmd({slot,dungeon_id:'a',character_id:'0',role:'tank'}),at)).status,200);
  const before=(await s.call('/agenda',null,null,new Date('2026-12-01T22:59:59Z'))).data;
  assert.equal(before.slots.some(s=>s.slot===slot),false);assert.equal(before.groups.find(g=>g.slot===slot).participants.length,1);
  const after=(await s.call('/agenda',null,null,new Date('2026-12-01T23:00:00Z'))).data;
  assert.equal(after.slots.some(s=>s.slot===slot),true);assert.equal(after.groups.find(g=>g.slot===slot).participants.length,1);
 }finally{s.env.DB.close()}
});
test('two competing proposals create only one group and atomic optional reservation',async()=>{
 const s=await setup();try{const results=await Promise.all([s.propose(0,{character_id:'0',role:'tank'}),s.propose(1,{character_id:'1',role:'tank'})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);const snapshot=await s.call('/agenda');assert.equal(snapshot.data.groups.length,1);assert.equal(snapshot.data.groups[0].participants.length,1);}finally{s.env.DB.close()}
});
test('two participants competing for last DPS place cannot overbook',async()=>{
 const s=await setup();try{await s.propose();await s.reserve(0,'dps');await s.reserve(1,'dps');const results=await Promise.all([s.reserve(2,'dps'),s.reserve(3,'dps')]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);const group=(await s.call('/agenda')).data.groups[0];assert.equal(group.participants.length,3);assert.equal(group.participants.every(p=>p.role==='dps'),true);}finally{s.env.DB.close()}
});
test('simultaneous duplicate submission is idempotent, including across devices',async()=>{
 const s=await setup();try{await s.propose();const body=s.cmd({slot:s.slot,character_id:'0',role:'tank',revision:1});const results=await Promise.all([s.call('/reserve',s.users[0].credential,body),s.call('/reserve',s.users[0].credential,body)]);assert.equal(results.every(r=>r.status===200),true);assert.equal((await s.call('/agenda')).data.groups[0].participants.length,1);assert.equal((await s.call('/reserve',s.users[0].credential,{...body,role:'dps'})).status,409);assert.equal((await s.call('/me',s.users[0].credential)).data.id,s.users[0].id);}finally{s.env.DB.close()}
});
test('one participant cannot occupy multiple places through alts; role change is atomic',async()=>{
 const s=await setup();try{await s.propose();await s.reserve(0,'tank');await s.reserve(1,'healer');const failed=await s.reserve(0,'healer',{character_id:'alt0'});assert.equal(failed.status,409);let group=(await s.call('/agenda')).data.groups[0];assert.equal(group.participants.find(p=>p.participant_id===s.users[0].id).role,'tank');assert.equal((await s.reserve(0,'dps',{character_id:'alt0'})).status,200);group=(await s.call('/agenda')).data.groups[0];assert.equal(group.participants.length,2);assert.equal(group.participants.find(p=>p.participant_id===s.users[0].id).character_id,'alt0');assert.equal((await s.call('/leave',s.users[0].credential,s.cmd({slot:s.slot}))).status,200);assert.equal((await s.call('/agenda')).data.groups[0].participants.length,1);}finally{s.env.DB.close()}
});
test('dungeon change invalidates confirmations and stale client revisions cannot join',async()=>{
 const s=await setup();try{await s.propose();await s.reserve(1,'healer');const changed=await s.call('/change-dungeon',s.users[0].credential,s.cmd({slot:s.slot,dungeon_id:'b',revision:1}));assert.equal(changed.status,200);const group=changed.data.groups[0];assert.equal(group.revision,2);assert.equal(group.participants[0].confirmed_revision,1);assert.equal((await s.reserve(2,'dps')).status,409);assert.equal((await s.reserve(1,'healer',{revision:2})).status,200);assert.equal((await s.call('/agenda')).data.groups[0].participants[0].confirmed_revision,2);}finally{s.env.DB.close()}
});
test('only creator cancels; cancelled slot can be proposed again',async()=>{
 const s=await setup();try{await s.propose();await s.reserve(1,'healer');assert.equal((await s.call('/cancel',s.users[1].credential,s.cmd({slot:s.slot,revision:1}))).status,409);assert.equal((await s.call('/cancel',s.users[0].credential,s.cmd({slot:s.slot,revision:1}))).status,200);assert.equal((await s.call('/agenda')).data.groups[0].participants.length,0);assert.equal((await s.propose(2)).status,200);assert.equal((await s.call('/agenda')).data.groups[0].creator_id,s.users[2].id);}finally{s.env.DB.close()}
});
test('past events are read-only and expired records are actually deleted',async()=>{
 const s=await setup();try{await s.propose();const later=new Date('2026-12-02T12:00:00Z');assert.equal((await s.call('/reserve',s.users[1].credential,s.cmd({slot:s.slot,character_id:'1',role:'healer',revision:1}),later)).status,409);assert.equal((await s.call('/agenda',null,null,later)).data.groups.length,1);await cleanup(s.env,new Date('2027-01-03T00:00:00Z'));assert.equal((await s.env.DB.prepare('SELECT COUNT(*) n FROM groups').first()).n,0);}finally{s.env.DB.close()}
});
test('manual completion confirmations are shared and correctable, never automatic',async()=>{
 const s=await setup();try{const body=s.cmd({character_id:'0',dungeon_id:'a',completed:true});assert.equal((await s.call('/completion',s.users[0].credential,body)).status,200);await s.call('/completion',s.users[0].credential,body);assert.equal((await s.call('/agenda')).data.manual_completions.length,1);assert.equal((await s.call('/completion',s.users[1].credential,s.cmd({character_id:'0',dungeon_id:'a',completed:false}))).status,409);await s.call('/completion',s.users[0].credential,s.cmd({character_id:'0',dungeon_id:'a',completed:false}));assert.equal((await s.call('/agenda')).data.manual_completions.length,0);}finally{s.env.DB.close()}
});

test('explicit negative corrections persist and automatic mode removes the override safely',async()=>{
 const s=await setup();try{
  const command=value=>s.cmd({character_id:'0',dungeon_id:'a',completed:value});
  await s.call('/completion',s.users[0].credential,command(true));
  let r=await s.call('/completion',s.users[0].credential,command(false));assert.equal(r.status,200);assert.equal(r.data.manual_completions.length,0);assert.equal(r.data.completion_overrides.length,1);
  r=await s.call('/agenda');assert.equal(r.data.completion_overrides.length,1);
  assert.equal((await s.call('/completion',s.users[1].credential,command(null))).status,409);
  r=await s.call('/completion',s.users[0].credential,command(null));assert.equal(r.status,200);assert.equal(r.data.completion_overrides.length,0);
  await s.call('/completion',s.users[0].credential,command(false));r=await s.call('/completion',s.users[0].credential,command(true));assert.equal(r.data.manual_completions.length,1);assert.equal(r.data.completion_overrides.length,0);
 }finally{s.env.DB.close()}
});
test('credentials are private, recovery rotates access and organizer can correct reservations',async()=>{
 const s=await setup();try{await s.propose();await s.reserve(1,'healer');const snapshot=await s.call('/agenda');assert.equal(JSON.stringify(snapshot.data).includes(s.users[1].credential),false);const rotated=await s.call('/admin/rotate',s.env.ORGANIZER_KEY,{participant_id:s.users[1].id});assert.equal(rotated.status,200);assert.equal((await s.call('/me',s.users[1].credential)).status,401);assert.equal((await s.call('/me',rotated.data.credential)).data.id,s.users[1].id);await s.call('/admin/correct',s.env.ORGANIZER_KEY,s.cmd({slot:s.slot,participant_id:s.users[1].id}));assert.equal((await s.call('/agenda')).data.groups[0].participants.length,0);}finally{s.env.DB.close()}
});
test('local preferences do not grant ownership; CORS and backend failure are explicit',async()=>{
 const s=await setup();try{await s.propose();assert.equal((await s.reserve(1,'dps',{character_id:'0'})).status,409);const no=await handle(new Request('http://api.local/agenda',{headers:{Origin:'https://untrusted.example'}}),s.env,NOW);assert.equal(no.status,403);const unavailable=await handle(new Request('http://api.local/agenda'),{},NOW);assert.equal(unavailable.status,503);}finally{s.env.DB.close()}
});

test('organizer access requires its private key even with injected platform identity', async () => {
 const s = await setup();
 try {
  const env = {...s.env, TRUST_SITES_AUTH: 'true', ORGANIZER_EMAIL: 'fixture@example.test'};
  const request = new Request('http://api.local/admin/participants', {
   headers: {'oai-authenticated-user-id': 'fixture', 'oai-authenticated-user-email': env.ORGANIZER_EMAIL}
  });
  assert.equal((await handle(request, env, NOW)).status, 401);
  assert.equal((await s.call('/admin/participants', 'incorrect-key')).status, 401);
  assert.equal((await s.call('/admin/participants', s.env.ORGANIZER_KEY)).status, 200);
  const page = await handle(new Request('http://api.local/organizer'), env, NOW);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /type="password"/);
  assert.equal(page.headers.get('Cache-Control'), 'no-store');
 } finally { s.env.DB.close(); }
});
