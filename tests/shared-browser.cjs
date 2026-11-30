// End-to-end fixture server + real SQLite transactions. No production invites.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {once}=require('node:events');
const root=path.resolve(__dirname,'..');
let fixtureServer,phase='fixture participants';
const remote=process.env.GUILDBASE_ACCEPTANCE_API_URL;
if(remote&&(!new URL(remote).hostname.startsWith('guildbase-acceptance.')||!new URL(remote).hostname.endsWith('.workers.dev')))throw Error('Remote writes require the isolated guildbase-acceptance Worker.');
(async()=>{
 const {handle}=await import('../backend/worker.mjs'),{localDB}=await import('../backend/local-db.mjs');
 const now=new Date(),stamp=now.toISOString(),catalog=JSON.parse(fs.readFileSync(path.join(root,'dungeons.json'))),data=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/site.json')));
 data.last_success_at=stamp;data.members[0].freshness.dungeons=stamp;data.members[0].dungeon_evidence=[{dungeon_id:'hall-of-thanes',kind:'boss_statistic',name:'Durgen Dirgehammer Kills (Hall of Thanes)',count:1,observed_at:stamp}];data.members[1].freshness.dungeons=stamp;
 const env={DB:localDB(),LEGACY_AUTH_ENABLED:'true',ORGANIZER_KEY:remote?process.env.GUILDBASE_ACCEPTANCE_KEY:'fixture-only-organizer-not-a-real-secret',TEST_ROSTER:data,TEST_CATALOG:catalog};let failBackend=false,base;
 const server=http.createServer(async(req,res)=>{try{
  const url=new URL(req.url,base);if(url.pathname.startsWith('/api/')||url.pathname==='/organizer'||url.pathname.startsWith('/admin/')){
   if(failBackend){res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"Servizio di prova non disponibile."}');return;}
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const apiPath=url.pathname.startsWith('/api/')?url.pathname.slice(4):url.pathname;
   const response=remote?await fetch(remote+apiPath,{method:req.method,headers:{'Content-Type':'application/json','User-Agent':'Mozilla/5.0 GuildBase isolated acceptance',...(req.headers.authorization?{Authorization:req.headers.authorization}:{})},...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})}):await handle(new Request(base+apiPath,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})}),env);
   const headers=new Headers(response.headers);if(remote){headers.delete('content-encoding');headers.delete('content-length');headers.delete('transfer-encoding');}
   res.writeHead(response.status,Object.fromEntries(headers));res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  const known={'/GuildBase/data/site.json':data,'/GuildBase/data/players.json':{version:1,players:[]},'/GuildBase/data/dungeons.json':catalog,'/GuildBase/service.json':{api_url:remote||base+'/api'}};
  if(known[url.pathname]){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(known[url.pathname]));return;}
  const file={'/GuildBase/':'index.html','/GuildBase/app.js':'app.js','/GuildBase/styles.css':'styles.css','/GuildBase/favicon.svg':'favicon.svg'}[url.pathname];
  if(!file){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/html'});res.end(fs.readFileSync(path.join(root,'dist',file)));
 }catch(error){res.writeHead(500);res.end();console.error(error.message);}});
 fixtureServer=server;server.listen(remote?8082:0,'127.0.0.1');await once(server,'listening');base=`http://127.0.0.1:${server.address().port}`;env.ALLOWED_ORIGINS=base;
 async function admin(body){const r=await fetch(base+'/api/admin/participants',{method:'POST',headers:{Authorization:'Bearer '+env.ORGANIZER_KEY,'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,201);return r.json();}
 const a=await admin({nickname:'Partecipante A',character_ids:['1','3']}),b=await admin({nickname:'Partecipante B',character_ids:['2']});
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 const browserOptions=remote?{userAgent:`Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version()} Safari/537.36 Edg/${browser.version()}`}:{};
 try{
  phase='organizer page';const organizerContext=await browser.newContext(browserOptions),organizer=await organizerContext.newPage();organizer.setDefaultTimeout(remote?30000:10000);
  if(remote)organizer.on('response',response=>{if(response.status()>=400)console.log('Acceptance HTTP '+response.status()+' '+new URL(response.url()).pathname)});
  await organizer.goto((remote||base)+'/organizer');assert.equal(await organizer.locator('#management').isVisible(),false);
  async function login(key){await organizer.getByLabel('Chiave privata organizzatore').fill(key);await organizer.getByRole('button',{name:'Accedi',exact:true}).click();}
  phase='organizer incorrect key';await login('incorrect-fixture-key');await organizer.getByRole('status').filter({hasText:'non valida'}).waitFor();assert.equal(await organizer.locator('#management').isVisible(),false);
  phase='organizer correct key';
  await login(env.ORGANIZER_KEY);await organizer.locator('#management').waitFor();assert.equal(await organizer.locator('#organizer-key').inputValue(),'');
  assert.equal(await organizer.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('fixture-only-organizer')),false);
  await organizer.reload();assert.equal(await organizer.locator('#management').isVisible(),false);await login(env.ORGANIZER_KEY);await organizer.locator('#management').waitFor();
  await organizer.getByLabel('Nickname pubblico').fill('Organizzatore QA temporaneo');await organizer.locator('#characters input[value="4"]').check();await organizer.getByRole('button',{name:'Crea invito',exact:true}).click();await organizer.locator('#private').waitFor();
  const originalInvite=await organizer.locator('#credential').inputValue();let identity=await (await fetch(base+'/api/me',{headers:{Authorization:'Bearer '+originalInvite}})).json();assert.deepEqual(identity.character_ids,['4']);const id=identity.id;
  await organizer.locator('#participant').selectOption(id);await organizer.getByRole('button',{name:'Recupera accesso: genera un nuovo invito',exact:true}).click();await organizer.waitForFunction(old=>document.querySelector('#credential').value&&document.querySelector('#credential').value!==old,originalInvite);
  const recovered=await organizer.locator('#credential').inputValue();assert.equal((await fetch(base+'/api/me',{headers:{Authorization:'Bearer '+originalInvite}})).status,401);assert.equal((await fetch(base+'/api/me',{headers:{Authorization:'Bearer '+recovered}})).status,200);
  await organizer.locator('#association-ids').fill('');await organizer.getByRole('button',{name:'Aggiorna associazioni',exact:true}).click();await organizer.waitForFunction(()=>document.querySelector('#status').textContent==='Operazione completata.');identity=await (await fetch(base+'/api/me',{headers:{Authorization:'Bearer '+recovered}})).json();assert.deepEqual(identity.character_ids,[]);
  organizer.once('dialog',dialog=>dialog.accept());await organizer.getByRole('button',{name:'Revoca partecipante',exact:true}).click();await organizer.waitForFunction(()=>document.querySelector('#status').textContent==='Operazione completata.');assert.equal((await fetch(base+'/api/me',{headers:{Authorization:'Bearer '+recovered}})).status,401);
  await organizer.getByRole('button',{name:'Esci',exact:true}).click();assert.equal(await organizer.locator('#management').isVisible(),false);assert.equal(await organizer.locator('#credential').inputValue(),'');await organizer.reload();assert.equal(await organizer.locator('#management').isVisible(),false);await organizerContext.close();console.log('PASS organizer browser: correct/incorrect key, memory-only login, reload/logout, participant creation/association/recovery/revocation');
  phase='participant browser journeys';const contexts=await Promise.all([390,1440,390].map(width=>browser.newContext({...browserOptions,viewport:{width,height:900}})));
  const pages=await Promise.all(contexts.map(c=>c.newPage())),errors=[];
  for(let i=0;i<3;i++){const ids=i===1?['2']:['1','3'];await contexts[i].addInitScript(ids=>localStorage.setItem('guildbase.characters.v1',JSON.stringify({version:2,ids,mainId:ids[0],dismissed:true})),ids);pages[i].on('pageerror',e=>errors.push(e.message));await pages[i].goto(base+'/GuildBase/#calendar',{waitUntil:'networkidle'});}
  const [p,q,r]=pages;for(const page of pages)page.setDefaultTimeout(10000);
  async function connect(page,user){await page.getByRole('button',{name:'Collega invito',exact:true}).click();await page.getByLabel('Codice privato ricevuto').fill(user.credential);await page.locator('#shared-content button[type=submit]').click();await page.locator('#shared-dialog').waitFor({state:'hidden'});assert.match(await page.locator('#participant-panel').innerText(),new RegExp(user.nickname));}
  async function refresh(page){await page.getByRole('button',{name:'Aggiorna gruppi',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('#refresh-agenda').disabled);}
  async function submit(page,name){await page.getByRole('button',{name,exact:true}).click();await page.locator('#shared-dialog').waitFor({state:'hidden'});}
  await connect(p,a);await connect(q,b);await connect(r,a);
  console.log('PASS invite connection in three sessions');
  await r.reload({waitUntil:'networkidle'});assert.match(await r.locator('#participant-panel').innerText(),/Partecipante A/);
  const slot=await p.locator('.group-card').first().getAttribute('data-slot');
  const card=page=>page.locator('.group-card').filter({has:page.locator('h2')}).filter({visible:true});
  const first=page=>page.locator(`[data-slot="${slot}"]`);
  await first(p).getByRole('button',{name:'Proponi dungeon'}).click();await p.getByLabel('Personaggio per il posto').selectOption('1');await p.getByLabel('Ruolo',{exact:true}).selectOption('tank');await submit(p,'Pubblica proposta');
  console.log('PASS proposal and optional reservation');
  await refresh(q);assert.match(await first(q).innerText(),/Partecipante A.*Muriz Zone/s);
  await first(q).getByRole('button',{name:'Apri gruppo'}).click();await q.getByLabel('Personaggio per il posto').selectOption('2');await q.getByLabel('Ruolo',{exact:true}).selectOption('healer');await submit(q,'Prenota posto');
  await refresh(r);await first(r).getByRole('button',{name:'Apri gruppo'}).click();await r.getByLabel('Personaggio per il posto').selectOption('3');await r.getByLabel('Ruolo',{exact:true}).selectOption('dps');await submit(r,'Salva e riconferma posto');
  await refresh(p);assert.equal(await first(p).locator('.party-list span').count(),2);assert.match(await first(p).innerText(),/Partecipante B/);
  await first(p).getByRole('button',{name:'Apri gruppo'}).click();await p.getByLabel('Dungeon da cinque giocatori').selectOption('ruins-of-lordaeron');await submit(p,'Cambia dungeon e richiedi riconferma');
  await refresh(q);assert.match(await first(q).innerText(),/Dungeon cambiato: da riconfermare/);await first(q).getByRole('button',{name:'Apri gruppo'}).click();await submit(q,'Salva e riconferma posto');
  await p.getByRole('link',{name:'Dungeon',exact:true}).click();assert.match(await p.locator('#dungeon-recommendation').innerText(),/Muriz Zone/);assert.match(await p.locator('.dungeon-card.recommended').first().innerText(),/24–29/);
  await p.getByRole('button',{name:'Apri Hall of Thanes',exact:true}).focus();await p.keyboard.press('Enter');await p.locator('#shared-dialog[open]').waitFor();const evidence=await p.locator('.evidence-list').innerText();assert.match(evidence,/Durgen Dirgehammer/);assert.match(evidence,/Nessuna evidenza registrata/);assert.match(evidence,/Dati automatici non disponibili/);
  await p.getByLabel('Personaggio selezionato',{exact:true}).selectOption('1');await submit(p,'Salva conferma condivisa');
  await refresh(r);await r.getByRole('link',{name:'Dungeon',exact:true}).click();await r.getByRole('button',{name:'Apri Hall of Thanes',exact:true}).click();assert.match(await r.locator('#shared-content').innerText(),/Muriz Zone · confermato da Partecipante A/);await r.getByLabel('Personaggio selezionato',{exact:true}).selectOption('1');await r.getByLabel('Correzione della conferma').selectOption('false');await submit(r,'Salva conferma condivisa');
  await r.getByRole('button',{name:'Apri Hall of Thanes',exact:true}).click();assert.match(await r.locator('#shared-content').innerText(),/Nessuna conferma manuale registrata/);await r.keyboard.press('Escape');
  await q.getByRole('link',{name:'Calendario',exact:true}).click();await first(q).getByRole('button',{name:'Apri gruppo'}).click();await submit(q,'Lascia il gruppo');
  await p.getByRole('link',{name:'Calendario',exact:true}).click();await refresh(p);assert.equal(await first(p).locator('.party-list span').count(),1);await first(p).getByRole('button',{name:'Apri gruppo'}).click();await p.getByRole('button',{name:'Annulla proposta',exact:true}).click();await submit(p,'Conferma annullamento');await refresh(q);assert.equal(await first(q).getByRole('button',{name:'Proponi dungeon'}).count(),1);
  // Two real browser sessions submit competing proposals for the same empty slot.
  const competing=await p.locator('.group-card').nth(1).getAttribute('data-slot');
  for(const [page,id] of [[p,'1'],[q,'2']]){await page.locator(`[data-slot="${competing}"]`).getByRole('button',{name:'Proponi dungeon'}).click();await page.getByLabel('Personaggio per il posto').selectOption(id);}
  await Promise.all([p,q].map(page=>page.getByRole('button',{name:'Pubblica proposta',exact:true}).click()));
  for(const page of [p,q])await page.waitForFunction(()=>!document.querySelector('#shared-dialog').open||(!document.querySelector('#shared-content button[type=submit]').disabled&&document.querySelector('#shared-message').textContent.includes('cambiato')));
  assert.equal(Number(await p.locator('#shared-dialog').isVisible())+Number(await q.locator('#shared-dialog').isVisible()),1);
  const agenda=await (await fetch(base+'/api/agenda')).json();assert.equal(agenda.groups.filter(g=>g.slot===competing&&!g.cancelled).length,1);assert.equal(agenda.groups.find(g=>g.slot===competing).participants.length,1);
  for(const page of [p,q]){await page.keyboard.press('Escape');await refresh(page);}
  console.log('PASS competing proposals submitted concurrently from two independent browsers');
  const shot=process.env.QA_SCREENSHOT_DIR;for(const page of [p,q]){assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.locator('#content').focus();if(shot)await page.screenshot({path:path.join(shot,`guildbase-calendar-${page===p?'mobile':'desktop'}.png`),fullPage:true});await page.getByRole('link',{name:'Dungeon',exact:true}).click();await page.locator('#content').focus();if(shot)await page.screenshot({path:path.join(shot,`guildbase-dungeons-${page===p?'mobile':'desktop'}.png`),fullPage:true});}
  if(remote)await p.route(remote+'/agenda',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Servizio di prova non disponibile.'})}));
  failBackend=true;await p.getByRole('link',{name:'Calendario',exact:true}).click();await refresh(p);assert.match(await p.locator('#agenda-status').innerText(),/non disponibile/);assert.match(await p.locator('#agenda-list').innerText(),/ultima agenda ricevuta/);
  assert.deepEqual(errors,[]);await Promise.all(contexts.map(c=>c.close()));
  console.log('PASS shared browser: three independent sessions/two identities; invite/reload, optional join, alt/role change without duplicate, shared visibility, dungeon reconfirmation, manual evidence/correction, leave/cancel, keyboard/mobile/desktop, backend outage.');
 }finally{await browser.close();server.close();env.DB.close();}
})().catch(error=>{console.error('Shared browser acceptance failed at '+phase+': '+error.name+(typeof error.actual==='number'?` (actual ${error.actual}, expected ${error.expected})`:'')+'; credential-bearing details suppressed');fixtureServer?.closeAllConnections();fixtureServer?.close();process.exitCode=1});
