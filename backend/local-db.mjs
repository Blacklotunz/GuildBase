// D1-compatible local/test adapter. Hosted code uses the actual D1 binding.
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
export function localDB(filename=':memory:') {
  const db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='participants'").get())db.exec(fs.readFileSync(new URL('./migrations/0001_shared.sql',import.meta.url),'utf8'));
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='accounts'").get())db.exec(fs.readFileSync(new URL('./migrations/0002_accounts.sql',import.meta.url),'utf8'));
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='auction_favorites'").get())db.exec(fs.readFileSync(new URL('./migrations/0003_auction.sql',import.meta.url),'utf8'));
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='completion_overrides'").get())db.exec(fs.readFileSync(new URL('./migrations/0004_completion_overrides.sql',import.meta.url),'utf8'));
  if(!db.prepare("SELECT 1 FROM sqlite_master WHERE name='proposal_instances'").get())db.exec(fs.readFileSync(new URL('./migrations/0005_telegram.sql',import.meta.url),'utf8'));
  function prepare(sql,values=[]) {return {sql,values,bind(...args){return prepare(sql,args)},async first(){return db.prepare(sql).get(...values)||null},async all(){return {results:db.prepare(sql).all(...values)}},async run(){const result=db.prepare(sql).run(...values);return {meta:{changes:Number(result.changes)}}}};}
  return {prepare,async batch(statements){db.exec('BEGIN IMMEDIATE');try{const results=statements.map(s=>({meta:{changes:Number(db.prepare(s.sql).run(...s.values).changes)}}));db.exec('COMMIT');return results;}catch(error){db.exec('ROLLBACK');throw error;}},close(){db.close()}};
}
