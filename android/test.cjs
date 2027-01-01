const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch();
 try{
  const p=await browser.newPage({viewport:{width:800,height:310},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(4000);
  const actions=[];
  let active='1',pairs=0;
  const images=Array.from({length:24},(_,i)=>fs.readFileSync('app/classes/'+(i%18+1)+'.png').toString('base64'));
  await p.route('https://dofus.example.org/**',route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   if(path==='/phone.css')return route.fulfill({path:'dist/android/assets/phone.css'});
   if(req.method()==='GET')return route.fulfill({path:'app/'+(path.startsWith('/classes/')?path:'phone'+(path==='/'?'/index.html':path))});
   if(path==='/pair'){pairs++;return route.fulfill({json:{token:'test'}});}
   if(path==='/state')return route.fulfill({json:{
    members:['Melyne-Saan','Opium-Mellan','Psyka-Ashwa','Nagros-Yessic'].map((name,i)=>({name,id:String(i+1),breed:[7,17,12,21][i]})),
    active,keys:Array.from({length:25},(_,i)=>i<10?49+i%9:512+49+i%9),life:images[3],
    revision:active,icons:req.headers()['x-ticket']===active?null:images,ticket:'ready'}});
   assert.equal(req.headers()['x-ticket'],'ready');
   actions.push(path);if(path==='/focus/3')active='3';
   return route.fulfill({json:{}});
  });
  await p.goto('https://dofus.example.org/');
  await p.fill('#pin','000011112222');await p.tap('#join');
  await p.waitForSelector('#slots button');
  for(const [width,height] of [[800,310],[640,255],[740,290],[915,355],[390,730],[800,310]]){
   await p.setViewportSize({width,height});
   await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
   const layout=await p.evaluate(()=>({
    w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight,
    count:document.querySelectorAll('#slots button').length,
    size:document.querySelector('#slots button').offsetWidth,
    bottom:document.querySelector('#slots').getBoundingClientRect().bottom
   }));
    const [q,esc,prev,next]=await p.locator('#switch button').evaluateAll(btns=>
      btns.map(b=>{const {x,y,bottom}=b.getBoundingClientRect();return {x,y,bottom};}));
    assert(q.y===esc.y && q.bottom<=prev.y && q.x===prev.x && esc.x===next.x);
   const tools=await p.locator('#editing button').evaluateAll(btns=>btns.map(b=>{
     const {x,y,width,height}=b.getBoundingClientRect();
     return [b.id,document.elementFromPoint(x+width/2,y+height/2)?.id,y];
   }));
   assert.deepEqual(tools.map(t=>t.slice(0,2)),['paste','copy','enter','w','z'].map(id=>[id,id]));
   assert(tools.every(t=>t[2]===tools[0][2]));
   console.log(width,height,layout);
   assert(layout.w<=width && layout.count===24 && layout.size>=42);
   if(width>height)assert(layout.bottom<=height+1);
  }
  assert.equal(pairs,1);
  const tap=async selector=>{await p.waitForFunction(()=>!busy);await p.tap(selector);await p.waitForFunction(()=>!busy);};
  await tap('#paste');await tap('#copy');await tap('#enter');await tap('#w');await tap('#z');
  await tap('#quests');await tap('#escape');await tap('#team button:nth-child(3)');
  await tap('#slots button:last-child');await tap('#end');
  await tap('#next');await tap('#prev');
  assert.deepEqual(actions,['/paste','/copy','/enter','/w','/z','/quests','/escape','/focus/3','/slot/23','/slot/24','/next','/prev']);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
