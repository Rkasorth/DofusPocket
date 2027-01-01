// Real touch events against a simulated paired widget. No game input.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch();
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:800,height:350}});
    const cdp=await p.context().newCDPSession(p);
    p.setDefaultTimeout(4000);
    let active='1',serial=0,proof='',ticket='',rejectKeep=false;
    const sent=[],errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('https://dofus.example.org/**',route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      const reply=json=>route.fulfill({json});
      if(req.method()==='GET')return route.fulfill({path:'app/phone'+(path==='/'?'/index.html':path)});
      if(path==='/pair')return reply({token:'test'});
      if(path==='/state'){
        ticket='t'+(++serial);
        return reply({active,members:[{id:'1',name:'A'},{id:'2',name:'B'}],keys:Array(26).fill(49),ticket});
      }
      const id=req.headers()['x-ticket'];
      sent.push(path);
      if(path==='/hold/keep'||path==='/hold/up'){
        if(!proof || id!==proof)errors.push('wrong hold identity');
        if(path==='/hold/up')proof='';
        return reply({ok:!rejectKeep});
      }
      if(!ticket || id!==ticket)errors.push('wrong action ticket');
      proof=ticket;ticket='';
      return reply({ok:true});
    });
    await p.goto('https://dofus.example.org/#123456789012');
    const idle=()=>p.waitForFunction(()=>!busy && !commands.length);
    const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    async function start(key){
      await idle();
      const r=await p.locator('#'+key).boundingBox();
      await touch('touchStart',{x:r.x+r.width/2,y:r.y+r.height/2});
      await p.waitForSelector('#'+key+'[aria-pressed=true]');
    }
    async function stop(event){
      const up=p.waitForRequest(r=>r.url().endsWith('/hold/up'));
      await event();
      await up;
      await idle();
    }
    await p.waitForSelector('#w');
    await start('w');
    await p.waitForRequest(r=>r.url().endsWith('/hold/keep'));
    await stop(()=>touch('touchEnd'));
    assert.deepEqual(sent.splice(0),['/hold/w','/hold/keep','/hold/up']);
    await start('z');
    await stop(()=>touch('touchMove',{x:2,y:2}));
    await touch('touchEnd');
    assert.deepEqual(sent.splice(0),['/hold/z','/hold/up']);
    await start('w');
    await stop(()=>touch('touchCancel'));
    await start('z');
    await stop(()=>p.evaluate(()=>window.dispatchEvent(new Event('blur'))));
    await touch('touchEnd');
    await start('w');
    await stop(async()=>{active='2';await p.evaluate(()=>sync());});
    await touch('touchEnd');
    await start('z');
    await stop(async()=>{rejectKeep=true;});
    await touch('touchEnd');
    await idle();
    assert.deepEqual(sent.filter(x=>x!=='/hold/keep'),['/hold/w','/hold/up','/hold/z','/hold/up','/hold/w','/hold/up','/hold/z','/hold/up']);
    assert.deepEqual(errors,[]);
    console.log('W/Z hold, keepalive, release, slide, cancellation, blur, focus and expiry OK');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
