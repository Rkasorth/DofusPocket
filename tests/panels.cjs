/* Run with npm run test:panels after installing the Playwright Chromium shell. */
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
    await shot('panel-idle');
    await page.waitForFunction(()=>sent.some(x=>x.type==='archiScan'));
    if(process.argv[2]){
      const group=fs.readFileSync(process.argv[2]).toString('base64'),location=fs.readFileSync(process.argv[3]).toString('base64');
      const result=await page.evaluate(async({group,location})=>{
        const img=await Vision.group(group),reader=Vision.lines();
        const name=img?await reader.read(img,'6'):'Image absente';reader.stop();
        async function frame(hover){
          const seq=sent.filter(m=>m.type==='archiScan').at(-1).seq;
          await receive({type:'archiFrame',seq,game:'eni',x:181,y:201,logo:true,location,
            group:hover?group:sample([],380,180,16,'#ffae22')});
        }
        await frame(false);await new Promise(r=>setTimeout(r,1100));await frame(false);
        const initial=$('sightings').textContent;
        await new Promise(r=>setTimeout(r,1100));await frame(true);
        return [name,initial,$('sightings').textContent,sent.filter(m=>m.type==='chime').length];
      },{group,location});
      console.log(result);
      assert.match(result[1],/Flamme repérée/);assert.match(result[2],/Chevaustine le Reconstruit/);
      assert.match(result[2],/\[-6, -2\]/);assert.equal(result[3],1);
    }
    await $('settings').click();
    await $('transparent').check();
    await $('opacity').fill('55');
    assert.equal((await bridge('opacity')).arg,'55');
    await $('autoUpdate').uncheck();
    assert.equal((await bridge('updates')).arg,'off');
    await $('settings').click();
    const state=(phase,text,automatic=false)=>page.evaluate(data=>receive(data),
      {type:'updateState',phase,version:'1.11.0',text,automatic});
    const chip=$('version');
    await chip.click();
    assert.equal((await bridge('updates')).arg,'manual');
    await state('checking','Vérification sur GitHub…');
    assert.equal(await chip.innerText(),'Recherche…');
    assert.ok(await chip.isDisabled() && await $('checkUpdate').isDisabled());
    await state('current','DofusPocket est à jour.');
    assert.equal(await chip.innerText(),'À jour');
    await page.waitForFunction(v=>$('version').textContent===v,version);
    await chip.click();
    await state('error','Vérification impossible.');
    assert.equal(await chip.innerText(),'Réessayer');
    await chip.click();
    await state('available','v1.11.0 disponible.');
    assert.equal(await chip.innerText(),'Installer v1.11.0');
    assert.equal(await $('checkUpdate').textContent(),'Installer');
    await shot('update-available');
    await chip.click();
    assert.equal((await bridge('updates')).arg,'install');
    await state('downloading','Téléchargement…');
    assert.ok(await chip.isDisabled());
    await state('ready','v1.11.0 prête.');
    assert.equal(await chip.innerText(),'Relancer');
    page.once('dialog',d=>d.dismiss());
    await chip.click();
    assert.equal((await bridge('updates')).arg,'install');
    page.once('dialog',d=>d.accept());
    await chip.click();
    assert.equal((await bridge('updates')).arg,'restart');
    await state('current','DofusPocket est à jour.',true);
    assert.equal(await chip.innerText(),version);
    assert.ok(!await $('autoUpdate').isChecked());
    await $('mini').click();
    await page.setViewportSize({width:318,height:114});
    assert.equal((await bridge('layout')).arg,'mini');
    await shot('mini');
    await $('mini').click();
    await page.setViewportSize({width:424,height:554});
    await $('tabList').click();await $('paste').fill('17 x Bois.');await $('create').click();
    const popupEvent=page.waitForEvent('popup');
    await $('detach').click();
    const pane=await popupEvent;
    pane.on('pageerror',e=>errors.push(e.message));
    pane.setDefaultTimeout(5000);
    await pane.waitForSelector('#rows .item');
    await pane.locator('#rows input[type=checkbox]').first().check();
    const closed=pane.waitForEvent('close');
    await page.evaluate(()=>$('list').ownerDocument.getElementById('return').click());
    await closed;
    await page.waitForSelector('#rows .item');
    assert.equal(await page.locator('#rows input[type=checkbox]').first().isChecked(),true);
    await $('alertTab').click();
    assert.equal(await $('soundVolume').inputValue(),'70');
    if(process.argv[2]) assert.equal((await bridge('chime')).arg,'70');
    await $('soundVolume').fill('45');
    await $('testSound').click();
    assert.equal((await bridge('chime')).arg,'45');
    assert.equal(await $('soundPercent').textContent(),'45 %');
    await shot('alerts');
    await $('sound').uncheck();
    await page.reload();
    await page.waitForFunction(()=>sent.some(x=>x.type==='archiScan'));
    await $('alertTab').click();
    assert.equal(await $('sound').isChecked(),false);
    assert.equal(await $('soundVolume').inputValue(),'45');
    assert.equal(await bridge('chime'),undefined);
    await $('testSound').click();
    assert.equal((await bridge('chime')).arg,'45');
    await $('sound').check();
    await $('settings').click();await shot('config');
    assert.deepEqual(errors,[]);
    console.log('Modes, détachement, rattachement et commandes OK');
  }finally{await browser?.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
