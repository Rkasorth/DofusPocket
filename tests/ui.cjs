/* Run with npm run test:ui after installing the Playwright Chromium shell. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../app');
const server=require('node:http').createServer((req,res)=>{
  const target=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(!target.startsWith(root+path.sep)||!fs.existsSync(target)) return res.writeHead(404).end();
  res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.json':'application/json',
    '.css':'text/css','.svg':'image/svg+xml'})[path.extname(target)]||'application/octet-stream');
  fs.createReadStream(target).pipe(res);
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  let browser;
  const errors=[];
  try{
    browser=await chromium.launch();
    const context=await browser.newContext({viewport:{width:356,height:554},permissions:['clipboard-read','clipboard-write']});
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror',e=>{errors.push(e.message);console.log('Erreur',e.message);});
    page.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('data:')) errors.push(r.url());});
    page.on('console',m=>{if(m.type()==='error') console.log(m.text());});
    await page.addInitScript(()=>{
      window.sent=[];
      window.chrome=window.chrome||{};
      window.chrome.webview={postMessage(m){window.sent.push(m);},
        addEventListener(_,cb){window.receive=data=>cb({data});}};
      window.sample=(lines,w,h,size,background='#1d2c30',ink='#ffdf91')=>{
        const canvas=document.createElement('canvas');
        canvas.width=w;canvas.height=h;
        const ctx=canvas.getContext('2d');
        ctx.fillStyle=background;ctx.fillRect(0,0,w,h);
        ctx.font='bold '+size+'px Arial';ctx.fillStyle=ink;
        lines.forEach((t,i)=>ctx.fillText(t,20,32+i*42));
        return canvas.toDataURL('image/png').split(',')[1];
      };
    });
    fs.mkdirSync('test-results',{recursive:true});
    const shot=async name=>{await page.waitForTimeout(170);await page.screenshot({path:'test-results/'+name+'.png'});};
    const $=s=>page.locator('#'+s);
    const bridge=type=>page.evaluate(t=>sent.filter(x=>x.type===t).at(-1),type);
    await page.goto(origin+'/index.html');
    await page.waitForFunction(()=>sent.some(x=>x.type==='scan'));
    await shot('idle');
    await page.evaluate(async()=>{
      const seq=sent.filter(x=>x.type==='scan').at(-1).seq;
      await receive({type:'frame',seq,game:1,
        d:sample(['Cour du Bouftou Royal - Salle 2','[-32, 10]'],690,150,17),
        q:sample(["L'éternelle moisson","Le tour du monde","Le réveil de Pandala"],465,660,16,'#202429','#eef2e5')});
    });
    console.log('Lecture des images',await $('readback').textContent());
    assert.equal(await $('dungeonTitle').textContent(),'Cour du Bouftou Royal');
    assert.equal(await page.locator('#questList .guide').count(),3);
    await shot('recognized');
    await $('dungeonLink').click();
    assert.equal((await bridge('open')).arg,'cour-du-bouftou-royal.html');
    await page.locator('#questList button').first().click();
    assert.equal((await bridge('open')).arg,'leacuteternelle-moisson.html');
    await page.waitForFunction(()=>sent.filter(x=>x.type==='scan').length===2);
    await page.evaluate(async()=>{
      const seq=sent.filter(x=>x.type==='scan').at(-1).seq;
      await receive({type:'frame',seq,game:1,
        d:sample(['Cour du Bouftou Royal'],690,150,17),
        q:sample(['Le tour du monde'],380,155,15),
        j:sample(['Quêtes', "Naissance d'une vocation"],525,280,16,'#51412B','#ffffff')});
    });
    assert.deepEqual(await page.locator('#questList .guide span').allTextContents(),["Naissance d'une vocation","Le tour du monde"]);
    // Both guide lists remain usable while the new window is loading.
    const lastQuests=await page.locator('#questList .guide span').allTextContents();
    await page.evaluate(()=>receive({type:'active',game:2}));
    assert.equal(await $('dungeonTitle').textContent(),'Cour du Bouftou Royal');
    assert.deepEqual(await page.locator('#questList .guide span').allTextContents(),lastQuests);
    assert.equal(await $('qtip').isHidden(),true);
    await page.evaluate(async()=>{
      cancelScan(); inFlight=true;
      await receive({type:'frame',game:2,seq:cycle,d:sample([],350,50,17),q:sample([],410,100,16),
        j:sample(['Dofus Turquoise','Prérequis','Étapes'],540,215,20,'#213347','#ffffff')});
    });
    assert.equal(await $('dungeonTitle').textContent(),'Cour du Bouftou Royal');
    await page.locator('#eggGuide button').click();
    assert.equal((await bridge('open')).arg,'quecirctes-du-dofus-turquoise.html');
    await page.evaluate(async()=>{
      cancelScan();inFlight=true;
      await receive({type:'frame',game:2,seq:cycle,d:sample(['Astrub'],350,50,18),q:sample([],330,50,18),j:sample([],400,100,16)});
    });
    assert.equal(await $('dungeonTitle').textContent(),'Aucun donjon détecté');
    assert.equal(await $('eggGuide').isHidden(),true);
    // Two misses and a confirmed dungeon exit must not clear quests.
    assert.deepEqual(await page.locator('#questList .guide span').allTextContents(),lastQuests);
    await page.locator('#questList .guide').last().click();
    assert.equal((await bridge('open')).arg,'le-tour-du-monde.html');
    await page.evaluate(async()=>{
      cancelScan();inFlight=true;
      await receive({type:'frame',game:3,seq:cycle,d:sample([],350,50,18),q:sample(["L'éternelle moisson"],410,70,18)});
    });
    assert.deepEqual(await page.locator('#questList .guide span').allTextContents(),["L'éternelle moisson"]);
    await $('query').fill('royal');
    await shot('search');
    await $('query').fill('kardorim');
    await $('query').press('Enter');
    assert.equal((await bridge('open')).arg,'crypte-de-kardorim.html');
    await $('clear').click();
    await page.locator('#live button[data-pick="q"]').click();
    assert.equal((await bridge('pick')).arg,'q');
    await page.evaluate(()=>receive({type:'picked',kind:'q',region:{x:.6,y:.15,w:.2,h:.5}}));
    assert.deepEqual(await page.locator('#questList .guide span').allTextContents(),["L'éternelle moisson"]);
    await $('tabList').click();
    await $('paste').fill('- 1 x Tige de Bambouto.\\\n- 1 x Tête de mort.\n• 10 x Laine du Bouftou Royal.\n- 2 x Plume de Piou Bleu.');
    await $('create').click();
    assert.equal(await page.locator('.item').count(),4);
    await $('check0').check();
    const third=page.locator('.item input[type=number]').nth(2);
    await third.fill('3');
    await $('check2').check();
    await $('check2').uncheck();
    assert.equal(await third.inputValue(),'3');
    assert.equal(await $('left').textContent(),'10 à trouver');
    await $('copy').click();
    await page.waitForFunction(()=>document.getElementById('toast').textContent.includes('copiées'));
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'1 x Tête de mort.\n7 x Laine du Bouftou Royal.\n2 x Plume de Piou Bleu.');
    await $('pin').click();
    assert.equal((await bridge('pin')).arg,'off');
    await $('toggle').click();
    await page.reload();
    await page.waitForFunction(()=>document.getElementById('state').textContent.includes('pause'));
    assert.equal((await bridge('pin')).arg,'off');
    assert.equal(await bridge('scan'),undefined);
    await $('tabList').click();
    assert.equal(await third.inputValue(),'3');
    assert.equal(await $('check0').isChecked(),true);
    await shot('ticket');
    await $('add').click();
    await $('paste').fill('5 x Laine du Bouftou Royal.\n1 x <img src=x onerror=alert()>');
    await $('create').click();
    assert.equal(await page.locator('.item').count(),5);
    assert.equal(await page.locator('.item img').count(),0);
    assert.equal(await $('left').textContent(),'16 à trouver');
    await page.locator('.remove').last().click();
    await $('empty').click();await $('cancelClear').click();
    assert.equal(await page.locator('.item').count(),4);
    await $('empty').click();await $('yesClear').click();
    assert.equal(await page.locator('.item').count(),0);
    await shot('new-list');
    await $('settings').click();
    assert.match(await $('setQ').textContent(),/Personnalisée/);
    await shot('settings');
    await $('reset').click();
    await $('detect').check();
    await page.waitForFunction(()=>sent.some(x=>x.type==='scan'));
    assert.equal((await bridge('scan')).q,null);
    await $('tabGuides').click();
    await page.setViewportSize({width:316,height:410});
    for(const id of ['tabGuides','tabList','settings']) {
      await $(id).click();
      assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
      await shot('small-'+id);
    }
    const text=await page.evaluate(async()=>Vision.recognize(sample(['Le tour du monde'],310,45,18,'#eedec1','#252221'),'q',1));
    assert.match(text,/tour du monde/i);
    await $('tabStuff').click();
    assert.equal((await bridge('layout')).arg,'wide');
    await page.setViewportSize({width:802,height:900});
    await page.waitForFunction(()=>document.querySelectorAll('.piece').length===32);
    await $('bookLink').fill('https://d-bk.net/fr/d/test42');
    await $('loadBook').click();
    assert.equal((await bridge('book')).arg,'https://d-bk.net/fr/d/test42');
    // Local fixture with the same visible item markup as the public page.
    const fixture=await context.newPage();
    await fixture.route('**/*',r=>r.fulfill({status:204}));
    await fixture.setContent('<img alt="Dofus Ocre" src="/static/dist/items/23002-70.webp">'+
      '<div class="item"><img alt="Gelano" src="/static/dist/items/9047-70.webp"></div>'+
      '<div class="item"><img alt="Dofus Pourpre" src="/static/dist/items/23001-70.webp"></div>'+
      '<div class="item" hidden><img alt="Savant majeur" src="/static/dist/items/151072-70.webp"></div>');
    const data=await fixture.evaluate(fs.readFileSync(path.join(root,'readbook.js'),'utf8'));
    await fixture.close();
    assert.equal(data.length,2);
    await page.evaluate(page=>receive({type:'book',page}),data);
    assert.equal(await $('goalCount').textContent(),'2 / 16');
    await page.locator('.piece.target').nth(3).locator('button').first().click();
    await page.waitForFunction(()=>document.getElementById('toast').textContent.includes('Gelano'));
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'Gelano');
    await $('loadBook').click();
    await page.evaluate(()=>receive({type:'bookError'}));
    assert.equal(await $('goalCount').textContent(),'2 / 16');
    await page.evaluate(async()=>{
      cancelScan(); inFlight=true;
      await receive({type:'frame',seq:cycle,game:22,inv:sample([],800,600,20)});
    });
    assert.match(await $('state').textContent(),/Inventaire non visible/);
    await page.locator('.piece:not(.target)').nth(3).locator('.pen').click();
    await $('findItem').fill('Alliance Aerdala');
    await $('findItem').press('Enter');
    assert.equal(await $('liveCount').textContent(),'1 / 16');
    assert.equal(await $('delta').textContent(),'1');
    assert.match(await $('differences').textContent(),/Alliance AerdalaGelano/);
    await page.evaluate(()=>receive({type:'active',game:23}));
    assert.equal(await $('liveCount').textContent(),'0 / 16');
    assert.equal(await $('goalCount').textContent(),'2 / 16');
    await $('manualBook').click();
    await $('bookNames').fill('Gelano\nCoiffe du Chêne Mou\nDofus Turquoise');
    await $('applyNames').click();
    assert.equal(await $('goalCount').textContent(),'3 / 16');
    await $('tabGuides').click();
    assert.equal((await bridge('layout')).arg,'compact');
    await page.reload();
    await page.waitForFunction(()=>sent.some(x=>x.type==='scan'));
    await $('tabStuff').click();
    await page.waitForFunction(()=>document.getElementById('goalCount').textContent==='3 / 16');
    assert.equal(await $('liveCount').textContent(),'0 / 16');
    await $('clearGoal').click();await $('acceptDelete').click();
    assert.equal(await $('goalCount').textContent(),'0 / 16');
    await page.setViewportSize({width:590,height:490});
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth && document.getElementById('comparison').scrollWidth<=innerWidth));
    await shot('stuff-small');
    await $('pickHuz').click();
    await page.waitForFunction(()=>document.querySelectorAll('#huzLevel option').length===11);
    assert.equal(await page.locator('.huzResult').count(),0);
    assert.ok(await $('wealth').isHidden());
    await $('huzLevel').selectOption('199');
    assert.ok(await page.locator('.huzResult').count()>0 && await $('wealth').isHidden());
    await $('huzLevel').selectOption('200');
    await $('huzClasses').click();
    await page.locator('#classOptions input[value="12"]').check();
    await $('huzElements').click();
    await page.locator('#elementOptions input[value="terre"]').check();
    await page.locator('#elementOptions input[value="tank"]').check();
    await $('huzTitle').click();
    await $('huzBudget').press('End');
    assert.equal(await $('budgetName').innerText(),'Ultime');
    assert.equal(await $('wealth').getAttribute('data-tier'),'3');
    assert.ok(await page.evaluate(()=>document.getElementById('huz').scrollWidth<=document.getElementById('huz').clientWidth));
    await shot('huz-ultime');
    await $('huzSearch').fill('pandawa');
    await page.locator('.huzResult').first().click();
    assert.equal(await $('goalCount').innerText(),'16 / 16');
    const url=await $('bookLink').inputValue();
    assert.match(url,/^https:\/\/d-bk\.net\/fr\/d\/[a-zA-Z0-9_-]+$/);
    await $('visitBook').click();
    assert.equal((await bridge('visitBook')).arg,url);
    await page.reload();
    await $('tabStuff').click();
    await $('visitBook').waitFor({state:'visible'});
    assert.equal(await $('bookLink').inputValue(),url);
    await $('pickHuz').click();
    await $('huzRefresh').click();
    assert.ok(await bridge('refreshHuz'));
    await page.evaluate(()=>receive({type:'huz',content:null}));
    assert.match(await $('huzState').innerText(),/conservé/);
    await $('closeHuz').click();
    await $('manualBook').click();
    await $('bookNames').fill('Dofus de la Source\nDofus Émeraude\nGelano');
    await $('applyNames').click();
    assert.ok(await $('visitBook').isHidden());
    await page.evaluate(()=>{
      const readings=Inventory.slots.map(()=>({id:null,candidates:[]}));
      readings[3].id=0;
      Stuff.accept({readings,bag:[34577]});
      Stuff.accept({readings,bag:[]});
    });
    assert.equal(await page.locator('.piece .held').count(),1);
    assert.match(await page.locator('.piece .held').locator('..').textContent(),/Dofus de la Source/);
    await $('clearBag').click();
    assert.equal(await page.locator('.piece .held').count(),0);

    await $('tabParty').click();
    await page.setViewportSize({width:424,height:554});
    assert.ok(await $('partyStrip').isHidden() && await $('partyEmpty').isVisible());
    const people=[['Mon-Perso',7,'Eniripsa'],['Deux',9,'Crâ'],['Trois',12,'Pandawa'],['Quatre',21,'Bellaphone']];
    const members=people.map(([name,breed,label],i)=>({name,breed,label,id:String(i+1)}));
    const party=(windows,active='1',next=119)=>page.evaluate(msg=>receive(msg),
      {type:'party',active,windows,previous:118,next,enabled:true,issue:''});
    await party(members);
    const faces=page.locator('.face'),rows=page.locator('.member');
    assert.equal(await faces.count(),4);
    await page.waitForFunction(()=>[...document.querySelectorAll('.face img')].filter(i=>i.naturalWidth>0).length===4);
    assert.match(await $('activeName').textContent(),/Mon-PersoEniripsa/);
    await shot('rotation');
    await faces.nth(2).click();
    assert.equal((await bridge('focus')).arg,'3');
    await party(members,'3');
    assert.equal(await page.locator('.face[aria-current=true]').getAttribute('data-member'),'3');
    assert.ok(await rows.first().locator('.bump').first().isDisabled());
    await rows.first().locator('.bump').last().click();
    assert.deepEqual(await bridge('move'),{type:'move',arg:'1',target:'2'});
    // Native HTML5 drag/drop is disabled in WebView2. Drag with pointer
    // events from a name button and from the grip, without focusing the game.
    await page.evaluate(()=>document.addEventListener('dragstart',e=>e.preventDefault()));
    const focusCount=()=>page.evaluate(()=>sent.filter(x=>x.type==='focus').length);
    const clicks=await focusCount();
    await rows.last().locator('.identity').dragTo(rows.first().locator('.identity'));
    assert.equal(await focusCount(),clicks);
    assert.deepEqual(await bridge('move'),{type:'move',arg:'4',target:'1'});
    await rows.first().locator('.handle').dragTo(rows.nth(2));
    assert.deepEqual(await bridge('move'),{type:'move',arg:'1',target:'3'});
    await rows.last().dragTo(rows.first());
    assert.deepEqual(await bridge('move'),{type:'move',arg:'4',target:'1'});
    await $('keySettings').click();
    await $('keyNext').click();
    assert.equal((await bridge('binding')).arg,'on');
    await page.keyboard.press('F7');
    assert.ok(await $('confirmKey').isDisabled());
    await page.keyboard.press('Control+q');
    assert.equal(await $('boundKey').textContent(),'Ctrl + Q');
    await $('confirmKey').click();
    assert.deepEqual(await bridge('keys'),{type:'keys',arg:null,previous:118,next:593,enabled:true});
    await page.evaluate(()=>receive({type:'error',text:'Raccourci indisponible'}));
    assert.equal(await $('bindError').textContent(),'Raccourci indisponible');
    await page.keyboard.press('F9');
    await $('confirmKey').click();
    await party(members,'1',120);
    await page.evaluate(()=>receive({type:'keysSaved'}));
    assert.equal(await $('keyNext').textContent(),'F9');
    await $('keyPrev').click();
    await page.keyboard.press('Escape');
    assert.ok(await $('bindKey').isHidden());
    await page.waitForFunction(()=>sent.filter(x=>x.type==='binding').at(-1).arg==='off');
    await $('keysEnabled').click();
    assert.equal((await bridge('keys')).enabled,false);
    await $('tabParty').click();
    const large=Array.from({length:12},(_,i)=>({...members[i%4],id:String(i+1)}));
    await party(large,'12');
    await page.setViewportSize({width:400,height:410});
    await page.waitForFunction(()=>{
      const box=document.getElementById('faces').getBoundingClientRect();
      const active=document.querySelector('.face[aria-current=true]').getBoundingClientRect();
      return active.right<=box.right && active.left>=box.left && document.body.scrollWidth<=innerWidth;
    });
    await party([], '');
    assert.ok(await $('partyStrip').isHidden() && await $('partyEmpty').isVisible());
    assert.deepEqual(errors,[]);
    console.log('Guides, OCR, ticket, lecture du build, copie, comparaison, Huz, sac, déplacement, rotation et raccourcis validés.');
  } finally {
    if(browser) await browser.close();
    server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
