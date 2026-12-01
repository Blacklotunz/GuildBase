// Durable, disabled-by-default Telegram outbox. Never log upstream URLs/errors.
const APP='https://guildbase-api.personal-migration.workers.dev/app/';
const groupPaths=new Set(['/propose','/reserve','/leave','/cancel','/change-dungeon','/admin/correct']);
function configured(env){return env.TELEGRAM_ENABLED==='true'&&/^\d+:[A-Za-z0-9_-]{20,}$/.test(env.TELEGRAM_BOT_TOKEN||'')&&/^-\d+$/.test(env.TELEGRAM_CHAT_ID||'')&&['group','supergroup'].includes(env.TELEGRAM_CHAT_TYPE);}
function enqueue({mutate},env,actor,body,path,now){
 if(!groupPaths.has(path))return;
 if(path==='/propose')mutate('UPDATE proposal_instances SET is_current=0 WHERE slot=? AND is_current=1 AND $ONCE',[body.slot]);
 mutate(`INSERT INTO proposal_instances SELECT ?,g.slot,g.starts_at,g.dungeon_id,g.creator_id,g.revision,g.cancelled,1,?,? FROM groups g WHERE g.slot=? AND NOT EXISTS(SELECT 1 FROM proposal_instances p WHERE p.slot=g.slot AND p.is_current=1) AND $ONCE`,[crypto.randomUUID(),now.toISOString(),now.toISOString(),body.slot]);
 mutate(`UPDATE proposal_instances SET dungeon_id=(SELECT dungeon_id FROM groups WHERE slot=proposal_instances.slot),revision=(SELECT revision FROM groups WHERE slot=proposal_instances.slot),cancelled=(SELECT cancelled FROM groups WHERE slot=proposal_instances.slot),updated_at=? WHERE slot=? AND is_current=1 AND $ONCE`,[now.toISOString(),body.slot]);
 mutate(`INSERT INTO telegram_outbox(proposal_id,state,updated_at) SELECT id,?,? FROM proposal_instances WHERE slot=? AND is_current=1 AND $ONCE ON CONFLICT(proposal_id) DO UPDATE SET version=telegram_outbox.version+1,state=CASE WHEN telegram_outbox.state IN ('ambiguous','blocked','sending','suppressed') THEN telegram_outbox.state ELSE excluded.state END,updated_at=excluded.updated_at`,[configured(env)?'pending':'disabled',now.toISOString(),body.slot]);
}
async function readProposal(env,id){
 const row=await env.DB.prepare(`SELECT p.*,COALESCE((SELECT json_group_array(json_object('participant_id',r.participant_id,'nickname',n.nickname,'character_id',r.character_id,'role',s.role,'confirmed_revision',r.confirmed_revision)) FROM reservations r JOIN participants n ON n.id=r.participant_id JOIN seats s ON s.seat=r.seat WHERE r.slot=p.slot AND p.is_current=1),'[]') AS people FROM proposal_instances p WHERE p.id=?`).bind(id).first();
 if(!row)return null;const {people,...p}=row;return {...p,proposal_id:p.id,participants:JSON.parse(people)};
}
function status(p,now=new Date()){return !p?'expired':p.cancelled||!p.is_current?'cancelled':Date.parse(p.starts_at)<=now.getTime()?'expired':'active';}
function message(p,roster,catalog,base=APP,now=new Date()){
 const clean=v=>String(v||'').replace(/[\x00-\x1f]/g,' ').slice(0,120),name=catalog.dungeons.find(d=>d.id===p.dungeon_id)?.name||p.dungeon_id;
 const date=new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',day:'numeric',month:'long',year:'numeric'}).format(new Date(p.starts_at)),hour=new Intl.DateTimeFormat('it-IT',{timeZone:'Europe/Rome',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(p.starts_at));
 const lines=[`${clean(name)} · ${date}, ore ${hour}`],state=status(p,now),roles={tank:'Tank',healer:'Healer',dps:'DPS'};
 if(state!=='active')lines.push(state==='cancelled'?'Proposta annullata.':'Partenza passata.');
 else{
  const people=[...p.participants].sort((a,b)=>['tank','healer','dps'].indexOf(a.role)-['tank','healer','dps'].indexOf(b.role)||a.character_id.localeCompare(b.character_id));
  for(const person of people){const character=roster.members.find(m=>String(m.id)===person.character_id)?.name||'Personaggio';lines.push(`${clean(character)} si è prenotato come ${roles[person.role]}.${person.confirmed_revision!==p.revision?' Da riconfermare dopo il cambio di istanza.':''}`);}
  if(!people.length)lines.push('Nessun posto prenotato.');
  const free=['tank','healer','dps'].map(role=>({role,count:(role==='dps'?3:1)-people.filter(p=>p.role===role).length}));
  const total=free.reduce((n,r)=>n+r.count,0);lines.push(total?`${total} ${total===1?'posto libero':'posti liberi'} · ${free.filter(r=>r.count).map(r=>r.count+' '+roles[r.role]).join(' · ')}`:'Gruppo al completo · 0 posti liberi');
 }
 return {text:lines.join('\n'),reply_markup:{inline_keyboard:[[{text:state==='active'?'Apri e prenotati':'Apri proposta',url:base+'#calendar?proposal='+p.id}]]},link_preview_options:{is_disabled:true}};
}
const problem=(reason,status=null,retry=0)=>Object.assign(new Error(reason),{reason,status,retry});
async function call(env,method,body){
 let response;try{response=await (env.TEST_TELEGRAM_FETCH||fetch)(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(5000)});}catch(_){throw problem('transport_ambiguous');}
 let data;try{data=await response.json();}catch(_){throw problem('response_ambiguous',response.status);}
 if(response.ok&&data.ok===true)return data.result;
 const code=Number(data.error_code)||response.status,description=String(data.description||'').toLowerCase();
 if(code===429)throw problem('rate_limited',429,Math.max(1,Number(data.parameters?.retry_after)||60));
 if(code===401||code===403)throw problem('permission_denied',code);
 if(code===400&&description.includes('message is not modified'))throw problem('not_modified',400);
 if(code===400&&(description.includes('message to edit not found')||description.includes("message can't be edited")))throw problem('message_missing',400);
 throw problem(code>=500?'response_ambiguous':'request_rejected',code);
}
async function gameData(env){
 async function get(url){const response=await fetch(url,{cf:{cacheTtl:60},signal:AbortSignal.timeout(5000)});if(!response.ok)throw problem('source_unavailable');return response.json();}
 const [roster,catalog]=await Promise.all([env.TEST_ROSTER||get(env.ROSTER_URL||'https://mbarisione.github.io/GuildBase/data/site.json'),env.TEST_CATALOG||get(env.CATALOG_URL||'https://mbarisione.github.io/GuildBase/data/dungeons.json')]);
 if(!Array.isArray(roster.members)||!Array.isArray(catalog.dungeons))throw problem('source_unavailable');return {roster,catalog};
}
async function preflight(env,control){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env.TELEGRAM_BOT_TOKEN+'|'+env.TELEGRAM_CHAT_ID+'|'+env.TELEGRAM_CHAT_TYPE));const hash=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
 if(control.config_hash===hash)return control.bot_id;
 const bot=await call(env,'getMe',{}),chat=await call(env,'getChat',{chat_id:env.TELEGRAM_CHAT_ID}),member=await call(env,'getChatMember',{chat_id:env.TELEGRAM_CHAT_ID,user_id:bot.id});
 if(String(chat.id)!==env.TELEGRAM_CHAT_ID||chat.type!==env.TELEGRAM_CHAT_TYPE||!['member','administrator','creator','restricted'].includes(member.status)||(member.status==='restricted'&&!member.can_send_messages)||(member.status==='member'&&chat.permissions?.can_send_messages===false))throw problem('chat_not_authorized');
 await env.DB.prepare('UPDATE telegram_control SET config_hash=?,bot_id=? WHERE id=1').bind(hash,bot.id).run();return bot.id;
}
async function drain(env,now=new Date()){
 if(!configured(env))return {state:'disabled'};
 const token=crypto.randomUUID(),ms=now.getTime();
 const control=await env.DB.prepare('UPDATE telegram_control SET lease_token=?,lease_until=? WHERE id=1 AND lease_until<? AND next_at<=? AND paused=0 RETURNING *').bind(token,ms+120000,ms,ms).first();if(!control)return {state:'busy'};
 let job=null,method=null,attempted=false;const started=Date.now();
 try{
  // A crashed first send is never blindly repeated, even after its lease expires.
  await env.DB.prepare("UPDATE telegram_outbox SET state=CASE WHEN message_id IS NULL THEN 'ambiguous' ELSE 'pending' END,last_error='interrupted_delivery' WHERE state='sending'").run();
  job=await env.DB.prepare("SELECT * FROM telegram_outbox WHERE state='pending' AND next_at<=? ORDER BY updated_at,proposal_id LIMIT 1").bind(ms).first();if(!job)return {state:'idle'};
  const botId=await preflight(env,control),p=await readProposal(env,job.proposal_id);if(!p)return {state:'gone'};
  if(job.chat_id&&(job.chat_id!==env.TELEGRAM_CHAT_ID||job.bot_id!==botId))throw problem('destination_changed');
  if(!job.message_id&&status(p,now)!=='active'){await env.DB.prepare("UPDATE telegram_outbox SET state='suppressed',delivered_version=version WHERE proposal_id=?").bind(p.id).run();return {state:'suppressed'};}
  const {roster,catalog}=await gameData(env),body={chat_id:env.TELEGRAM_CHAT_ID,...message(p,roster,catalog,env.TEST_APP_URL||APP,now)};
  method=job.message_id?'editMessageText':'sendMessage';if(job.message_id)body.message_id=job.message_id;else body.disable_notification=false;
  // Load version with the committed proposal snapshot before publishing it.
  const latest=await env.DB.prepare('SELECT version FROM telegram_outbox WHERE proposal_id=?').bind(p.id).first();
  // If state changed while reading source data, defer rather than label old data as current.
  if(latest.version!==job.version)return {state:'coalesced'};
  const fenced=await env.DB.prepare("UPDATE telegram_outbox SET state='sending',chat_id=?,bot_id=?,attempts=attempts+1 WHERE proposal_id=? AND EXISTS(SELECT 1 FROM telegram_control WHERE id=1 AND lease_token=? AND lease_until>?)").bind(env.TELEGRAM_CHAT_ID,botId,p.id,token,ms+Date.now()-started).run();if(!fenced.meta.changes)return {state:'lease_lost'};attempted=true;
  let result;try{result=await call(env,method,body);}catch(error){if(error.reason!=='not_modified'||!job.message_id)throw error;result={message_id:job.message_id,chat:{id:env.TELEGRAM_CHAT_ID}};}
  if(!Number.isSafeInteger(result?.message_id)||String(result?.chat?.id)!==env.TELEGRAM_CHAT_ID)throw problem('response_ambiguous');
  await env.DB.prepare("UPDATE telegram_outbox SET message_id=?,delivered_version=?,state=CASE WHEN version=? THEN 'synced' ELSE 'pending' END,last_error=NULL,attempts=0,next_at=? WHERE proposal_id=? AND EXISTS(SELECT 1 FROM telegram_control WHERE id=1 AND lease_token=?)").bind(result.message_id,job.version,job.version,ms+Date.now()-started+3200,p.id,token).run();return {state:'delivered'};
 }catch(error){
  const owns=await env.DB.prepare('SELECT id FROM telegram_control WHERE id=1 AND lease_token=?').bind(token).first();if(!owns)return {state:'lease_lost'};
  const reason=error.reason||(attempted?'delivery_unconfirmed':'source_unavailable'),http=error.status||null;let state='pending',delay=Math.min(3600,2**Math.min(10,job?.attempts||0)*30);
  if(['permission_denied','chat_not_authorized','destination_changed','message_missing','request_rejected'].includes(reason))state='blocked';
  // Persistence can fail after Telegram accepted the message too. Only an explicit
  // rejection is safe to retry; every other unknown first-send outcome must pause.
  if(attempted&&method==='sendMessage'&&!['rate_limited','permission_denied','request_rejected'].includes(reason))state='ambiguous';
  if(reason==='rate_limited'){delay=error.retry;await env.DB.prepare('UPDATE telegram_control SET next_at=MAX(next_at,?) WHERE id=1').bind(ms+Date.now()-started+delay*1000).run();}
  if(['permission_denied','chat_not_authorized'].includes(reason))await env.DB.prepare('UPDATE telegram_control SET paused=1 WHERE id=1').run();
  if(job){if(job.attempts>=7&&state==='pending')state='blocked';await env.DB.prepare('UPDATE telegram_outbox SET state=?,next_at=?,last_error=? WHERE proposal_id=?').bind(state,ms+Date.now()-started+delay*1000,JSON.stringify({reason,http_status:http,observed_at:now.toISOString()}),job.proposal_id).run();}
  return {state};
 }finally{await env.DB.prepare('UPDATE telegram_control SET lease_until=0,lease_token=NULL,next_at=MAX(next_at,?) WHERE id=1 AND lease_token=?').bind(ms+Date.now()-started+3200,token).run();}
}
async function cleanup(env,now){await env.DB.prepare('DELETE FROM proposal_instances WHERE starts_at<?').bind(new Date(now.getTime()-30*86400000).toISOString()).run();}
export default {configured,enqueue,readProposal,status,message,drain,cleanup};
