// Optional interaction QA: NODE_PATH must point to an installed playwright-core.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const root = path.resolve(__dirname, '..');
const { professionGroups } = require('../web/app.js');
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/site.json'), 'utf8'));
fixture.history = { has_comparison: true };
fixture.events.forEach(e => { e.observed_at = '2026-11-30T12:00:00Z'; });
const groups = professionGroups(fixture);
for (const m of fixture.members) for (const key of ['primary_professions','secondary_professions'])
  for (const p of m[key]) p.name = groups.find(g=>g.id===String(p.id)).name;
let dataRequests = 0;
const server = http.createServer((req, res) => {
  if (req.url === '/GuildBase/data/site.json') { dataRequests++; res.setHeader('Content-Type','application/json'); return res.end(JSON.stringify(fixture)); }
  const file = {'/GuildBase/':'index.html','/GuildBase/app.js':'app.js','/GuildBase/styles.css':'styles.css'}[req.url];
  if (!file) { res.statusCode=404; return res.end(); }
  res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(fs.readFileSync(path.join(root,'web',file)));
});
(async () => {
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const url = `http://127.0.0.1:${server.address().port}/GuildBase/`;
  const browser = await chromium.launch({executablePath: process.env.EDGE_EXECUTABLE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
  try {
    for (const width of [320,390,1280]) {
      const context = await browser.newContext({ viewport:{width,height:900} });
      const page = await context.newPage();
      const errors=[]; page.on('pageerror',error=>errors.push(error.message));
      await page.clock.install({time:new Date('2026-11-30T13:00:00Z')});
      await page.goto(url); await page.locator('#personal-options input').first().waitFor();
      await page.locator('#personal-options input[value="1"]').check();
      await page.locator('#personal-options input[value="2"]').check();
      await page.getByRole('button',{name:'Salva selezione',exact:true}).click();
      assert.match(await page.locator('#personal-list .member-name').first().textContent(),/Muriz Zone/);
      await page.locator('#personal-list > details > summary').focus(); await page.keyboard.press('Enter');
      assert.equal(await page.locator('#personal-list .member-name').nth(1).isVisible(),true);
      await page.reload(); await page.locator('#personal-list .member-name').first().waitFor();
      assert.equal(await page.locator('#personal-picker').isVisible(),false);
      assert.equal(await page.locator('#today-list .timeline-item').count(),2);
      await page.getByRole('button',{name:'Modifica i miei personaggi',exact:true}).click();
      await page.locator('#personal-options input[value="1"]').uncheck();
      await page.locator('#personal-options input[value="3"]').check();
      await page.getByRole('button',{name:'Salva selezione',exact:true}).click();
      assert.match(await page.locator('#personal-list .member-name').first().textContent(),/Personaggio/);
      const beforeRequests=dataRequests;
      await page.locator('#tab-dashboard').focus(); await page.keyboard.press('ArrowRight');
      assert.equal(await page.locator('#tab-professions').getAttribute('aria-selected'),'true');
      const smith=page.locator('.profession-card').filter({has:page.locator('summary strong',{hasText:'Blacksmithing'})});
      assert.match(await smith.locator('summary').textContent(),/Muriz Zone, Wazza Gana/);
      await smith.locator('summary').focus(); await page.keyboard.press('Enter');
      assert.equal(await smith.locator('li').count(),2);
      assert.equal(await page.locator('.profession-card summary strong').filter({hasText:'Cooking'}).count(),1);
      assert.match(await page.locator('#profession-coverage').textContent(),/1 personaggi/);
      assert.equal(dataRequests,beforeRequests);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true,`overflow at ${width}`);
      await page.keyboard.press('Tab');
      await page.screenshot({path: process.env.QA_SCREENSHOT_DIR ? path.join(process.env.QA_SCREENSHOT_DIR,`professions-${width}.png`) : path.join(require('node:os').tmpdir(),`guildbase-professions-${width}.png`),fullPage:true});
      assert.deepEqual(errors,[]);
      await context.close();
      console.log(`PASS selection, reload, editing, alts, tabs, rankings, keyboard, no extra fetch, overflow at ${width}px`);
    }
    for (const mode of ['dismiss','malformed','blocked','absent']) {
      const context=await browser.newContext();
      if(mode==='malformed') await context.addInitScript(()=>localStorage.setItem('guildbase.characters.v1','{'));
      if(mode==='blocked') await context.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('blocked');}}));
      if(mode==='absent') await context.addInitScript(()=>localStorage.setItem('guildbase.characters.v1',JSON.stringify({version:1,ids:['missing'],dismissed:true})));
      const page=await context.newPage(); await page.goto(url); await page.locator('#roster-list .member-card').first().waitFor();
      if(mode==='absent') assert.match(await page.locator('#personal-list').textContent(),/non sono presenti/);
      else {
        assert.equal(await page.locator('#personal-picker').isVisible(),true);
        await page.getByRole('button',{name:'Non ora',exact:true}).click();
        if(mode==='dismiss') { await page.reload(); await page.locator('#roster-list .member-card').first().waitFor(); assert.equal(await page.locator('#personal-picker').isVisible(),false); }
        if(mode==='blocked') assert.match(await page.locator('#edit-personal').textContent(),/salvataggio non disponibile/);
      }
      await context.close(); console.log(`PASS preference recovery: ${mode}`);
    }
  } finally { await browser.close(); server.close(); }
})().catch(error=>{console.error(error); server.close(); process.exitCode=1;});
