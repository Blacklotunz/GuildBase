// Read-only live acceptance: no test participants or reservations in production.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const url=process.env.LIVE_URL||'https://mbarisione.github.io/GuildBase/';
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{for(const width of [390,1440]){
  const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage(),errors=[],failed=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('response',r=>{if(r.status()>=400)failed.push(r.status()+' '+r.url())});page.on('requestfailed',r=>{if(!r.url().endsWith('favicon.svg'))failed.push(r.failure()?.errorText+' '+r.url())});
  const response=page.waitForResponse(r=>r.url().includes('data/site.json')).then(r=>r.json());
  await page.goto(url+'#dungeons',{waitUntil:'networkidle'});const data=await response;assert.equal(await page.locator('.navigation a').count(),7);await page.locator('.dungeon-card').first().waitFor();
  assert.equal(await page.locator('.dungeon-card').count(),35);assert.equal(await page.locator('#dungeon-recommendation').getByRole('button',{name:'Cambia personaggio'}).count(),1);
  await page.locator('#dungeon-recommendation').getByRole('button',{name:'Cambia personaggio'}).click();const main=data.members.find(m=>m.slug==='muriz-zone');assert.ok(main);await page.locator(`#selection-options input[value="${main.id}"]`).check();await page.getByRole('button',{name:'Salva selezione',exact:true}).click();await page.getByRole('link',{name:'Dungeon',exact:true}).click();assert.match(await page.locator('#dungeon-recommendation').innerText(),new RegExp(main.name));
  const hidden=await page.evaluate(()=>shared.snapshot?.hidden_character_ids||[]);const visible=data.members.filter(m=>!hidden.includes(String(m.id)));const expected=visible.flatMap(m=>(m.dungeon_evidence||[]).filter(e=>e.dungeon_id==='hall-of-thanes').map(e=>({member:m,evidence:e})));
  await page.getByRole('button',{name:'Apri Hall of Thanes',exact:true}).focus();await page.keyboard.press('Enter');await page.locator('#shared-dialog[open]').waitFor();assert.equal(await page.locator('.evidence-list li').count(),visible.length);
  for(const e of expected){const row=page.locator('.evidence-list li').filter({hasText:e.member.name+' · '});assert.match(await row.innerText(),new RegExp(': '+e.evidence.count));}
  assert.match(await page.locator('#shared-content').innerText(),/non prova il completamento/);await page.keyboard.press('Escape');
  if(process.env.QA_SCREENSHOT_DIR){await page.locator('#content').focus();await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(process.env.QA_SCREENSHOT_DIR,`guildbase-live-dungeons-${width}.png`)});}
  await page.getByRole('link',{name:'Calendario',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#agenda-status').textContent.includes('Gruppi condivisi aggiornati'));
  assert.equal(await page.locator('#agenda-list .group-card').count(),32);await page.getByRole('button',{name:'Aggiorna gruppi',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('#refresh-agenda').disabled);assert.match(await page.locator('#agenda-status').innerText(),/Gruppi condivisi aggiornati/);
  assert.equal(await page.locator('#participant-panel').getByRole('button',{name:'Accedi con Battle.net',exact:true}).count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);if(process.env.QA_SCREENSHOT_DIR){await page.locator('#content').focus();await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(process.env.QA_SCREENSHOT_DIR,`guildbase-live-calendar-${width}.png`)});}
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);console.log(`PASS published ${width}px: 35 dungeons, main selection, stored boss evidence matches ${expected.length} characters, ${data.members.length} roster entries, 32 shared slots/CORS, Battle.net entry, keyboard, no overflow or console/network errors.`);await context.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
