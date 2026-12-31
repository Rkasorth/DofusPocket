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
    const version='v'+require('../package.json').version.replace(/\.0$/,'');
    assert.equal(await $('version').innerText(),version);
    assert.equal(await page.locator('footer #version + .status + #state').count(),1);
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
    await $("phoneOpen").click();
    await $("phoneHost").fill("dofus.example.org");
    await $("phoneEmail").fill("me@example.org");
    await $("phoneStart").click();
    assert.equal((await bridge("mobile")).keys.length,26);
    assert.equal((await bridge("mobile")).keys[25],81);
    await page.locator('#phoneBox details').nth(1).locator('summary').click();
    const journal=page.locator('#phoneKeys button').nth(25);
    await journal.click();await page.keyboard.press('Control+J');
    assert.equal((await bridge('mobileKeys')).keys[25],512+74);
    const slot11=page.locator('#phoneKeys button').nth(10);
    await slot11.click();await page.keyboard.press('Control+1');
    assert.equal((await bridge('mobileKeys')).keys[10],561);
    assert.equal(await slot11.locator('span').textContent(),'Ctrl + 1');
    await slot11.click();await page.keyboard.press('Escape');
    assert.equal(await slot11.locator('span').textContent(),'Ctrl + 1');
    assert(await $('phoneBox').isVisible());
    await slot11.click();await page.keyboard.press('Shift+Control+2');
    assert.equal((await bridge('mobileKeys')).keys[10],1586);
    await slot11.click();await page.keyboard.press('Delete');
    assert.equal((await bridge('mobileKeys')).keys[10],0);
    for(const [key,code,value,label] of [["'",'Minus',2060,"'"],['Dead','Equal',4109,'^'],['^','BracketLeft',4122,'^']]){
      await slot11.click();
      await slot11.dispatchEvent('keydown',{key,code,bubbles:true,cancelable:true});
      assert.equal((await bridge('mobileKeys')).keys[10],value);
      assert.equal(await slot11.locator('span').textContent(),label);
    }
    await page.evaluate(()=>Mobile.status({running:true,note:"Code",code:"000012345678"}));
    assert.match(await page.locator("#phonePair img").getAttribute("src"),/^data:image/);
    await $("phoneStop").click();await $("phoneClose").click();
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
    assert.equal(await $('buyCount').innerText(),'2');
    assert.equal(await page.locator('#buyList button').count(),2);
    assert.ok(await $('buyList').isVisible() && await $('clearLive').isDisabled());
    await page.locator('#buyList button').filter({hasText:'Gelano'}).click();
    await page.waitForFunction(()=>navigator.clipboard.readText().then(x=>x==='Gelano'));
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
    await page.locator('#buyPanel summary').click();
    assert.ok(await $('buyList').isHidden());
    await $('manualBook').click();
    await $('bookNames').fill('Gelano\nCoiffe du Chêne Mou\nDofus Turquoise');
    await $('applyNames').click();
    assert.equal(await $('goalCount').textContent(),'3 / 16');
    assert.equal(await $('buyCount').innerText(),'3');
    assert.ok(await $('buyList').isVisible());
    await $('tabGuides').click();
    assert.equal((await bridge('layout')).arg,'compact');
    await page.reload();
    await page.waitForFunction(()=>sent.some(x=>x.type==='scan'));
    await $('tabStuff').click();
    await page.waitForFunction(()=>document.getElementById('goalCount').textContent==='3 / 16');
    assert.equal(await $('liveCount').textContent(),'0 / 16');
    assert.equal(await $('buyCount').innerText(),'3');
    await $('clearGoal').click();await $('acceptDelete').click();
    assert.ok(await $('buyPanel').isHidden());
    assert.equal(await $('goalCount').textContent(),'0 / 16');
    await page.setViewportSize({width:590,height:490});
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth && document.getElementById('comparison').scrollWidth<=innerWidth));
    await shot('stuff-small');
    await $('pickHuz').click();
    await page.waitForFunction(()=>document.querySelectorAll('#huzLevel option').length===11);
    assert.equal(await page.locator('.huzResult').count(),0);
    assert.equal(await $('visitHuz').getAttribute('href'),'https://huzounet.fr/equipments');
    await $('visitHuz').click();
    assert.ok(await bridge('visitHuz'));
    assert.ok(await $('huz').isVisible());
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
    assert.equal(await $('buyCount').innerText(),'16');
    assert.ok(await $('buyList').isVisible());
    await shot('shopping-small');
    await page.setViewportSize({width:802,height:900});
    await shot('shopping');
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
    assert.equal(await $('buyCount').innerText(),'2');
    assert.doesNotMatch(await $('buyList').innerText(),/Dofus de la Source/);
    await $('clearBag').click();
    assert.equal(await page.locator('.piece .held').count(),0);
    assert.equal(await $('buyCount').innerText(),'3');
    await page.evaluate(()=>{
      const readings=Inventory.slots.map(()=>({id:null,candidates:[]}));
      readings[10].id=settings.goal[11];
      Stuff.accept({readings,bag:[34577]});
    });
    await page.locator('.piece:not(.target)').nth(3).locator('.pen').click();
    await $('findItem').fill('Gelano');
    assert.equal(await page.locator('#choices button').first().evaluate(b=>b.firstChild.textContent),'Gelano');
    await $('findItem').press('Enter');
    assert.equal(await $('buyCount').innerText(),'0');
    assert.equal(await $('liveCount').innerText(),'2 / 16');
    await $('clearLive').click();await $('cancelLive').click();
    assert.equal(await $('buyCount').innerText(),'0');
    const stale=await page.evaluate(()=>{cancelScan();inFlight=true;return cycle;});
    await $('clearLive').click();await $('acceptLive').click();
    await page.evaluate(seq=>receive({type:'frame',seq,game:'old',inv:''}),stale);
    assert.ok(await page.evaluate(seq=>cycle>seq && game!=='old',stale));
    assert.equal(await $('liveCount').innerText(),'0 / 16');
    assert.equal(await $('goalCount').innerText(),'3 / 16');
    assert.equal(await $('buyCount').innerText(),'3');
    assert.equal(await page.locator('.piece .held,.piece .worn').count(),0);
    assert.ok(await $('clearLive').isDisabled() && await $('clearBag').isDisabled());
    assert.ok(await $('buyList').isVisible());

    await $('tabParty').click();
    await page.setViewportSize({width:424,height:554});
    assert.ok(await $('partyStrip').isHidden() && await $('partyEmpty').isVisible());
    assert.ok(await $('closeGames').isHidden());
    const people=[['Mon-Perso',7,'Eniripsa'],['Deux',9,'Crâ'],['Trois',12,'Pandawa'],['Quatre',21,'Bellaphone']];
    const members=people.map(([name,breed,label],i)=>({name,breed,label,id:String(i+1)}));
    const party=(windows,active='1',next=119,rosterVersion=4)=>page.evaluate(msg=>receive(msg),
      {type:'party',active,windows,rosterVersion,previous:118,next,enabled:true,issue:''});
    await party(members);
    const faces=page.locator('.face'),rows=page.locator('.member');
    assert.equal(await faces.count(),4);
    await page.waitForFunction(()=>[...document.querySelectorAll('.face img')].filter(i=>i.naturalWidth>0).length===4);
    assert.match(await $('activeName').textContent(),/Mon-PersoEniripsa/);
    await shot('rotation');
    await page.evaluate(()=>{toggleAuto(true);window.sent=[];});
    await page.waitForFunction(()=>sent.some(x=>x.type==='combatScan'));
    await page.evaluate(async()=>{
      const seq=sent.find(x=>x.type==='combatScan').seq;
      await receive({type:'combatFrame',seq,game:'1',
        panel:sample(['Trois : -281 PV (mort).'],680,220,17,'#434762','#ff889a')});
    });
    await page.waitForFunction(()=>sent.some(x=>x.type==='ko'));
    assert.deepEqual(await bridge('ko'),{type:'ko',arg:'3',target:'Trois',enabled:true});
    const knockedOut=members.map(w=>({...w,ko:w.id==='3'}));
    await party(knockedOut);
    assert.equal(await faces.nth(2).innerText(),'KO');
    assert.equal(await rows.nth(2).locator('.koToggle').getAttribute('aria-pressed'),'true');
    await shot('combat');
    await $('closeGames').click();
    assert.equal(await $('closeGamesTitle').textContent(),'Fermer les 4 fenêtres DOFUS ?');
    assert.equal(await $('closeGamesNames').textContent(),'Mon-Perso · Deux · Trois · Quatre');
    assert.ok(await $('cancelCloseGames').evaluate(b=>b===document.activeElement));
    await shot('close-games');
    await page.keyboard.press('Escape');
    assert.ok(await $('closeGamesDialog').isHidden());
    await $('closeGames').click();
    await $('cancelCloseGames').click();
    await $('closeGames').click();
    await party(members.slice(0,1),'1',119,5);
    assert.ok(await $('closeGamesDialog').isHidden());
    assert.equal(await bridge('closeGames'),undefined);
    assert.equal(await $('closeGamesLabel').innerText(),'Fermer DOFUS');
    await party(knockedOut,'1',119,6);
    await $('closeGames').click();
    await party(knockedOut,'3',119,6);
    await $('confirmCloseGames').click();
    assert.deepEqual(await bridge('closeGames'),{type:'closeGames',arg:null,seq:6});
    await page.evaluate(()=>receive({type:'closeGamesResult',requested:3,failed:1}));
    assert.match(await $('toast').innerText(),/impossible pour 1 fenêtre/);
    assert.equal(await bridge('close'),undefined);
    // A KO does not block direct selection or corrections.
    await faces.nth(2).click();
    assert.equal((await bridge('focus')).arg,'3');
    await faces.nth(2).click({button:'right'});
    assert.deepEqual(await bridge('ko'),{type:'ko',arg:'3',target:'Trois',enabled:false});
    await $('finishFight').click();
    assert.equal((await bridge('finishFight')).type,'finishFight');
    await party(members,'3');
    assert.ok(await $('finishFight').isHidden());
    await rows.first().locator('.koToggle').click();
    assert.deepEqual(await bridge('ko'),{type:'ko',arg:'1',target:'Mon-Perso',enabled:true});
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
    assert.ok(await $('detectKo').isChecked());
    await $('detectKo').click();
    assert.equal(await page.evaluate(()=>settings.detectKo),false);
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
    await $('closeGames').click();
    assert.ok(await $('closeGamesDialog').evaluate(d=>d.clientHeight<=innerHeight && d.scrollWidth===d.clientWidth));
    await $('cancelCloseGames').click();
    await page.waitForFunction(()=>{
      const box=document.getElementById('faces').getBoundingClientRect();
      const active=document.querySelector('.face[aria-current=true]').getBoundingClientRect();
      return active.right<=box.right && active.left>=box.left && document.body.scrollWidth<=innerWidth;
    });
    await party([], '');
    assert.ok(await $('partyStrip').isHidden() && await $('partyEmpty').isVisible());
    await party(members);
    await page.setViewportSize({width:802,height:900});
    await $('tabProgress').click();
    await page.waitForSelector('.egg-card');
    assert.equal(await page.locator('.egg-card').count(),32);
    await page.locator('#questBody').getByText('Dofus Ocre',{exact:true}).click();
    assert.equal(await page.locator('.quest-state').count(),4);
    await page.locator('.quest-state').first().click();
    await $('eggsView').click();
    assert.equal(await page.locator('.egg-card.some').count(),1);
    await shot('progress');
    await $('scanQuests').click();
    await page.locator('#vaultActions .primary').click();
    const frameRequest=await bridge('scan');
    assert.equal(frameRequest.arg,'collection');
    assert.equal(frameRequest.target,'Mon-Perso');
    await page.evaluate(seq=>receive({type:'collectionFrame',game:'3',seq,inv:'invalid'}),frameRequest.seq);
    assert.ok(await page.locator('#vaultActions .primary').isDisabled());
    await $('closeVault').click();
    await page.waitForFunction(()=>!picking);
    await $('tabBank').click();
    // Simulate the pointer bridge with two stationary grids and a real OCR
    // tooltip. A repeated frame cannot advance the pointer a second time.
    const openHover=async(test=false)=>{
      await $('scanStock').click();
      await page.getByRole('button',{name:'Survol automatique'}).click();
      await page.getByRole('button',{name:test?'Tester une case':'Démarrer le survol'}).click();
      return bridge('hover');
    };
    const firstHover=await openHover();
    assert.equal(firstHover.arg,'start');
    assert.equal(firstHover.target,'Mon-Perso');
    const trace=await page.evaluate(async()=>{
      const c=document.createElement('canvas');c.width=1510;c.height=850;
      const ctx=c.getContext('2d');ctx.fillStyle='#34395a';ctx.fillRect(0,0,c.width,c.height);
      for(const panel of [40,1100]) for(let i=0;i<45;i++){
        const x=panel+(i%5)*68,y=120+Math.floor(i/5)*68;
        ctx.fillStyle='#9ba3bb';ctx.fillRect(x,y,61,61);
        ctx.fillStyle='#2f3143';ctx.fillRect(x+1,y+1,59,59);
        if(!i){ctx.fillStyle='#ff9ca1';ctx.fillRect(x+15,y+16,30,28);}
      }
      const raw=()=>c.toDataURL().split(',')[1];
      const inv=raw();
      ctx.fillStyle='#1c1d30';ctx.fillRect(572,50,387,220);
      ctx.fillStyle='#fff';ctx.font='bold 16px Arial';
      ctx.fillText('Plume de Piou Rose',686,82);
      ctx.font='14px Arial';ctx.fillText('Niveau 14  •  Plume',686,103);
      const tip=raw(),log=[];
      window.hoverFixture={inv,tip};
      let previous=0;
      for(let t=0;t<22;t++){
        const end=Date.now()+5000;
        let cmd;
        while(Date.now()<end){
          cmd=sent.filter(x=>x.type==='hover').at(-1);
          if(cmd.step>previous || cmd.arg==='finish') break;
          await new Promise(r=>setTimeout(r,20));
        }
        const {seq,step,arg}=cmd;
        if(arg==='finish'){log.push(arg);break;}
        if(step<=previous) throw Error('Survol bloqué');
        log.push(arg==='wheel'?(cmd.up?'up':'down'):arg==='slot'?cmd.target:arg);
        previous=step;
        const grid=arg==='start'||arg==='wheel';
        const msg={type:'hoverFrame',seq,step,game:'1',...(grid?{inv}:{tip})};
        await receive(msg);await receive(msg);
      }
      return log;
    });
    assert.deepEqual(trace,['start','up','up','up','bank','down','down','down','up','up','up','bag','down','down','down','finish']);
    assert.deepEqual(await page.locator('#vaultContent .item-title').allTextContents(),Array(2).fill('Plume de Piou Rose'));
    await $('closeVault').click();
    await page.waitForFunction(()=>!picking);
    // The bridge simulates two scrolled panels. Keep the real grid detector,
    // signatures and queue, replacing only the OCR and native mouse messages.
    await openHover();
    const trip=await page.evaluate(async()=>{
      const c=document.createElement('canvas');c.width=1510;c.height=850;
      const ctx=c.getContext('2d'),start={bank:3,bag:2},limit={bank:7,bag:4};
      const calls=[],visits=[],left={bank:40,bag:1100};
      const ids=[...Vault.catalog.values()].filter(x=>x.kind==='resource').slice(0,40).map(x=>x.id);
      const page=()=>{
        ctx.fillStyle='#34395a';ctx.fillRect(0,0,c.width,c.height);
        for(const place of ['bank','bag']){
          const x=left[place],pos=start[place];
          ctx.fillStyle='#9c9cee';
          for(const dx of [-2,182]) ctx.fillRect(x+dx,76,174,25);
          ctx.fillStyle='#fff';ctx.fillRect(x+357,121+Math.round(506*pos/limit[place]),7,98);
          for(let i=0;i<45;i++){
            const u=x+i%5*68,v=120+Math.floor(i/5)*68,line=pos+Math.floor(i/5);
            ctx.fillStyle='#9ba3bb';ctx.fillRect(u,v,61,61);
            ctx.fillStyle='#2f3143';ctx.fillRect(u+1,v+1,59,59);
            if(i%5===line%5){
              ctx.fillStyle=['#ff6010','#04cfee','#d9fc39'][Math.floor(line/5)%3];
              ctx.fillRect(u+15,v+18,30,26);
            }
          }
        }
        return c.toDataURL().split(',')[1];
      };
      const original=HoverReader.title;
      let missed=0,last=0,blank=false,refreshed=0;
      try{
        HoverReader.title=async(img,base,row)=>{
          const line=start[row.place]+Math.round((row.box[1]-150)/68);
          if(row.place==='bank' && [1,2].includes(line)) return {};
          return {result:{id:ids[line+(row.place==='bag'?20:0)],exact:true}};
        };
        for(let t=0;t<90;t++){
          const deadline=Date.now()+5000;
          let cmd;
          while(Date.now()<deadline){
            cmd=sent.filter(x=>x.type==='hover').at(-1);
            if(cmd.arg==='finish'||cmd.step>last) break;
            await new Promise(r=>setTimeout(r,10));
          }
          const {arg,target,up,seq,step,i}=cmd;
          if(arg==='finish') return {visits,missed,refreshed,calls,summary:$('vaultContent').innerText.split('\n')[0]};
          if(step<=last) throw Error('Défilement bloqué');
          last=step;
          const msg={type:'hoverFrame',seq,step,game:'1'};
          if(arg==='wheel'){
            const x=(i.x+i.w/2)*c.width;
            if(x<left[target] || x>left[target]+333) throw Error('Mauvaise grille');
            calls.push(target+(up?'-':'+'));
            // The first two downward ticks have no effect.
            if(target==='bank' && !up && missed<2) missed++;
            else start[target]=Math.max(0,Math.min(limit[target],start[target]+(up?-2:2)));
            if(target==='bank' && !up && start.bank===2 && !blank){
              blank=true;ctx.clearRect(0,0,c.width,c.height);
              msg.inv=c.toDataURL().split(',')[1];
            }
          }
          if(arg==='refresh') refreshed++;
          if(arg==='slot') visits.push(target+(start[target]+Math.round(((i.y+i.h/2)*c.height-150)/68)));
          if(['start','wheel','refresh'].includes(arg)) msg.inv ||= page();
          else msg.tip=window.hoverFixture.tip;
          await receive(msg);
        }
        throw Error('La fin des deux panneaux n’a pas été détectée');
      }finally{HoverReader.title=original;}
    });
    assert.deepEqual(trip.visits,[
      ...Array.from({length:16},(_,i)=>'bank'+i),
      ...Array.from({length:13},(_,i)=>'bag'+i)
    ]);
    assert.equal(trip.missed,2);
    assert.equal(trip.refreshed,1);
    assert.equal(trip.calls.filter(c=>c==='bank+').length,8);
    assert.match(trip.summary,/Banque · 16 cases \/ Sac · 13 cases/);
    assert.match(trip.summary,/2 cases sans nom confirmé/);
    assert.equal(await page.locator('#vaultContent .item-title').count(),27);
    await $('closeVault').click();
    await page.waitForFunction(()=>!picking);
    // Run the built-in one-cell test with an absent/late tooltip.
    // Even a plausible inventory icon must never stand in for the title.
    const simulateHover=async(appearsAt)=>{
      await openHover(true);
      const log=await page.evaluate(async appearsAt=>{
        const {inv,tip}=window.hoverFixture,log=[];
        let last=0;
        for(let i=0;i<6;i++){
          const end=Date.now()+4500;
          let cmd;
          while(Date.now()<end){
            cmd=sent.filter(x=>x.type==='hover').at(-1);
            if(cmd.arg==='finish'||cmd.step>last) break;
            await new Promise(resolve=>setTimeout(resolve,25));
          }
          const {arg,seq,step}=cmd;
          log.push(arg);
          if(arg==='finish') break;
          if(step<=last || arg==='wheel') throw Error('Test unitaire bloqué ou défilement inattendu');
          last=step;
          await receive({type:'hoverFrame',game:'1',seq,step,...(arg==='start'?{inv}:{tip:arg===appearsAt?tip:inv,cleared:arg==='retry'?inv:null})});
        }
        return log;
      },appearsAt);
      const text=await $('vaultContent').innerText();
      assert.match(text,/Aucun stock modifié/);
      assert.equal(await page.locator('.stock-card').count(),0);
      await $('closeVault').click();
      await page.waitForFunction(()=>!picking);
      return {log,text};
    };
    const absent=await simulateHover('never');
    assert.deepEqual(absent.log,['start','slot','wait','retry','finish']);
    assert.match(absent.text,/Aucune nouvelle infobulle/);
    assert.doesNotMatch(absent.text,/Plume de Piou Rose/);
    for(const when of ['wait','retry']){
      const late=await simulateHover(when);
      assert.deepEqual(late.log,['start','slot','wait',...(when==='retry'?['retry']:[]),'finish']);
      assert.match(late.text,/Plume de Piou Rose/);
    }
    const cancelled=await openHover();
    await $('closeVault').click();
    await page.waitForFunction(()=>!picking);
    await page.evaluate(({seq})=>receive({type:'hoverFrame',game:'1',seq,step:1,inv:'late'}),cancelled);
    assert.equal((await bridge('hover')).arg,'stop');
    assert.equal(await page.locator('.stock-card').count(),0);
    // Simulate the Windows capture bridge with a pair of grids, no coloured
    // filter headers and one occupied slot in each. Use the real stock worker.
    await $('scanStock').click();
    await page.locator('#vaultActions .primary').click();
    const stockRequest=await bridge('scan');
    assert.equal(stockRequest.arg,'collection');
    await page.evaluate(({seq})=>{
      // Exercise both review groups independently of changes to the icon catalogue.
      const observe=Accounts.observeStock;
      Accounts.observeStock=(seen,rows,gear)=>{
        Accounts.observeStock=observe;
        rows[0].confident=true;
        rows[1].confident=false;
        observe(seen,rows,gear);
      };
      const c=document.createElement('canvas');
      c.width=840;c.height=700;
      const ctx=c.getContext('2d');
      ctx.fillStyle='#34395a';ctx.fillRect(0,0,c.width,c.height);
      for(const panel of [40,460]) for(let i=0;i<45;i++){
        const x=panel+(i%5)*68,y=40+Math.floor(i/5)*68;
        ctx.fillStyle='#c5c6e5';ctx.fillRect(x,y,60,60);
        ctx.fillStyle='#64688a';ctx.fillRect(x+1,y+1,58,58);
        if(!i){ctx.fillStyle='#ffff72';ctx.fillRect(x+15,y+16,30,28);}
      }
      receive({type:'collectionFrame',seq,game:'1',inv:c.toDataURL().split(',')[1]});
    },stockRequest);
    await page.waitForFunction(()=>!document.querySelector('#vaultActions .primary').disabled);
    assert.match(await $('vaultContent').innerText(),/1 en banque et 1 dans le sac/);
    await page.locator('#vaultActions .primary').click();
    assert.equal(await page.locator('.scan-thumb').count(),2);
    assert.deepEqual(await page.locator('.review-group').allTextContents(),['À vérifier · 1','Reconnus · 1']);
    assert.deepEqual(await page.locator('#vaultContent input[aria-label="Inclure"]').evaluateAll(inputs=>inputs.map(x=>x.checked)),[false,true]);
    await $('closeVault').click();
    await page.waitForFunction(()=>!picking);
    await $('addStock').click();
    await page.locator('#vaultBox .lookup').fill('tige bambouto');
    await page.locator('#vaultBox .lookups button').first().click();
    await page.locator('#vaultBox .quantity').fill('42');
    await page.locator('#vaultActions .primary').click();
    await $('stockQuery').fill('bambouto');
    await page.locator('#stockBody button').filter({hasText:'Déplacer'}).first().click();
    await page.locator('#vaultBox select').last().selectOption('bank');
    await page.locator('#vaultBox .quantity').fill('17');
    await page.locator('#vaultActions .primary').click();
    assert.equal(await page.locator('.stock-count').innerText(),'42');
    assert.deepEqual(await page.locator('.loc-amount').allTextContents(),['25','17']);
    await party([]);
    await page.reload();
    await $('tabBank').click();
    await page.waitForSelector('.stock-card');
    await $('stockQuery').fill('tige');
    assert.equal(await page.locator('.stock-count').innerText(),'42');
    await $('whereStock').selectOption('bank');
    assert.equal(await page.locator('.stock-count').innerText(),'17');
    await $('clearStock').click();
    assert.match(await $('stockBody').innerText(),/Deux/);
    await shot('bank');
    await page.locator('[data-bank=portfolio]').click();
    await page.locator('#estateBody button').filter({hasText:'Estimer'}).first().click();
    await page.locator('#vaultBox input[aria-label="Prix unitaire"]').fill('100');
    await page.locator('#vaultActions .primary').click();
    await page.locator('#estateBody button').filter({hasText:'Kamas'}).first().click();
    await page.locator('#vaultBox input[aria-label="Kamas en poche"]').fill('321');
    await page.locator('#vaultActions .primary').click();
    assert.equal((await page.locator('.estate-hero strong').innerText()).replace(/\D/g,''),'4521');
    await shot('portfolio');
    await page.locator('[data-bank=radar]').click();
    await page.locator('#estateBody input[type=search]').fill('bouclier bontarien');
    await page.locator('#estateBody .lookups button').first().click();
    assert.ok((await $('estateBody').innerText()).includes('Cendres de Chause'));
    await page.locator('#estateBody .quantity').fill('2');
    assert.equal(await page.locator('.estate-hero strong').innerText(),'100 / 100 unités');
    await shot('radar');
    await page.locator('#estateBody button').filter({hasText:'Copier les manquants'}).click();
    await page.waitForFunction(async()=>(await navigator.clipboard.readText()).includes('28 x Cendres de Chause.'));
    await page.locator('[data-bank=activity]').click();
    await page.evaluate(()=>{
      const person=Object.keys(Vault.data.people)[0],drop={person,items:[{item:287,n:2,confident:true}]};
      for(let i=0;i<2;i++) MarketWatch.reward({at:51,outcome:'win'},[drop]);
    });
    assert.equal(await page.locator('#estateBody .stock-card').count(),1);
    const undo=page.locator('#estateBody .stock-card button').first();
    await undo.click();await undo.click();
    await page.locator('[data-bank=stock]').click();
    assert.equal(await page.locator('.stock-count').innerText(),'42');
    await $('tabProgress').click();
    assert.equal(await page.locator('.egg-card.some').count(),1);
    // Simulate a fresh WebView profile restored from the native backup.
    const raw=await page.evaluate(()=>{const raw=localStorage.getItem(Accounts.key);localStorage.removeItem(Accounts.key);return raw;});
    await page.addInitScript(value=>window.pocketArchive=value,raw);
    await page.reload();
    await $('tabBank').click();
    await page.waitForSelector('.stock-card');
    assert.equal(await page.locator('.stock-count').innerText(),'42');
    assert.equal(await page.evaluate(()=>localStorage.getItem(Accounts.key)),raw);
    await $('tabGuides').click();
    await $('query').fill('Cour du Bouftou Royal');
    await page.locator('#results .related').first().click();
    assert.match(await $('errandBody').innerText(),/Revenons à nos bouftons/);
    assert.ok(await page.locator('#errandBody .cart').count()>=2);
    await shot('dungeon-quests');
    await page.locator('#errandBody .vline').filter({hasText:'Revenons à nos bouftons'}).locator('.cart').click();
    const request=await bridge('requirements');
    assert.equal(request.arg,'revenons-a-nos-bouftons.html');
    await page.evaluate(seq=>receive({seq,type:'requirements',
      section:'À prévoir :</strong><ul><li>3 x Tête de mort.</li></ul><ul><li>15 x Tige de Bambouto.</li></ul>'}),request.seq);
    assert.match(await $('errandBody').innerText(),/Tête de mort/);
    assert.doesNotMatch(await $('errandBody').innerText(),/Tige de Bambouto/);
    await page.locator('#errandActions button').filter({hasText:'‹ Quêtes'}).click();
    await page.waitForSelector('#errandBody .cart');
    await $('closeErrand').click();
    await $('query').fill('Regrets d’éternailes');
    await page.locator('#results .cart').first().click();
    await page.locator('#errandBody .quantity').fill('4');
    assert.match(await $('errandBody').innerText(),/42 en stock/);
    await shot('shopping');
    await page.locator('#errandActions .primary').click();
    await page.locator('#rows .copyItem').first().click();
    await page.waitForFunction(async()=>await navigator.clipboard.readText()==='Tige de Bambouto');
    assert.equal(await $('check0').isChecked(),false);
    assert.equal(await $('left').innerText(),'4 à trouver');
    await $('tabGuides').click();
    await page.locator('#results .cart').first().click();
    await page.locator('#errandBody input[type=checkbox]').first().check();
    await page.locator('#errandActions .primary').click();
    assert.equal(await $('check0').isChecked(),true);
    assert.equal(await page.locator('#rows .item input[type=number]').first().inputValue(),'5');
    await $('sessionLink').click();
    await $('chronoAction').click();
    assert.ok(await $('newSession').isDisabled());
    await $('chronoAction').click();
    await page.locator('#vaultContent select').first().selectOption('win');
    await page.locator('#vaultContent select').nth(1).selectOption('cour-du-bouftou-royal.html');
    await page.locator('#vaultContent select').last().selectOption('boss');
    await page.locator('#vaultContent input').fill('00:57');
    await page.locator('#vaultActions .primary').click();
    await page.locator('[data-stat=records]').click();
    assert.match(await $('sessionLog').innerText(),/Cour du Bouftou Royal · Boss/);
    assert.match(await $('sessionLog').innerText(),/00:57/);
    await shot('records');
    await $('newSession').click();
    await page.locator('#vaultActions .primary').click();
    await page.reload();
    await page.waitForFunction(()=>guides.length>1500);
    await $('sessionLink').click();
    await page.locator('[data-stat=history]').click();
    assert.match(await $('sessionLog').innerText(),/1 victoire/);
    await page.locator('[data-stat=records]').click();
    assert.match(await $('sessionLog').innerText(),/00:57/);
    await page.evaluate(async()=>{
      const c=document.createElement('canvas');c.width=460;c.height=325;
      const ctx=c.getContext('2d');ctx.fillStyle='#414465';ctx.fillRect(0,0,c.width,c.height);
      ctx.font='bold 14px Arial';
      let y=80;
      for(const t of ['Quête terminée : [Bien débuter]',"Vous avez gagné 32 005 points d’expérience.",
        'Vous avez gagné 750 kamas.','Succès déverrouillé : [Voyage]','Vous avez gagné 2 345 kamas.']){
        ctx.fillStyle='#efefff';ctx.fillText('[14:01]',27,y);
        ctx.fillStyle='#fff349';ctx.fillText(t,28+ctx.measureText('[14:01] ').width,y);y+=19;
      }
      const panel=c.toDataURL().split(',')[1];
      for(let i=0;i<2;i++) Session.observe(await Combat.inspect({panel,log:panel},[]),'Un',Date.now());
    });
    await page.locator('[data-stat=rewards]').click();
    assert.equal(await page.locator('#sessionLog .vline').count(),2);
    const stats=await page.locator('#metrics b').allTextContents();
    assert.deepEqual(stats.slice(-2).map(t=>t.replace(/\D/g,'')),['32005','3095']);
    await shot('rewards');
    await page.locator('#sessionLog .mini').first().click();
    await page.locator('#vaultContent input').last().fill('100');
    await page.locator('#vaultActions .primary').click();
    assert.equal(await page.locator('#metrics b').last().innerText(),'850');
    await $('tabProgress').click();
    await $('questQuery').fill('dofus veilleurs');
    await page.waitForSelector('.egg-card img');
    assert.equal(await page.locator('.egg-card').count(),1);
    await page.getByText('Dofus des Veilleurs',{exact:true}).click();
    assert.equal(await page.locator('#questBody tbody tr').count(),15);
    await $('eggsView').click();
    assert.equal(await page.locator('.egg-card .relic-art').count(),32);
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('.egg-card img')).every(img=>img.naturalWidth>0));
    await $('huntsView').click();
    await page.waitForSelector('.hunt-row');
    assert.equal(await page.locator('.hunt-zone').count(),119);
    assert.equal(await page.locator('.hunt-row').evaluateAll(a=>new Set(a.map(x=>x.dataset.monster)).size),306);
    assert.equal(await page.locator('.hunt-zone h3').first().evaluate(e=>e.firstChild.textContent),'Aerdala');
    await $('questQuery').fill('Arakule la Revancharde');
    assert.equal(await page.locator('.hunt-row').count(),3);
    await page.locator('.hunt-row input[type=checkbox]').first().check();
    assert.equal(await page.locator('.hunt-row input:checked').count(),3);
    assert.equal(await $('huntTotal').innerText(),'1');
    await $('huntZone').selectOption('Milifutaie');
    assert.equal(await page.locator('.hunt-row input:checked').count(),1);
    await page.locator('.hunt-row input[type=checkbox]').uncheck();
    await $('huntZone').selectOption('');
    await $('questQuery').fill('arachitik');
    await page.locator('.hunt-row input[type=checkbox]').check();
    await page.locator('.hunt-row .mini').last().click();
    assert.equal(await $('huntTotal').innerText(),'2');
    assert.equal(await $('huntExtras').innerText(),'1');
    assert.equal(await $('huntOcre').innerText(),'1 / 286');
    await $('questQuery').fill('');
    await $('huntZone').selectOption('vulkania');
    assert.equal(await page.locator('.hunt-row').evaluateAll(a=>new Set(a.map(x=>x.dataset.monster)).size),20);
    await $('huntZone').selectOption('');
    await shot('hunts');
    await page.reload();
    await $('tabProgress').click();await $('huntsView').click();
    await page.waitForSelector('.hunt-row');
    await $('huntStatus').selectOption('extra');
    assert.equal(await page.locator('.hunt-row .quantity').inputValue(),'2');
    await page.locator('.hunt-row input[type=checkbox]').click();
    assert.equal(await page.locator('.hunt-row').count(),0);
    assert.equal(await $('huntTotal').innerText(),'0');
    await $('tabBank').click();
    await $('stockQuery').fill('bambouto');
    await page.locator('#stockBody .stock-card .mini').first().click();
    await page.locator('#vaultBox select').first().selectOption({index:0});
    await page.locator('#vaultBox select').last().selectOption('bank');
    await page.locator('#vaultBox .quantity').fill('3');
    await page.locator('#vaultActions .primary').click();
    assert.equal(await page.locator('.stock-count').innerText(),'45');
    const beforeWipe=await page.evaluate(()=>Vault.data);
    await $('whereStock').selectOption('bank');
    await $('stockQuery').fill('absent');
    assert.equal(await page.locator('.stock-card').count(),0);
    await $('wipeStock').click();
    assert.match(await $('vaultContent').innerText(),/45 unités/);
    await shot('clear-stocks');
    await page.getByRole('button',{name:'Annuler',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>Vault.data),beforeWipe);
    await $('wipeStock').click();
    await page.locator('#vaultActions .destructive').click();
    assert.equal((await bridge('saveAccounts')).resetStock,true);
    assert.equal(await $('stockQuery').inputValue(),'');
    await page.reload();
    await page.waitForFunction(()=>Vault.journal);
    await $('tabBank').click();
    assert.ok(await $('wipeStock').isDisabled());
    assert.equal(await page.locator('.stock-card').count(),0);
    assert.deepEqual(await page.evaluate(()=>Vault.data.moves),beforeWipe.moves);
    assert.deepEqual(await page.evaluate(()=>Object.keys(Vault.data.people)),Object.keys(beforeWipe.people));
    await $('settings').click();
    await $('hareOn').check();
    await $('tabGuides').click();
    await page.waitForSelector('#hareCard');
    await page.evaluate(()=>{window.hareShot=(percent,playing=true)=>{
      const heart=document.createElement('canvas');heart.width=60;heart.height=42;
      const ctx=heart.getContext('2d');
      ctx.fillStyle='#bb374a';ctx.fillRect(0,0,60,42);
      ctx.font='bold 14px Arial';ctx.fillStyle='white';ctx.textAlign='center';
      ctx.fillText(percent+'%',30,26);
      const b=document.createElement('canvas');b.width=120;b.height=32;
      const g=b.getContext('2d');g.fillStyle='#ffe200';g.fillRect(0,0,120,32);
      if(playing){g.fillStyle='white';g.fillRect(25,12,70,8);}
      const panel=document.createElement('canvas');panel.width=180;panel.height=100;
      const p=panel.getContext('2d');p.fillStyle='#fe1563';p.fillRect(90,50,4,30);p.fillRect(111,50,4,30);
      return {heart:heart.toDataURL().split(',')[1],turn:b.toDataURL().split(',')[1],
        panel:panel.toDataURL().split(',')[1]};
    };});
    const hover=async(percent,id='1',fighting=true)=>page.evaluate(async ({percent,id,fighting})=>{
      await Harebourg.frame(hareShot(percent),
        {name:'Test-'+id,id},{fighting},()=>true);
    },{percent,id,fighting});
    await hover(90);
    assert.equal(await $('hareAngle').innerText(),'90° horaire');
    assert.equal((await bridge('hare')).turns,3);
    await hover(50);
    assert.equal(await $('hareAngle').innerText(),'90° horaire');
    await $('hareMore').click();
    assert.equal((await bridge('hare')).turns,0);
    await $('hareLess').click();
    await $('hareAction').selectOption('impact');
    assert.equal((await bridge('hare')).turns,1);
    await hover(89,'2');
    assert.equal((await bridge('hare')).turns,3);
    await $('hareValue').selectOption('2');
    assert.equal((await bridge('hare')).turns,2);
    await hover(45);
    assert.equal(await $('hareDetail').innerText(),'Test-1 · 45 % au début du tour');
    await hover(0,'1',false);
    assert.equal((await bridge('hare')).enabled,false);
    // Leave the normal combat request unanswered. A turn must still arm
    // the shortcut immediately and use the HP visible at turn start.
    await page.evaluate(()=>{window.sent=[];});
    await party(members);
    const nextScan=async prev=>{
      await page.waitForFunction(seq=>sent.some(m=>m.type==='hareScan' && m.seq>seq),prev);
      return (await bridge('hareScan')).seq;
    };
    const reply=(seq,percent,playing,game='1')=>page.evaluate(({seq,percent,playing,game})=>{
      receive({type:'hareFrame',seq,game,...hareShot(percent,playing)});
    },{seq,percent,playing,game});
    let ticket=await nextScan(0);
    await reply(ticket,90,false);
    ticket=await nextScan(ticket);
    assert.equal((await bridge('hare')).armed,true);
    assert.equal((await bridge('hare')).enabled,false);
    await reply(ticket,90,false);
    await page.waitForFunction(()=>sent.some(m=>m.type==='combatScan'));
    ticket=await nextScan(ticket);
    await reply(ticket,45,true);
    await page.waitForFunction(()=>$('hareDetail').textContent.includes('45 %') && $('hareDetail').textContent.includes('Mon-Perso'));
    assert.ok(await page.evaluate(()=>sent.some(m=>m.type==='hare' && m.armed && m.playing && !m.enabled)));
    assert.equal((await bridge('hare')).turns,2);
    ticket=await nextScan(ticket);
    assert.equal((await bridge('hareScan')).enabled,false);
    await page.evaluate(()=>receive({type:'active',game:'2'}));
    const nextTicket=await nextScan(ticket);
    await reply(ticket,90,false);
    await reply(nextTicket,89,true,'2');
    await page.waitForFunction(()=>$('hareDetail').textContent.includes('Deux · 89 %'));
    assert.equal((await bridge('hare')).turns,3);
    ticket=await nextScan(nextTicket);
    await $('hareOff').click();
    await reply(ticket,90,true);
    assert.equal((await bridge('hare')).armed,false);
    assert.ok(await $('hareCard').isHidden());
    assert.deepEqual(errors,[]);
    console.log('Guides, OCR, courses de quête, copie, builds, Huz, stock, rotation, raccourcis, sessions, gains, archimonstres, Harebourg et records validés.');
  } finally {
    if(browser) await browser.close();
    server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
