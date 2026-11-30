// Dependency-free bundle for the Sites Worker ESM contract.
import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd(),out=path.join(root,'dist/server');fs.mkdirSync(out,{recursive:true});
const calendar=fs.readFileSync(path.join(root,'calendar.mjs'),'utf8').replaceAll('export function','function');
const organizer=fs.readFileSync(path.join(root,'organizer.mjs'),'utf8').replaceAll('export function','function');
const worker=fs.readFileSync(path.join(root,'worker.mjs'),'utf8').replace("import {agendaSlots} from './calendar.mjs';",'').replace("import {organizerPage} from './organizer.mjs';",'');
const source=calendar+'\n'+organizer+'\n'+worker;
const module=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
if(typeof module.default?.fetch!=='function')throw Error('Worker export missing');
fs.writeFileSync(path.join(out,'index.js'),source);
fs.mkdirSync(path.join(root,'dist/.openai'),{recursive:true});
fs.copyFileSync(path.join(root,'.openai/hosting.json'),path.join(root,'dist/.openai/hosting.json'));
console.log('Shared Worker ESM bundle valid');
