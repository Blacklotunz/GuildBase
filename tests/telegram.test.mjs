import {test} from 'node:test';
import assert from 'node:assert/strict';
import Telegram from '../backend/telegram.mjs';
import {handle,cleanup} from '../backend/worker.mjs';
import {localDB} from '../backend/local-db.mjs';
import {agendaSlots} from '../backend/calendar.mjs';
const NOW=new Date('2026-12-01T10:00:00Z');
async function setup(){
 const env={DB:localDB(),LEGACY_AUTH_ENABLED:'true',ORGANIZER_KEY:'isolated-fixture-key-000000000000000000',TELEGRAM_ENABLED:'true',TELEGRAM_BOT_TOKEN:'123456:'+ 'x'.repeat(30),TELEGRAM_CHAT_ID:'-100123456',TELEGRAM_CHAT_TYPE:'supergroup',TEST_ROSTER:{members:Array.from({length:7},(_,i)=>({id:String(i),name:'Character '+i}))},TEST_CATALOG:{dungeons:[{id:'a',name:'Hall of Thanes',party_size:5},{id:'b',name:'The Deadmines',party_size:5}]}};
 const calls=[],messages=new Map();let fail=null,onSend=null,nextId=1,now=NOW;
 env.TEST_TELEGRAM_FETCH=async(url,request)=>{const method=url.split('/').pop(),body=JSON.parse(request.body);calls.push({method,body});if(fail){const f=await fail(method,body);if(f)return f;}
  let result;if(method==='getMe')result={id:123456};else if(method==='getChat')result={id:Number(env.TELEGRAM_CHAT_ID),type:'supergroup',permissions:{can_send_messages:true}};else if(method==='getChatMember')result={status:'member'};else {if(onSend)await onSend();const id=body.message_id||nextId++;messages.set(id,body);result={message_id:id,chat:{id:Number(env.TELEGRAM_CHAT_ID)}};}return Response.json({ok:true,result});};
 async function call(path,credential,body){const r=await handle(new Request('https://api.local'+path,{method:body?'POST':'GET',headers:{...(credential?{Authorization:'Bearer '+credential}:{}),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env,now);return {status:r.status,data:await r.json()};}
 const users=[];for(let i=0;i<7;i++)users.push((await call('/admin/participants',env.ORGANIZER_KEY,{nickname:'Fixture '+i,character_ids:[String(i)]})).data);
 const slot=agendaSlots(NOW)[0].slot,cmd=body=>({request_id:crypto.randomUUID(),slot,...body});
 const propose=(extra={})=>call('/propose',users[0].credential,cmd({dungeon_id:'a',...extra}));
 const reserve=(i,role,revision=1)=>call('/reserve',users[i].credential,cmd({character_id:String(i),role,revision}));
 async function drain(seconds=4){now=new Date(now.getTime()+seconds*1000);return Telegram.drain(env,now);}
 async function job(){return env.DB.prepare('SELECT * FROM telegram_outbox ORDER BY rowid DESC LIMIT 1').first();}
 return {env,call,users,slot,cmd,propose,reserve,drain,job,calls,messages,setFail:f=>fail=f,onSend:f=>onSend=f,now:()=>now,close:()=>env.DB.close()};
}
test('one committed proposal, actual seats, idempotent submissions and quiet same-message updates',async()=>{
 const s=await setup();try{
  const body=s.cmd({dungeon_id:'a'});assert.equal((await s.call('/propose',s.users[0].credential,body)).status,200);await s.call('/propose',s.users[0].credential,body);assert.equal((await s.job()).version,1);
  await Promise.all([s.drain(),s.drain()]);assert.equal(s.messages.size,1);let msg=[...s.messages.values()][0];assert.match(msg.text,/Nessun posto prenotato/);assert.match(msg.text,/5 posti liberi.*1 Tank.*1 Healer.*3 DPS/);assert.match(msg.reply_markup.inline_keyboard[0][0].url,/#calendar\?proposal=[a-f0-9-]+$/);
  assert.equal((await s.reserve(0,'tank')).status,200);assert.equal((await s.reserve(1,'healer')).status,200);await s.drain();msg=[...s.messages.values()][0];assert.match(msg.text,/Character 0 si è prenotato come Tank/);assert.match(msg.text,/3 posti liberi.*3 DPS/);assert.equal(s.messages.size,1);assert.equal(s.calls.filter(c=>c.method==='sendMessage').length,1);assert.equal(s.calls.at(-1).method,'editMessageText');
  await s.reserve(0,'dps');await s.drain();assert.match([...s.messages.values()][0].text,/1 Tank/);
  await s.call('/leave',s.users[0].credential,s.cmd({}));await s.reserve(2,'tank');await s.reserve(3,'dps');await s.reserve(4,'dps');await s.reserve(5,'dps');await s.drain();assert.match([...s.messages.values()][0].text,/al completo/);
  await s.call('/leave',s.users[5].credential,s.cmd({}));await s.drain();assert.match([...s.messages.values()][0].text,/1 posto libero.*1 DPS/);
  await s.call('/change-dungeon',s.users[0].credential,s.cmd({dungeon_id:'b',revision:1}));await s.drain();assert.match([...s.messages.values()][0].text,/The Deadmines/);assert.match([...s.messages.values()][0].text,/Da riconfermare/);await s.reserve(1,'healer',2);await s.drain();assert.doesNotMatch([...s.messages.values()][0].text,/Character 1[^\n]*Da riconfermare/);
  const original=(await s.job()).proposal_id;await s.call('/cancel',s.users[0].credential,s.cmd({revision:2}));await s.drain();assert.match([...s.messages.values()][0].text,/annullata/);await s.propose();assert.notEqual((await s.job()).proposal_id,original);assert.equal((await s.call('/proposals/'+original,s.users[1].credential)).data.status,'cancelled');
 }finally{s.close();}
});
test('failed or concurrent bookings cannot enqueue uncommitted state; newest version wins',async()=>{
 const s=await setup();try{await s.propose({character_id:'0',role:'tank'});await s.drain();const v=(await s.job()).version;assert.equal((await s.reserve(1,'tank')).status,409);assert.equal((await s.job()).version,v);
  await Promise.all([s.reserve(1,'dps'),s.reserve(2,'dps')]);await s.reserve(3,'dps');const results=await Promise.all([s.reserve(4,'healer'),s.reserve(5,'healer')]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  s.onSend(async()=>{s.onSend(null);await s.call('/leave',s.users[3].credential,s.cmd({}));});await s.drain();assert.equal((await s.job()).state,'pending');await s.drain();assert.equal((await s.job()).state,'synced');assert.match([...s.messages.values()][0].text,/1 posto libero.*1 DPS/);
 }finally{s.close();}
});
test('ambiguous first send and interrupted first send never blindly duplicate a message',async()=>{
 for(const variant of ['timeout','503','crash']){const s=await setup();try{await s.propose();s.setFail(method=>{if(method==='sendMessage'){if(variant==='timeout')throw Error('SECRET must never be retained');return new Response('{}',{status:503});}});
  if(variant==='crash')await s.env.DB.prepare("UPDATE telegram_outbox SET state='sending'").run();await s.drain();assert.equal((await s.job()).state,'ambiguous');await s.reserve(1,'healer');await s.drain(500);assert.equal((await s.job()).state,'ambiguous');assert.equal(s.calls.filter(c=>c.method==='sendMessage').length,variant==='crash'?0:1);assert.doesNotMatch((await s.job()).last_error||'',/SECRET|token|Authorization/);
 }finally{s.close();}}
});
test('a D1 acknowledgement failure after accepted send cannot cause another announcement',async()=>{
 const s=await setup();try{await s.propose();const prepare=s.env.DB.prepare;let fail=true;s.env.DB.prepare=(...args)=>{const statement=prepare(...args);if(args[0].startsWith('UPDATE telegram_outbox SET message_id='))return {bind(...values){const bound=statement.bind(...values);return {...bound,async run(){if(fail){fail=false;throw Error('private database details');}return bound.run();}};}};return statement;};
  assert.equal((await s.drain()).state,'ambiguous');assert.equal(s.messages.size,1);assert.equal((await s.job()).state,'ambiguous');assert.match((await s.job()).last_error,/delivery_unconfirmed/);assert.doesNotMatch((await s.job()).last_error,/private database/);await s.reserve(1,'healer');await s.drain(500);assert.equal(s.calls.filter(c=>c.method==='sendMessage').length,1);
 }finally{s.close();}
});
test('rate limit respects retry_after, edits recover from outage, permissions pause and deleted messages block',async()=>{
 const s=await setup();try{await s.propose();let once=true;s.setFail(method=>{if(method==='sendMessage'&&once){once=false;return Response.json({ok:false,error_code:429,parameters:{retry_after:120}},{status:429});}});await s.drain();assert.equal((await s.job()).state,'pending');let calls=s.calls.length;await s.drain(30);assert.equal(s.calls.length,calls);await s.drain(100);assert.equal((await s.job()).state,'synced');
  await s.reserve(1,'healer');s.setFail(method=>method==='editMessageText'?new Response('{}',{status:503}):null);await s.drain();assert.equal((await s.job()).state,'pending');s.setFail(null);await s.drain(61);assert.equal((await s.job()).state,'synced');assert.equal(s.messages.size,1);
  await s.reserve(2,'dps');s.setFail(method=>method==='editMessageText'?Response.json({ok:false,error_code:403},{status:403}):null);await s.drain();assert.equal((await s.job()).state,'blocked');assert.equal((await s.env.DB.prepare('SELECT paused FROM telegram_control').first()).paused,1);
  await s.env.DB.prepare('UPDATE telegram_control SET paused=0').run();await s.env.DB.prepare("UPDATE telegram_outbox SET state='pending',next_at=0").run();s.setFail(method=>method==='editMessageText'?Response.json({ok:false,error_code:400,description:'message to edit not found'},{status:400}):null);await s.drain();assert.equal((await s.job()).state,'blocked');assert.equal(s.messages.size,1);
 }finally{s.close();}
});
test('disabled integration, cancelled unsent proposals, expiry and retention are honest',async()=>{
 const s=await setup();try{s.env.TELEGRAM_ENABLED='false';await s.propose();assert.equal((await s.job()).state,'disabled');assert.equal((await s.drain()).state,'disabled');assert.equal(s.calls.length,0);s.env.TELEGRAM_ENABLED='true';await s.call('/cancel',s.users[0].credential,s.cmd({revision:1}));await s.drain();assert.equal((await s.job()).state,'suppressed');assert.equal(s.messages.size,0);const id=(await s.job()).proposal_id;assert.equal((await s.call('/proposals/'+id)).status,401);await s.propose();const p=await Telegram.readProposal(s.env,(await s.job()).proposal_id);assert.equal(Telegram.status(p,new Date('2027-01-01')),'expired');await cleanup(s.env,new Date('2027-02-01'));assert.equal((await s.env.DB.prepare('SELECT COUNT(*) n FROM telegram_outbox').first()).n,0);
 }finally{s.close();}
});
test('DST-aware Italian message uses actual confirmed booking state and a stable read-only link',()=>{
 const p={id:'a'.repeat(32),starts_at:'2026-12-22T20:00:00Z',dungeon_id:'a',revision:1,is_current:1,cancelled:0,participants:[{character_id:'1',role:'tank',confirmed_revision:1}]};const result=Telegram.message(p,{members:[{id:'1',name:'Muriz Zone'}]},{dungeons:[{id:'a',name:'Hall of Thanes'}]},undefined,NOW);assert.match(result.text,/22 dicembre 2026, ore 21:00/);assert.match(result.text,/4 posti liberi.*1 Healer.*3 DPS/);assert.doesNotMatch(result.reply_markup.inline_keyboard[0][0].url,/reserve/);
});
