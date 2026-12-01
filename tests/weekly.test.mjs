import {test} from 'node:test';
import assert from 'node:assert/strict';
import Proposals from '../backend/proposals.mjs';
import {localDB} from '../backend/local-db.mjs';

test('Rome Monday boundaries span DST-short and DST-long calendar weeks',()=>{
 for(const [date,start,end,hours] of [
  ['2026-03-29T12:00:00Z','2026-03-22T23:00:00.000Z','2026-03-29T22:00:00.000Z',167],
  ['2026-10-25T12:00:00Z','2026-10-18T22:00:00.000Z','2026-10-25T23:00:00.000Z',169],
  ['2026-12-06T22:59:59Z','2026-11-29T23:00:00.000Z','2026-12-06T23:00:00.000Z',168]
 ]){const b=Proposals.weekBounds(new Date(date));assert.deepEqual(b,{starts_at:start,ends_at:end});assert.equal((Date.parse(end)-Date.parse(start))/3600000,hours);}
 assert.equal(Proposals.weekBounds(new Date('2026-12-06T23:00:00Z')).starts_at,'2026-12-06T23:00:00.000Z');
});

test('release-week existing records count, joins do not, and Monday resets inclusively',async()=>{
 const env={DB:localDB()};try{
  for(const [id,actor,action,stamp] of [
   ['prior','a','/propose','2026-11-29T22:59:59.999Z'],
   ['monday','a','/propose','2026-11-29T23:00:00.000Z'],
   ['sunday','a','/propose','2026-12-06T22:59:59.999Z'],
   ['cancel','a','/cancel','2026-12-01T00:00:00.000Z'],
   ['join','a','/reserve','2026-12-01T00:00:00.000Z'],
   ['other','b','/propose','2026-12-01T00:00:00.000Z'],
   ['next','a','/propose','2026-12-06T23:00:00.000Z']
  ])await env.DB.prepare('INSERT INTO audit VALUES (?,?,?,?,?)').bind(id,actor,action,'fixture',stamp).run();
  const before=await Proposals.usage(env,'a',new Date('2026-12-06T22:59:59.999Z'));assert.equal(before.used,2);assert.equal(before.remaining,4);assert.equal(before.period,'calendar_week');
  const after=await Proposals.usage(env,'a',new Date('2026-12-06T23:00:00.000Z'));assert.equal(after.used,1);assert.equal(after.remaining,5);
  const guard=Proposals.condition(env,'a',new Date('2026-12-06T22:59:59Z'));assert.equal((await env.DB.prepare('SELECT '+guard.sql+' AS allowed').bind(...guard.values).first()).allowed,1);
 }finally{env.DB.close()}
});
