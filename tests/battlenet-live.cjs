// Interactive real-user pilot. Never reads passwords, organizer keys, Blizzard
// tokens or session cookie values. No synthetic production bookings are made.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const api=process.env.PERSONAL_API_URL||'https://guildbase-api.personal-migration.workers.dev';
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:false});
 const context=await browser.newContext({viewport:{width:1100,height:950}}),page=await context.newPage();let stage='login',cookieBlocking=false;
 const trace=[];context.on('response',response=>{const url=new URL(response.url());if(url.hostname===new URL(api).hostname){const record={path:url.pathname,status:response.status()};trace.push(record);if(response.status()>=400)console.log('Account HTTP '+response.status()+' '+url.pathname);if(url.pathname==='/auth/battlenet/callback'){const location=response.headers()['location'];if(location){const code=new URLSearchParams(new URL(location).hash.split('?')[1]).get('login');if(/^[a-z_0-9]{1,80}$/.test(code||''))console.log('Callback result: '+code);}}}});
 try{
  const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');
  try{await cdp.send('Network.setCookieControls',{enableThirdPartyCookieRestriction:true,disableThirdPartyCookieMetadata:true,disableThirdPartyCookieHeuristics:true});cookieBlocking=true;}catch(_){}
  await page.goto(api+'/app/#account',{waitUntil:'networkidle'});
  console.log('ACTION: use Accedi con Battle.net in this browser and complete your personal Battle.net consent.');
  await page.waitForFunction(()=>typeof shared!=='undefined'&&shared.me?.account_id,{},{timeout:900000});
  const initial=await page.evaluate(()=>({accountId:shared.me.account_id,organizer:shared.me.organizer,ownership:shared.me.ownership,characterCount:shared.me.character_ids.length,bootstrap:shared.me.bootstrap_available}));
  const report={identity_login:true,third_party_cookies_blocked:cookieBlocking,ownership:initial.ownership,verified_guild_characters:initial.characterCount,organizer_before_confirmation:initial.organizer};
  assert.equal(await page.evaluate(()=>document.cookie.includes('__Host-guildbase-session')),false);
  await page.reload({waitUntil:'networkidle'});await page.waitForFunction(()=>typeof shared!=='undefined'&&!!shared.me?.account_id);
  assert.equal(await page.evaluate(()=>shared.me.account_id),initial.accountId);report.reload_persistent=true;
  console.log('PASS real identity login and first-party session persistence; third-party blocking: '+cookieBlocking);
  console.log('Forever discovery: '+initial.ownership?.outcome+'; HTTP '+initial.ownership?.http_status+'; verified guild characters '+initial.characterCount);
  assert.equal(initial.organizer,false);assert.equal(initial.bootstrap,false);
  report.organizers_disabled=true;
  report.preferences=(await page.evaluate(()=>shared.me.preferences));
  fs.mkdirSync(path.resolve('state'),{recursive:true});fs.writeFileSync(path.resolve('state/battlenet-live-report.json'),JSON.stringify(report,null,2));
  console.log('PASS member account without organizer privileges. Safe live report saved without credentials.');
  // Keep the user's session visible for choosing their actual characters.
  await page.waitForTimeout(30000);
 }catch(_){console.error('Live Battle.net check stopped at '+stage+'; private details suppressed.');process.exitCode=1;}
 finally{fs.mkdirSync(path.resolve('state'),{recursive:true});fs.writeFileSync(path.resolve('state/battlenet-safe-trace.json'),JSON.stringify(trace,null,2));await browser.close();}
})();
