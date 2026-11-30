// Optional standalone Worker ESM bundle. Wrangler can also deploy worker.mjs directly.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url)),out=path.join(root,'dist/server');fs.mkdirSync(out,{recursive:true});
const calendar=fs.readFileSync(path.join(root,'calendar.mjs'),'utf8').replaceAll('export function','function');
const organizer=fs.readFileSync(path.join(root,'organizer.mjs'),'utf8').replaceAll('export function','function');
const worker=fs.readFileSync(path.join(root,'worker.mjs'),'utf8').replace("import {agendaSlots} from './calendar.mjs';",'').replace("import {organizerPage} from './organizer.mjs';",'');
const source=calendar+'\n'+organizer+'\n'+worker;
const module=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
if(typeof module.default?.fetch!=='function')throw Error('Worker export missing');
fs.writeFileSync(path.join(out,'index.js'),source);
console.log('Shared Worker ESM bundle valid');
