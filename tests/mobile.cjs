const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch();
  try{
    const p=await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
    p.setDefaultTimeout(4000);
    let actions=[],active='10';
    const icons=await p.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=96;canvas.height=96;
      const g=canvas.getContext('2d');g.fillStyle='red';g.fillRect(0,0,96,96);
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
        revision:active==='10'?'one':null,
        icons:active==='10'&&req.headers()['x-ticket']!=='one'?Array.from({length:24},(_,i)=>i===10?icons:null):null,
        keys:[49,...Array(9).fill(0),561,2060,4109,...Array(11).fill(0),32],ticket:'once'}});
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
    assert.equal(await p.locator('#bar,#remember').count(),0);
    assert.equal(await p.locator('#slots img:visible').count(),1);
    assert.equal(await p.getByRole('button',{name:"Sort 12 · '"}).count(),1);
    assert.equal(await p.getByRole('button',{name:'Sort 13 · ^'}).count(),1);
    assert.equal(await eleventh.locator('img').evaluate(e=>e.naturalWidth),96);
    await eleventh.tap();await p.waitForFunction(()=>!busy);
    assert.equal(await eleventh.locator('img').evaluate(e=>e.naturalWidth),96);
    await p.tap('#slots button');
    await p.waitForFunction(()=>!busy);
    await p.tap('#end');await p.waitForFunction(()=>!busy);
    assert.deepEqual(actions,['/slot/10','/slot/0','/slot/24']);
    await p.tap('#team button:last-child');
    await p.waitForSelector('#slots button:disabled');
    assert.deepEqual(actions,['/slot/10','/slot/0','/slot/24','/focus/11']);
    assert.equal(await p.locator('#slots img:visible').count(),0);
    console.log('Association, sort, fin de tour en un appui, personnage KO OK');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
