const DAY=86400000;
function policy(env){
 const limit=Number(env.PROPOSAL_LIMIT??6),days=Number(env.PROPOSAL_WINDOW_DAYS??14),scope=env.PROPOSAL_LIMIT_SCOPE||'account';
 if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(days)||days<1||days>30||!['account','guild'].includes(scope))throw Object.assign(new Error('Configurazione del limite proposte non valida.'),{status:503});
 return {limit,window_days:days,scope};
}
function condition(env,participantId,now){
 const p=policy(env),cutoff=new Date(now.getTime()-p.window_days*DAY).toISOString();
 return {sql:`(SELECT COUNT(*) FROM audit WHERE action='/propose' AND created_at>?${p.scope==='account'?' AND participant_id=?':''})<?`,values:[cutoff,...(p.scope==='account'?[participantId]:[]),p.limit]};
}
async function usage(env,participantId,now=new Date()){
 const p=policy(env),cutoff=new Date(now.getTime()-p.window_days*DAY).toISOString();
 const rows=(await env.DB.prepare(`SELECT created_at FROM audit WHERE action='/propose' AND created_at>?${p.scope==='account'?' AND participant_id=?':''} ORDER BY created_at`).bind(cutoff,...(p.scope==='account'?[participantId]:[])).all()).results;
 return {...p,used:rows.length,remaining:Math.max(0,p.limit-rows.length),next_available_at:rows.length>=p.limit?new Date(Date.parse(rows[rows.length-p.limit].created_at)+p.window_days*DAY).toISOString():null};
}
export default {policy,condition,usage};
