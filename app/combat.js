// Combat readings stay local and transient. Only Windows changes the rotation.
'use strict';
const Combat=(()=>{
  const {norm}=typeof module==='object'?require('./core.js'):Pocket;
  const key=w=>w.id+'\n'+w.name;
  const nameKey=s=>norm(s).replaceAll(' ','');
  function victim(text,windows){
    // The colour crop starts after the timestamp. Check the whole victim,
    // including compound names, before interpreting the damage or skull.
    // At small font sizes Tesseract often reads the skull as @ or ®.
    // Only correct a damaged suffix immediately following that symbol.
    const line=norm(text.replace(/^\s*\[?\d{1,2}:\d{2}\]?\s*/,'')
      .replace(/[☠@®©]\s*mo(?:nt|r|rt|rl|t|n)\s*[).!]*$/i,' mort'));
    const match=line.match(/^(.+?) (?:est morte?|\d[\da-z ]{0,24}?pv\b.{0,70}?\bmorte?)$/);
    if(!match) return;
    const hits=windows.filter(w=>w.name && nameKey(w.name)===nameKey(match[1]));
    return hits.length===1?hits[0]:undefined;
  }
  const endText=text=>/^combat[i1l]?termine(?:$|ouvrir|fin)/.test(nameKey(text));

  // The portraits are customised. Only use their vertical life bars as
  // evidence that a fight is on screen, never as an identity or a death.
  function timeline({data,width,height}){
    const bars=[];
    for(let x=1;x<width;x++){
      let run=0;
      for(let y=0,i=4*x;y<height;y++,i+=4*width){
        const r=data[i],g=data[i+1],b=data[i+2];
        run=r>180 && g<100 && b>43 && b<195 && r>b+52 ? run+1 : 0;
        if(run>height*.06){
          if(!bars.length || x-bars.at(-1)>height*.09) bars.push(x);
          break;
        }
      }
    }
    return bars.some((x,i)=>i && x-bars[i-1]<height*.32);
  }

  // Project coloured text onto rows. This avoids sending the entire chat
  // through OCR and works with differently sized text and optional timestamps.
  function bands({data,width,height},custom){
    const right=custom?width:Math.floor(width*.57);
    const left=custom?0:Math.floor(width*.033);
    const red=[],gold=[];
    function add(rows,y,start,end,count){
      let row=rows.at(-1);
      if(!row || row.bottom!==y-1){
        row={x:start,right:end,top:y,bottom:y,count:0};rows.push(row);
      }
      row.bottom=y;row.count+=count;
      row.x=Math.min(start,row.x);row.right=Math.max(end,row.right);
    }
    for(let y=0;y<height;y++){
      let r1=width,r2=0,nr=0,g1=width,g2=0,ng=0;
      for(let x=left,i=4*(y*width+x);x<right;x++,i+=4){
        const r=data[i],g=data[i+1],b=data[i+2];
        if(r>154 && r>g+30 && r>b+12){r1=Math.min(r1,x);r2=x;nr++;}
        if(r>175 && g>155 && b<g-39 && b<r-40){g1=Math.min(g1,x);g2=x;ng++;}
      }
      if(nr>=6) add(red,y,r1,r2,nr);
      if(ng>=12) add(gold,y,g1,g2,ng);
    }
    function valid(row){
      const h=row.bottom-row.top+1;
      return row.top>0 && h>=3 && h<=45 && row.right-row.x>6*h && row.count>45;
    }
    return {red:red.filter(valid),gold:gold.filter(valid)};
  }

  async function pixels(base64){
    const img=new Image();img.src='data:image/png;base64,'+base64;
    await img.decode();
    const canvas=document.createElement('canvas');
    canvas.width=img.width;canvas.height=img.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0);
    const pixels=ctx.getImageData(0,0,img.width,img.height);
    pixels.canvas=canvas;
    return pixels;
  }

  // Locate the white centered title on the pale lavender results header.
  function header({data,width,height}){
    const x0=Math.floor(Math.max(width*.2,width*.5-height*.135)), x1=width-x0, w=x1-x0;
    let top=-1,first,last;
    for(let y=0;y<height;y++){
      let light=0,white=0;
      for(let x=x0,i=4*(width*y+x);x<x1;x++,i+=4){
        const r=data[i],g=data[i+1],b=data[i+2];
        if(b>222 && r>140 && Math.abs(r-g)<27 && b-r>8) light++;
        if(r>245 && g>245 && b>245) white++;
      }
      if(light+white>w*.54){
        if(top<0){top=y;first=last=null;}
        if(white>w*.04){first??=y;last=y;}
      }else{
        if(top>=0 && first!=null && last-first>4 && y-top>height*.017 && y-top<height*.15){
          const margin=Math.floor((y-top)*.13);
          return {x:x0,right:x1,top:top+margin,bottom:y-margin-1};
        }
        top=-1;
      }
    }
  }

  const reader=typeof window==='object'?Vision.lines():null;
  const cache=new Map();
  async function readLine(image,row,title=false,level=154){
    const h=row.bottom-row.top+1, pad=Math.max(2,Math.round(h*.3));
    const x=Math.max(0,row.x-pad),y=title?row.top:Math.max(0,row.top-Math.floor(h*.25));
    const w=Math.min(image.width-x,row.right+pad+1-x);
    const height=title?h:Math.min(image.height-y,row.bottom+pad+1-y);
    const scale=Math.min(title?3:3.4,1800/w,(title?78:65)/height);
    const canvas=document.createElement('canvas');
    const W=Math.round(w*scale),H=Math.round(height*scale);
    canvas.width=W+28;canvas.height=H+28;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(image.canvas,x,y,w,height,14,14,W,H);
    const img=ctx.getImageData(14,14,W,H),d=img.data;
    const base=title?d.slice(0,W*4):null;
    let hash=W*65536+H;
    for(let i=0;i<d.length;i+=4){
      // Remove the title's horizontal gradient using its blank top edge.
      const j=i%(W*4);
      const value=title?(Math.min(base[j],base[j+1])-Math.min(d[i],d[i+1])+9)*11:
        (level-Math.max(d[i],d[i+1]))*3.5;
      d[i]=d[i+1]=d[i+2]=128+value;
      hash=Math.imul(hash^d[i],16777619);
    }
    if(cache.has(hash)) return cache.get(hash);
    ctx.putImageData(img,14,14);
    const line=await reader.read(canvas);
    // Keep only a few reads in memory, never the pixels.
    if(cache.size>=128) cache.delete(cache.keys().next().value);
    cache.set(hash,line);
    return line;
  }

  async function inspect(msg,windows,guard=()=>true,readKo=true,details=false){
    const panel=await pixels(msg.panel),fighting=timeline(panel);
    const log=msg.log?await pixels(msg.log):panel;
    const {red,gold}=bands(log,!!msg.log);
    // A fight summary is authoritative for battle XP. Only consider new
    // quest/achievement messages below the most recent combat boundary.
    const rewards=[];
    if(!fighting && gold.length){
      const lines=[];
      for(const row of gold.slice(-16).reverse()){
        if(!guard()) return;
        let line=await readLine(log,row);
        if(endText(line)) break;
        if(ChatRewards.needsRetry(line)){
          const alt=await readLine(log,row,false,136);
          if(norm(alt).includes('vous avez gagne') && !ChatRewards.needsRetry(alt)) line=alt;
        }
        lines.unshift(line);
      }
      rewards.push(...ChatRewards.parse(lines));
    }
    if(msg.result){
      const result=await pixels(msg.result),row=header(result);
      if(row && endText(await readLine(result,row,true))){
        const report=details?await BattleReport.parse(result,row,windows,reader).catch(()=>({})):null;
        return {ended:true,report,rewards};
      }
    }
    // Work backwards: a previous fight's damage often remains visible
    // during placement. A more recent "Combat terminé" supersedes it.
    const events=[];
    for(const row of readKo?red.slice(-12).reverse():[]){
      if(!guard()) return;
      const member=victim(await readLine(log,row),windows)||victim(await readLine(log,row,false,136),windows);
      if(member) events.push({member,y:row.top});
    }
    const dead=new Set();
    let end=-1;
    if(events.length || ((msg.checkEnd || msg.result) && !fighting)){
      const first=events.at(-1)?.y??-1;
      for(const row of gold.slice(-18).reverse()){
        if(!guard()) return;
        if(row.top<=first) break;
        if(endText(await readLine(log,row))){end=row.top;break;}
      }
      for(const event of events) if(event.y>end) dead.add(event.member);
      if(end>=0 && !fighting && !dead.size) return {ended:true,rewards};
    }
    return {dead:[...dead],fighting,afterEnd:end>=0,rewards};
  }

  let members=[],seq=0,timer,watchdog,roster='';
  const exempt=new Set(),previousFight=new Set();
  const koEnabled=()=>settings.detectKo && (members.filter(w=>w.name).length>=2 || members.some(w=>w.ko));
  const running=()=>host && settings.auto && !picking && members.some(w=>w.name);
  function schedule(delay){
    clearTimeout(timer);
    if(running()) timer=setTimeout(()=>{
      const ticket=++seq;
      send('combatScan',null,{seq:ticket,c:settings.c,hare:settings.hare,h:settings.h,t:settings.t,enabled:Session.timing()||members.some(w=>w.ko)||exempt.size>0});
      watchdog=setTimeout(()=>{if(seq===ticket){reader.stop();restart();}},12000);
    },delay);
  }
  function restart(){
    seq++;clearTimeout(watchdog);
    if(!running()){reader.stop();cache.clear();}
    schedule(180);
  }
  function update(windows){
    members=windows;
    Harebourg.roster(windows);
    const ids=windows.map(key).sort(),next=JSON.stringify(ids);
    if(roster!==next){
      roster=next;
      for(const group of [exempt,previousFight])
        for(const id of group) if(!ids.includes(id)) group.delete(id);
      restart();
    }
  }
  function manual(w){
    if(w.ko) exempt.add(key(w));
    else exempt.delete(key(w));
    restart();
  }
  function finish(){
    // The same line can still be visible on another account after the
    // results window closes. Wait for a clean timeline before rearming it.
    for(const w of members) if(w.ko || exempt.has(key(w))) previousFight.add(key(w));
    exempt.clear();
    if(settings.hare) Harebourg.stop();
    send('finishFight');
    restart();
  }
  async function frame(msg){
    const current=()=>msg.seq===seq && running();
    if(!current()) return;
    try{
      const player=msg.panel && members.find(w=>w.id===msg.game && w.name);
      const at=Date.now();
      Session.focus(player?.name,at);
      if(!player) return;
      const result=await inspect(msg,members,current,koEnabled(),Session.timing());
      if(!current() || !result) return;
      Session.observe(result,player.name,at);
      if(settings.hare){
        try{await Harebourg.frame(msg,player,result,current);}catch{Harebourg.stop();}
        if(!current()) return;
      }
      if(result.ended){if(members.some(w=>w.ko)||exempt.size) finish();return;}
      if(!koEnabled()) return;
      if(result.afterEnd || (result.fighting && !result.dead.length)) previousFight.clear();
      for(const w of result.dead){
        if(!w.ko && !exempt.has(key(w)) && !previousFight.has(key(w)))
          send('ko',w.id,{target:w.name,enabled:true});
      }
    }catch{
      // A partial or unreadable frame is not a combat event.
      reader.stop();
    }finally{
      if(msg.seq===seq){clearTimeout(watchdog);schedule(msg.panel?480:700);}
    }
  }
  return {update,restart,frame,finish,manual,inspect,pixels,timeline,bands,header,victim,endText};
})();
if(typeof module==='object') module.exports=Combat;
