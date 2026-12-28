// The only inputs are snapshots from the focused game. Never send a game action.
'use strict';
const MarketWatch=(()=>{
  const E=Economy,trade=E.trades();
  let timer,watchdog,seq=0,people=[],reader,previous='',lastOffer,lastRecipe='';
  const enabled=()=>host && settings.auto && !picking && (settings.monitorTrade||settings.monitorRecipe) && people.length;
  function schedule(delay){
    clearTimeout(timer);
    if(!enabled()) return;
    timer=setTimeout(()=>{
      if(!enabled()) return;
      if(Session.timing()){trade.clear();schedule(900);return;}
      const ticket=++seq;
      send('marketScan',null,{seq:ticket,c:settings.c,enabled:trade.waiting});
      watchdog=setTimeout(()=>{if(ticket===seq) restart(people);},8000);
    },delay);
  }
  function restart(windows=people){
    people=windows.filter(w=>w.name);
    seq++;clearTimeout(watchdog);clearTimeout(timer);
    previous='';lastOffer=null;lastRecipe='';
    trade.clear();
    if(!enabled()){reader?.stop();reader=null;return;}
    schedule(260);
  }
  function classify(job,image,rows){
    return new Promise((resolve,reject)=>{
      const worker=new Worker('stock-worker.js');
      const timeout=setTimeout(()=>finish(),6500);
      function finish(value){
        clearTimeout(timeout);worker.terminate();
        if(value) resolve(value);else reject(Error('Lecture des objets impossible.'));
      }
      worker.onmessage=e=>finish(e.data.rows);
      worker.onerror=()=>finish();
      const frame={data:image.data,width:image.width,height:image.height};
      worker.postMessage({job,frame,rows});
    });
  }
  async function drops(image,participants){
    const loot=await classify('loot',image,participants);
    return participants.map(({person,coins},i)=>({person,coins,items:loot[i]}));
  }
  function apply(event){
    if(!event || (!event.rows.length && !event.issues.length) || Vault.data.activity?.some(e=>e.id===event.id)) return;
    if(Vault.update(next=>E.record(next,event))){
      const entry=Vault.data.activity[0],title=event.type==='trade'?'Échange confirmé':'Butin';
      toast(title+' · '+plural(entry.applied.filter(c=>c.item && c.after>c.before).length,'objet')+
        (entry.issues.length?' · '+entry.issues.length+' à vérifier dans Activité':''));
    }
  }
  function reward(f,parts){
    if(f.outcome!=='win') return;
    const rows=[],issues=[];
    for(const {person:to,coins,items} of parts){
      if(!Vault.data.people[to]) continue;
      if(coins>0 && coins<=2000000000 && Vault.data.people[to].money?.bag!=null) rows.push({to,n:coins,item:0});
      for(const {item,n,confident,options} of items){
        if(!confident){issues.push({to,item,n,options,reason:'Icône ou quantité incertaine'});continue;}
        if(Vault.catalog.get(item)?.kind==='resource') rows.push({to,item,n});
      }
    }
    apply({id:'loot-'+f.at,type:'loot',rows,issues});
  }
  async function text(frame,x,y,w,h,level=170,engine){
    engine ||= (reader ||= Vision.lines());
    const c=document.createElement('canvas');c.width=4*w+28;c.height=4*h+28;
    const g=c.getContext('2d',{willReadFrequently:true});
    g.fillStyle='white';g.fillRect(0,0,c.width,c.height);
    const s=frame.width/(frame.marketWidth||732);
    g.drawImage(frame.canvas,x*s,y*s,w*s,h*s,14,14,w*4,h*4);
    const pix=g.getImageData(14,14,w*4,h*4),p=pix.data;
    let count=0;
    for(let i=0;i<p.length;i+=4){
      const light=Math.min(p[i],p[i+1],p[i+2]);
      if(light>=level) count++;
      p[i]=p[i+1]=p[i+2]=128+(level-light)*5;
    }
    if(count<30) return '';
    g.putImageData(pix,14,14);
    return engine.read(c);
  }
  async function amount(canvas,box,engine){
    const [x,y,w,h]=box;
    if(x<0||y<0||x+w>canvas.width||y+h>canvas.height) return;
    const frame={canvas,width:732};
    const values=[];
    for(const threshold of [116,128,132,175,201]){
      const value=(await text(frame,...box,threshold,engine)).replace(/\s/g,'');
      if(!/^\d{1,10}$/.test(value)||+value>2000000000) continue;
      if(values.includes(value)) return +value;
      values.push(value);
    }
  }
  async function confirmation(log){
    const image=await Combat.pixels(log);
    const gold=Combat.bands(image,true).gold.slice(-10);
    const lines=[];
    for(const row of gold){
      const ratio=(row.right-row.x)/(row.bottom-row.top+1);
      if(ratio<6 || ratio>25) continue;
      lines.push(await Combat.readLine(image,row));
    }
    return lines;
  }
  async function recipe(image){
    image.marketWidth=488;
    const title=Pocket.norm(await text(image,155,3,180,31,203));
    if(!/^recettes?$/.test(title)) return;
    return await text(image,82,50,395,18,177);
  }
  async function proposal(image,person){
    const s=image.width/732;
    const accepted=side=>{
      let green=0;
      for(let j=0;j<8;j++){
        const i=4*(Math.round((side*366+9)*s)+image.width*Math.round((129+j*20)*s));
        const d=image.data;
        if(d[i+1]>d[i]+15 && d[i+1]>d[i+2]+20) green++;
      }
      return green>=6;
    };
    if(!accepted(0)&&!accepted(1)) return;
    const choices=people.map(w=>[Accounts.id(w.name),w.name]);
    const a=E.unique(await text(image,90,46,248,22),choices);
    const b=E.unique(await text(image,386,46,252,22),choices);
    if(!a || !b || a===b || ![a,b].includes(person)) return;
    const pair=[a,b],rows=[],issues=[];
    const offers=await classify('trade',image);
    for(let i=0;i<2;i++){
      const from=pair[i],to=pair[1-i],seen=new Set();
      for(const {item,n,confident,options} of offers[i]){
        if(!confident || seen.has(item)){
          issues.push({from,to,item,n,options,reason:'Icône ou quantité incertaine'});continue;
        }
        seen.add(item);rows.push({from,to,item,n});
      }
    }
    // User-entered amounts have a separate box before the yellow K.
    // Only change known balances, never infer a wallet from the offer.
    const digits=Vision.lines('0123456789');
    try{
      for(const [i,x] of [126,525].entries()){
        const box=[x*s,72*s,86*s,20*s];
        const n=await amount(image.canvas,box,digits);
        if(n>0) rows.push({from:pair[i],to:pair[1-i],item:0,n});
      }
    }finally{digits.stop();}
    return {pair,rows,issues};
  }
  async function receive(msg){
    const valid=()=>seq===msg.seq && enabled();
    if(!valid()) return;
    let delay=850;
    try{
      const person=msg.game && Vault.connected(msg.game);
      if(!person || Session.timing()) return;
      const open=msg.kind==='trade';
      if(settings.monitorTrade && (open || trade.waiting)){
        delay=220;
        if(!msg.log){trade.clear();return;}
        const lines=await confirmation(msg.log);
        if(!valid()) return;
        if(open && previous!==msg.picture){
          const offer=await proposal(await Combat.pixels(msg.picture),person);
          if(!valid()) return;
          previous=msg.picture;lastOffer=offer;
        }
        if(!open){previous='';lastOffer=null;}
        apply(trade.observe({open,offer:lastOffer,person,lines,now:Date.now()}));
      }
      if(settings.monitorRecipe && msg.kind==='recipe' && msg.picture!==lastRecipe){
        const name=await recipe(await Combat.pixels(msg.picture));
        if(valid() && name){lastRecipe=msg.picture;Patrimoine.detect(name);}
      }else if(msg.kind!=='recipe') lastRecipe='';
    }catch{
      if(valid()){previous='';lastOffer=null;trade.clear();reader?.stop();reader=null;}
    }finally{
      if(valid()){clearTimeout(watchdog);schedule(delay);}
    }
  }
  return {restart,receive,drops,reward,confirmation,recipe,proposal,text,amount};
})();
