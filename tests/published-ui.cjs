const {chromium}=require('playwright-core'),{check,go}=require('./ui-journey.cjs'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{for(const base of ['https://mbarisione.github.io/GuildBase/','https://guildbase-api.personal-migration.workers.dev/app/'])for(const width of [320,390,1440]){
  const c=await browser.newContext({viewport:{width,height:950},hasTouch:width<700,isMobile:width<700}),p=await c.newPage(),errors=[],failed=[];
  p.on('pageerror',()=>errors.push('pageerror'));p.on('console',m=>{if(m.type()==='error')errors.push('console error')});p.on('response',r=>{if(r.status()>=400)failed.push(new URL(r.url()).pathname+':'+r.status())});p.on('requestfailed',()=>failed.push('network failure'));
  await p.goto(base+'#auction',{waitUntil:'networkidle'});await p.waitForFunction(()=>state.data&&shared.catalog&&!shared.busy);
  if(!base.includes('/app/')){await go(p,'characters');await p.locator('#edit-selection').click();await p.locator('#selection-options input').first().check();await p.getByRole('button',{name:'Salva selezione',exact:true}).click();await p.locator('#selection-form').waitFor({state:'hidden'});}
  for(const theme of ['light','dark']){const current=await p.locator('html').getAttribute('data-theme');if(current!==theme)await p.locator('#theme-toggle').click();const result=await check(p);await go(p,'home');if(process.env.QA_SCREENSHOT_DIR){fs.mkdirSync(process.env.QA_SCREENSHOT_DIR,{recursive:true});await p.screenshot({path:path.join(process.env.QA_SCREENSHOT_DIR,`${base.includes('/app/')?'worker':'pages'}-${theme}-${width}.png`),fullPage:true});}console.log(JSON.stringify({base,width,theme,...result}));}
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);await c.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1});
