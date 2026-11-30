// Read-only production acceptance. The user types the organizer key directly
// into a visible browser. The test never reads it or writes shared records.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
const api=process.env.PERSONAL_API_URL;
if(!api||new URL(api).protocol!=='https:'||!new URL(api).hostname.endsWith('.workers.dev'))throw Error('Set PERSONAL_API_URL to the personal Worker.');
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:false});let stage='anonymous guards';
 try{
  for(const headers of [{},{Authorization:'Bearer incorrect-test-key'},{'oai-authenticated-user-id':'forged','oai-authenticated-user-email':'forged@example.test'}])assert.equal((await fetch(api+'/admin/participants',{headers})).status,401);
  const page=await browser.newPage({viewport:{width:1050,height:850}});
  await page.goto(api+'/organizer');assert.equal(await page.locator('#management').isVisible(),false);
  async function note(text){await page.evaluate(text=>{const p=document.createElement('p');p.textContent=text;p.style.cssText='padding:16px;border:2px solid #b8dd72';document.body.prepend(p);},text);}
  await note('Collaudo in sola lettura: incolla la tua chiave privata e premi Accedi. Non verranno creati partecipanti o prenotazioni. La pagina verrà ricaricata una volta: accedi nuovamente per completare il controllo.');
  stage='first manual login';await page.locator('#management').waitFor({state:'visible',timeout:600000});assert.equal(await page.locator('#organizer-key').inputValue(),'');assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);console.log('PASS correct organizer key accepted; no key in browser storage.');
  await page.reload();assert.equal(await page.locator('#management').isVisible(),false);await note('Ricaricamento verificato: la chiave non è stata salvata. Incollala una seconda volta e premi Accedi per completare il collaudo.');
  stage='second manual login';await page.locator('#management').waitFor({state:'visible',timeout:600000});await page.getByRole('button',{name:'Esci',exact:true}).click();assert.equal(await page.locator('#management').isVisible(),false);assert.equal(await page.locator('#credential').inputValue(),'');await page.reload();assert.equal(await page.locator('#management').isVisible(),false);console.log('PASS personal production organizer: missing/wrong key and forged headers rejected; correct key, memory-only login, reload and logout verified. No records written.');
 }catch(_){console.error('Personal organizer acceptance failed at '+stage+'; private details suppressed.');process.exitCode=1;}finally{await browser.close();}
})();
