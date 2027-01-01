// Delay state and action responses independently. A ticket can only be used once.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch();
  try{
    const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:800,height:350}});
    p.setDefaultTimeout(3500);
    const sent=[],errors=[];
    let active=1,serial=0,ticket='',hold='',release,deny=false;
    const idle=()=>p.waitForFunction(()=>!busy && !commands.length);
    const tap=selector=>p.locator(selector).tap();
    const block=async path=>{
      await idle();
      hold=path;
      const waiting=p.waitForRequest(r=>new URL(r.url()).pathname===path);
      if(path==='/state')await p.evaluate(()=>{sync();});
      else await tap(path==='/paste'?'#paste':'#next');
      await waiting;
      while(!release)await new Promise(r=>setTimeout(r,5));
    };
    const unblock=async()=>{release();release=null;await idle();};
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('https://dofus.example.org/**',async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(req.method()==='GET')return route.fulfill({path:'app/phone'+(path==='/'?'/index.html':path)});
      if(path==='/pair')return route.fulfill({json:{token:'test'}});
      if(path==='/state' && hold===path){hold='';await new Promise(r=>release=r);}
      if(path==='/state'){
        ticket='t'+(++serial);
        return route.fulfill({json:{active:String(active),members:[1,2,3,4].map(n=>({name:'Perso'+n,id:String(n)})),
          keys:Array.from({length:25},(_,i)=>i<10?49+i%9:512+49+i%9),ticket}});
      }
      if(!ticket||req.headers()['x-ticket']!==ticket)errors.push('stale ticket');
      ticket='';sent.push([path,active]);
      if(hold===path){hold='';await new Promise(r=>release=r);}
      if(deny){deny=false;return route.fulfill({json:{error:'Refus'}});}
      if(path==='/next')active=active%4+1;
      if(path==='/prev')active=(active+2)%4+1;
      if(path.startsWith('/focus/'))active=Number(path.slice(7));
      return route.fulfill({json:{ok:true,active:String(active)}});
    });
    await p.goto('https://dofus.example.org/#123456789012');
    await p.waitForSelector('#slots button');
    await block('/state');
    await tap('#next');await tap('#next');await tap('#prev');
    await unblock();
    assert.deepEqual(sent.splice(0),[['/next',1],['/next',2],['/prev',3]]);
    await block('/next');await tap('#slots button:first-child');await unblock();
    assert.deepEqual(sent.splice(0),[['/next',2]]);
    await block('/state');await tap('#slots button:last-child');active=4;await unblock();
    assert.deepEqual(sent,[]);
    await block('/state');await tap('#team button:first-child');await unblock();
    assert.deepEqual(sent.splice(0),[['/focus/1',4]]);
    await block('/state');await tap('#slots button:first-child');await tap('#slots button:first-child');await unblock();
    assert.deepEqual(sent.splice(0),[['/slot/0',1]]);
    await block('/next');await tap('#next');deny=true;await unblock();
    assert.deepEqual(sent.splice(0),[['/next',1]]);
    await block('/state');await tap('#quests');active=2;await unblock();
    assert.deepEqual(sent,[]);
    await block('/state');await tap('#escape');await unblock();
    assert.deepEqual(sent.splice(0),[['/escape',2]]);
    await tap('#team button:first-child');await idle();sent.length=0;
    await block('/paste');await tap('#enter');await tap('#enter');await unblock();
    assert.deepEqual(sent.splice(0),[['/paste',1],['/enter',1]]);
    await block('/paste');await tap('#enter');deny=true;await unblock();
    assert.deepEqual(sent.splice(0),[['/paste',1]]);
    await block('/paste');await tap('#enter');active=2;await unblock();
    assert.deepEqual(sent.splice(0),[['/paste',1]]);
    await block('/state');await tap('#copy');active=1;await unblock();
    assert.deepEqual(sent,[]);
    await block('/state');await tap('#end');await tap('#end');await unblock();
    assert.deepEqual(sent.splice(0),[['/slot/24',1]]);
    await block('/next');await tap('#end');await unblock();
    assert.deepEqual(sent.splice(0),[['/next',1]]);
    await block('/state');await tap('#end');active=1;await unblock();
    assert.deepEqual(sent,[]);
    await block('/state');await tap('#w');active=2;await unblock();
    assert.deepEqual(sent,[]);
    await block('/state');await tap('#z');active=1;await unblock();
    assert.deepEqual(sent,[]);
    for(let i=0;i<24;i++){
      await tap('#slots button[data-slot="'+i+'"]');await idle();
    }
    assert.deepEqual(sent.splice(0),Array.from({length:24},(_,i)=>['/slot/'+i,1]));
    assert.deepEqual(errors,[]);
    console.log('Latence, changement rapide, refus, 24 sorts et tickets uniques OK');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
