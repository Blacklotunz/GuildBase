// Read-only live checks; writes and midnight cases stay in isolated fixtures.
const {chromium}=require('playwright-core'),{check}=require('./dungeon-journey.cjs'),{go}=require('./ui-journey.cjs'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});try{
 for(const width of [320,390,1440])for(const theme of ['light','dark']){
  const c=await browser.newContext({viewport:{width,height:950},hasTouch:width<700,isMobile:width<700,colorScheme:theme}),p=await c.newPage(),errors=[],failed=[];p.on('pageerror',()=>errors.push('pageerror'));p.on('console',m=>{if(m.type()==='error')errors.push('console error')});p.on('response',r=>{if(r.status()>=400)failed.push(new URL(r.url()).pathname+':'+r.status())});
  await p.goto((process.env.LIVE_URL||'https://mbarisione.github.io/GuildBase/')+'#dungeons',{waitUntil:'networkidle'});const result=await check(p);assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);if(process.env.QA_SCREENSHOT_DIR){fs.mkdirSync(process.env.QA_SCREENSHOT_DIR,{recursive:true});for(const route of ['dungeons','calendar']){await go(p,route);await p.screenshot({path:path.join(process.env.QA_SCREENSHOT_DIR,`${route}-${theme}-${width}.png`),fullPage:true});}}console.log(JSON.stringify({width,theme,...result}));await c.close();
 }
 }finally{await browser.close();}})().catch(e=>{console.error(e.message);process.exitCode=1});
