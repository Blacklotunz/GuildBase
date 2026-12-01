// Real browser acceptance: built files under /GuildBase/, fixtures never enter dist.
// LIVE_URL=https://mbarisione.github.io/GuildBase/ runs the same primary journey live.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os');
const {once}=require('node:events');
const root=path.resolve(__dirname,'..');
const {personalMembers}=require('../web/app.js');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/site.json'),'utf8'));
fixture.history={has_comparison:true};fixture.last_success_at='2026-11-30T12:00:00Z';
fixture.events.forEach(e=>{e.observed_at='2026-11-30T12:00:00Z'});
fixture.events.push({id:'outside',member_id:'3',member_name:fixture.members[2].name,kind:'level',before:24,after:25,observed_at:'2026-11-30T12:00:00Z',detail:{}},
 {id:'yesterday',member_id:'1',member_name:fixture.members[0].name,kind:'level',before:24,after:25,observed_at:'2026-11-29T12:00:00Z',detail:{}});
fixture.events.push({...fixture.events[0]});
fixture.members[0].equipment=[{slot:'MAIN_HAND',item_id:25,name:'Worn Shortsword'}];
fixture.craftables=[{recipe_id:900,name:'Recipe 900',profession_id:164,profession:'Blacksmithing',
 crafted_item:{id:910,name:'Copper Dagger',quality:'RARE'},reagents:[{item_id:2840,name:'Copper Bar',quantity:2}],crafters:[
 {id:'1',name:fixture.members[0].name},{id:'2',name:fixture.members[1].name}
]}];
const mapping={version:1,players:[{id:'fixture-player',nickname:'Nickname di prova',character_ids:['1','2'],main_character_id:'2'}]};
let servedData=fixture,servedMapping=mapping;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/GuildBase/data/site.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(servedData));}
 if(url.pathname==='/GuildBase/data/players.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(servedMapping));}
 if(url.pathname==='/GuildBase/data/dungeons.json'){res.setHeader('Content-Type','application/json');return res.end(fs.readFileSync(path.join(root,'dungeons.json')));}
 if(url.pathname==='/GuildBase/service.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({api_url:null}));}
 const name={'/GuildBase/':'index.html','/GuildBase/app.js':'app.js','/GuildBase/styles.css':'styles.css','/GuildBase/favicon.svg':'favicon.svg'}[url.pathname];
 if(!name){res.statusCode=404;return res.end();}
 res.setHeader('Content-Type',name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.svg')?'image/svg+xml':'text/html');
 res.end(fs.readFileSync(path.join(root,'dist',name)));
});
const shotDir=process.env.QA_SCREENSHOT_DIR||os.tmpdir();
(async()=>{
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const url=process.env.LIVE_URL||`http://127.0.0.1:${server.address().port}/GuildBase/`;
 const live=!!process.env.LIVE_URL;
 const browser=await chromium.launch({executablePath:process.env.EDGE_EXECUTABLE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{
  for(const width of [320,390,1440]){
   const context=await browser.newContext({viewport:{width,height:1000}}),page=await context.newPage();
   const errors=[],failures=[];let requests=0;
   page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
   page.on('response',r=>{if(r.status()>=400)failures.push(`${r.status()} ${r.url()}`)});page.on('requestfailed',r=>{
    // Edge may cancel its duplicate favicon fetch during an explicit reload.
    if(r.url().endsWith('/favicon.svg')&&r.failure()?.errorText==='net::ERR_ABORTED')return;
    failures.push(`${r.failure()?.errorText} ${r.url()}`);
   });page.on('request',r=>{if(r.url().includes('/data/'))requests++});
   if(!live)await page.clock.install({time:new Date('2026-11-30T13:00:00Z')});
   const dataPromise=page.waitForResponse(r=>r.url().includes('data/site.json')).then(r=>r.json());
   await page.goto(url,{waitUntil:'networkidle'});const data=await dataPromise;await page.locator('#onboarding').waitFor();
   assert.equal(await page.locator('.navigation a').count(),7);
   await page.getByRole('button',{name:'Non ora',exact:true}).click();await page.reload({waitUntil:'networkidle'});await page.locator('#roster-count').filter({hasText:'personaggi'}).waitFor();
   assert.equal(await page.locator('#onboarding').isVisible(),false);
   await page.getByRole('button',{name:'Scegli i miei personaggi',exact:true}).click();await page.locator('#selection-form').waitFor();
   const chosen=personalMembers(data,data.members.slice(0,2).map(m=>String(m.id)));
   // Check lower level first: initial suggestion must follow the highest selected level.
   for(const member of [...chosen].reverse())await page.locator(`#selection-options input[value="${member.id}"]`).check();
   assert.equal(await page.locator('#main-choice').inputValue(),String(chosen[0].id));
   await page.locator('#main-choice').selectOption(String(chosen[1].id));
   await page.getByRole('button',{name:'Salva selezione',exact:true}).click();
   await page.getByRole('link',{name:'Home',exact:true}).click();
   assert.equal(await page.locator('#home-main .character-card').getAttribute('data-member-id'),String(chosen[1].id));
   await page.reload({waitUntil:'networkidle'});await page.locator('#home-main .character-card').waitFor();
   assert.equal(await page.locator('#home-main .character-card').getAttribute('data-member-id'),String(chosen[1].id));
   const beforeRequests=requests;
   await page.locator('#home-main [data-character-id]').click();await page.locator('#character-dialog[open]').waitFor();
   assert.equal(await page.getByRole('heading',{name:'Equipaggiamento',exact:true}).count(),1);
   await page.keyboard.press('Escape');assert.equal(await page.locator('#character-dialog').isVisible(),false);
   await page.getByRole('link',{name:'I miei personaggi',exact:true}).click();
   assert.equal(await page.locator('#selected-characters .character-card').count(),2);
   await page.getByRole('button',{name:'Modifica selezione e principale',exact:true}).click();
   await page.locator('#main-choice').selectOption(String(chosen[0].id));await page.getByRole('button',{name:'Salva selezione',exact:true}).click();
   await page.getByRole('link',{name:'Home',exact:true}).focus();await page.keyboard.press('Enter');
   assert.equal(await page.locator('#home-main .character-card').getAttribute('data-member-id'),String(chosen[0].id));
   await page.locator('#home-main [data-character-id]').click();await page.locator('#character-dialog[open]').waitFor();
   if(!live){assert.equal(await page.locator('.equipment-list li').count(),1);assert.match(await page.locator('.equipment-list').innerText(),/ID 25/);}
   await page.getByRole('button',{name:'Chiudi dettagli',exact:true}).click();
   if(!live)assert.equal(await page.locator('#today-feed .feed-item').count(),2);
   await page.getByRole('link',{name:'Novità della gilda',exact:true}).click();
   if(!live)assert.equal(await page.locator('#guild-feed .feed-item').count(),4);
   await page.getByRole('link',{name:'Panoramica gilda',exact:true}).click();
   assert.equal(await page.locator('#player-groups .character-card').count(),data.members.length);
   if(!live){await page.locator('.alts summary').click();assert.equal(await page.locator('.alts .character-card').first().isVisible(),true);}
   await page.locator('#guild-search').fill(data.members[0].name);assert.equal(await page.locator('#player-groups .character-card').count()>0,true);await page.locator('#guild-search').fill('');
   await page.getByRole('link',{name:'Professioni',exact:true}).click();
   if(!live){
    assert.equal(await page.locator('#profession-rankings-page').isVisible(),true);assert.equal(await page.locator('#craftables-page').isVisible(),false);
    await page.getByRole('link',{name:'Oggetti craftabili',exact:true}).click();
    assert.equal(new URL(page.url()).hash,'#professions/craftables');assert.equal(await page.locator('#craftables-page').isVisible(),true);
    const search=page.getByRole('searchbox',{name:'Cerca un oggetto craftabile'});
    assert.equal(await search.inputValue(),'');assert.equal(await page.locator('.craftable-row').count(),fixture.craftables.length);
    await search.fill('dagger');
    assert.equal(await page.locator('.craftable-row').count(),1);
    const craftable=await page.locator('.craftable-row').first().innerText();assert.ok(craftable.includes(fixture.members[0].name));assert.ok(craftable.includes(fixture.members[1].name));
    const itemName=page.locator('.craftable-name').first();assert.equal(await itemName.getAttribute('data-quality'),'RARE');
    assert.equal(await itemName.evaluate(el=>el.style.getPropertyValue('--quality-color')),'#0070dd');
    assert.match(craftable,/Raro/);assert.match(craftable,/2 × Copper Bar/);
    await search.fill('not present');assert.equal(await page.locator('.craftable-row').count(),0);
    await search.fill('');
    await page.getByRole('link',{name:'Punteggi',exact:true}).click();
    assert.equal(new URL(page.url()).hash,'#professions');assert.equal(await page.locator('#profession-rankings-page').isVisible(),true);
    const person=page.locator('.profession-person').first(),name=person.locator('.profession-person-name');
    assert.deepEqual((await person.locator(':scope > *').evaluateAll(nodes=>nodes.map(n=>n.className))).slice(0,3),['character-peek','profession-person-name','skill-score']);
    assert.equal(await name.evaluate(el=>el.style.getPropertyValue('--class-color')),fixture.members[0].class.color);
   }
   await page.locator('.character-peek').first().focus();await page.keyboard.press('Enter');assert.equal(await page.locator('.character-peek').first().getAttribute('aria-expanded'),'true');
   assert.equal(await page.locator('.view:visible').count(),1);
   assert.equal(await page.locator('.navigation a[aria-current=page]').count(),1);
   assert.equal(requests,beforeRequests,'navigation/details must not refetch data');
   for(const route of ['home','characters','news','guild','professions','dungeons','calendar']){
     await page.locator(`[data-route=${route}]`).click();await page.locator(`#view-${route}`).waitFor();assert.equal(await page.locator(`#view-${route}`).isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`overflow ${width}/${route}`);
   }
   await page.getByRole('link',{name:'Home',exact:true}).click();await page.locator('#content').focus();
   await page.goBack();await page.locator('#view-calendar').waitFor();await page.goForward();await page.locator('#view-home').waitFor();
   await page.screenshot({path:path.join(shotDir,`guildbase-${live?'live':'fixture'}-home-${width}.png`),fullPage:true});
   await page.getByRole('link',{name:'Panoramica gilda',exact:true}).click();await page.locator('#content').focus();
   await page.screenshot({path:path.join(shotDir,`guildbase-${live?'live':'fixture'}-guild-${width}.png`),fullPage:true});
   assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);await context.close();
   console.log(`PASS ${live?'published':'built fixture'} ${width}px: onboarding/dismissal, explicit main, edit/reload, seven views, details/ranking, keyboard, no overflow, no console/network errors`);
  }
  if(!live){
   for(const mode of ['legacy','malformed','blocked','absent','empty','baseline']){
    const context=await browser.newContext(),page=await context.newPage();
    await page.clock.install({time:new Date('2026-11-30T13:00:00Z')});
    if(mode==='legacy')await context.addInitScript(()=>localStorage.setItem('guildbase.characters.v1',JSON.stringify({version:1,ids:[1,'2'],dismissed:true})));
    if(mode==='malformed')await context.addInitScript(()=>localStorage.setItem('guildbase.characters.v1','{'));
    if(mode==='blocked')await context.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('blocked')}}));
    if(mode==='absent')await context.addInitScript(()=>localStorage.setItem('guildbase.characters.v1',JSON.stringify({version:2,ids:['missing'],mainId:'missing',dismissed:true})));
    if(mode==='empty'||mode==='baseline'){
     servedData={...fixture,events:[],history:{has_comparison:mode==='empty'}};
     await context.addInitScript(()=>localStorage.setItem('guildbase.characters.v1',JSON.stringify({version:2,ids:['1'],mainId:'1',dismissed:true})));
    }
    await page.goto(url);await page.locator('#roster-count').filter({hasText:'personaggi'}).waitFor();
    if(mode==='legacy')assert.equal(await page.locator('#home-main .character-card').getAttribute('data-member-id'),'1');
    if(mode==='absent')assert.match(await page.locator('#home-main').innerText(),/non sono nel roster/);
    if(mode==='malformed')assert.equal(await page.locator('#onboarding').isVisible(),true);
    if(mode==='empty'||mode==='baseline'){
     assert.match(await page.locator('#today-feed').innerText(),mode==='empty'?/Nessun incremento/:/Storico insufficiente/);
     await page.getByRole('link',{name:'Novità della gilda',exact:true}).click();assert.match(await page.locator('#guild-feed').innerText(),mode==='empty'?/Nessun incremento/:/Storico insufficiente/);
    }
    if(mode==='blocked'){
     await page.getByRole('link',{name:'Scegli i personaggi',exact:true}).click();await page.locator('#selection-options input').first().check();await page.getByRole('button',{name:'Salva selezione',exact:true}).click();assert.match(await page.locator('#preference-status').innerText(),/non consente il salvataggio/);
    }
    await context.close();servedData=fixture;console.log(`PASS compatibility and empty states: ${mode}`);
   }
   servedMapping={version:1,players:[]};const page=await browser.newPage();await page.goto(url+'#guild');await page.locator('#player-groups .character-card').first().waitFor();assert.equal(await page.locator('#player-groups .character-card').count(),fixture.members.length);await page.close();console.log('PASS all-unmapped roster remains discoverable');
  }
 }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
