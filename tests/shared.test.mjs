import {test} from 'node:test';
import assert from 'node:assert/strict';
const {handle,cleanup}=await import(process.env.GUILDBASE_WORKER_MODULE||'../backend/worker.mjs');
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
test('14 daily Rome slots replace each expired departure with its counterpart seven local days later',()=>{
 for(const boundary of ['2026-12-02T21:00:00Z','2026-12-02T23:00:00Z','2026-03-28T23:00:00Z','2026-10-24T22:00:00Z']){
  const at=new Date(boundary),before=agendaSlots(new Date(at-1)),after=agendaSlots(at);
  assert.equal(before.length,14);assert.equal(after.length,14);
  assert.equal(new Set(after.map(s=>s.slot)).size,14);
  assert.equal(Date.parse(before[0].starts_at)+3600000,+at);
  assert.deepEqual(after.slice(0,13),before.slice(1));
  const date=new Date(before[0].slot.slice(0,10)+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+7);
  assert.equal(after[13].slot,date.toISOString().slice(0,10)+before[0].slot.slice(10));
 }
 assert.equal(romeStart('2026-03-29',21),'2026-03-29T19:00:00.000Z');
 assert.equal(romeStart('2026-10-25',23),'2026-10-25T22:00:00.000Z');
 for(const stamp of ['2026-03-28T20:30:00Z','2026-10-24T19:30:00Z']){
  const slots=agendaSlots(new Date(stamp));assert.equal(slots.length,14);
  assert.ok(slots.every(s=>Date.parse(s.expires_at)>Date.parse(stamp)));
  assert.equal(new Set(slots.map(s=>new Date(s.slot.slice(0,10)).getUTCDay())).size,7);
 }
});

test('Wednesday proposal joins during grace, respects capacity and expires at the exact shared boundary',async()=>{
 const s=await setup();try{
  const slot='2026-12-02/23:00',at=new Date('2026-12-02T12:00:00Z');
  const created=await s.call('/propose',s.users[0].credential,s.cmd({slot,dungeon_id:'a',character_id:'0',role:'tank'}),at);
  assert.equal(created.status,200);const id=created.data.groups.find(g=>g.slot===slot).proposal_id;
  const grace=new Date('2026-12-02T22:59:59.999Z'),expiry=new Date('2026-12-02T23:00:00Z');
  assert.equal((await s.call('/proposals/'+id,s.users[1].credential,null,grace)).data.status,'active');
  const reserve=i=>s.cmd({slot,character_id:String(i),role:'healer',revision:1});
  assert.equal((await s.call('/reserve',s.users[1].credential,reserve(1),grace)).status,200);
  assert.equal((await s.call('/reserve',s.users[2].credential,reserve(2),grace)).status,409);
  assert.equal((await s.call('/reserve',s.users[2].credential,s.cmd({slot,character_id:'2',role:'dps',revision:1}),expiry)).status,409);
  assert.equal((await s.call('/proposals/'+id,s.users[1].credential,null,expiry)).data.status,'expired');
  const before=(await s.call('/agenda',null,null,grace)).data,after=(await s.call('/agenda',null,null,expiry)).data;
  assert.ok(before.slots.some(s=>s.slot===slot));assert.ok(!after.slots.some(s=>s.slot===slot));
  assert.ok(after.slots.some(s=>s.slot==='2026-12-09/23:00'));assert.equal(after.groups.find(g=>g.slot===slot).participants.length,2);
  assert.equal((await s.call('/propose',s.users[2].credential,s.cmd({slot:'2026-12-02/21:00',dungeon_id:'a'}),new Date('2026-12-02T20:30:00Z'))).status,400);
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

test('isolated snapshot assets are used only on the explicit test environment',async()=>{
 let calls=[];const assets={fetch:async request=>{calls.push(new URL(request.url).pathname);return Response.json({craftables:[{name:'Actual snapshot'}]});}};
 const env={GUILDBASE_ENV:'test',ISOLATED_GAME_DATA:'true',ASSETS:assets,TEST_GAME_FETCH:async()=>{throw Error('Must not fetch production');}};
 const response=await handle(new Request('https://test.workers.dev/app/data/site.json'),env,NOW);
 assert.equal(response.status,200);assert.equal((await response.json()).craftables[0].name,'Actual snapshot');assert.deepEqual(calls,['/data/site.json']);
 calls=[];const production={...env,GUILDBASE_ENV:'production',TEST_GAME_FETCH:async()=>Response.json({craftables:[]})};
 assert.deepEqual((await (await handle(new Request('https://test.workers.dev/app/data/site.json'),production,NOW)).json()).craftables,[]);
 assert.deepEqual(calls,[]);
});
