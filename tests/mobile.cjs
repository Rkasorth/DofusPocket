const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch();
  try{
    const p=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(4000);
    let actions=[],active='10';
    const icons=await p.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=480;canvas.height=80;
      const g=canvas.getContext('2d');g.fillStyle='red';g.fillRect(400,0,40,40);
      return canvas.toDataURL().split(',')[1];
    });
    await p.route('https://dofus.example.org/**',async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(req.method()==='GET')return route.fulfill({path:'app/'+(path.startsWith('/classes/')?path:'phone'+(path==='/'?'/index.html':path))});
      const key=req.headers()['x-pocket'];
      if(path==='/pair')return route.fulfill({json:{token:'session'},status:key==='000012345678'?200:401});
      assert.equal(key,'session');
      if(path==='/state')return route.fulfill({json:{active,members:[
        {id:'10',name:'Mon-Perso',breed:7},{id:'11',name:'Autre',breed:1,ko:true}],
        icons:active==='10'?icons:null,stored:active==='10',canStore:true,keys:[49,...Array(9).fill(0),561,...Array(13).fill(0),32],ticket:'once'}});
      assert.equal(req.headers()['x-ticket'],'once');
      actions.push(path);if(path==='/focus/11')active='11';
      return route.fulfill({json:{ok:true}});
    });
    await p.goto('https://dofus.example.org/#000012345678');
    await p.waitForSelector('#slots button');
    assert.equal(p.url(),'https://dofus.example.org/');
    assert.equal(await p.textContent('#name'),'Mon-Perso');
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const eleventh=p.getByRole('button',{name:'Sort 11 · Ctrl+1'});
    await eleventh.waitFor();
    assert.equal(await eleventh.locator('img').evaluate(e=>e.style.left),'-1000%');
    assert.equal(await eleventh.locator('img').evaluate(e=>e.naturalWidth),480);
    await eleventh.tap();await p.waitForFunction(()=>!busy);
    await p.tap('#remember');await p.waitForFunction(()=>!busy);
    await p.tap('#slots button');
    await p.waitForFunction(()=>!busy);
    await p.tap('#end');assert.deepEqual(actions,['/slot/10','/icons','/slot/0']);
    await p.tap('#end');await p.waitForFunction(()=>!busy);
    await p.tap('#team button:last-child');
    await p.waitForSelector('#slots button:disabled');
    assert.deepEqual(actions,['/slot/10','/icons','/slot/0','/slot/24','/focus/11']);
    assert.equal(await p.locator('#slots img:visible').count(),0);
    console.log('Association, sort, confirmation, personnage KO OK');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
