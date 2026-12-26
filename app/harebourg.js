// A positive quarter turns a cast clockwise. To hit a hovered target, undo it.
'use strict';
const Harebourg=(()=>{
  const labels=['Sans décalage','90° horaire','180°','90° antihoraire'];
  const quarter=p=>!Number.isFinite(p)||p<=0||p>100?null:p>=90||p<30?1:p>=75||p<45?3:2;
  const rotation=(q,hits,inverse)=>q==null?null:((inverse?-1:1)*(q-hits)%4+4)%4;
  function health(text){
    const raw=text.trim().replace(/\s*%$/,'%');
    const percent=raw.match(/^(\d{1,3})%$/);
    if(percent) return +percent[1]>0 && +percent[1]<=100?+percent[1]:null;
    const pair=raw.match(/^(\d{1,6})\s*(?:\/|\n)\s*(\d{1,6})$/);
    if(!pair || +pair[1]<=0 || +pair[2]<+pair[1]) return null;
    return 100*Number(pair[1])/Number(pair[2]);
  }

  // The enabled end-turn button has one bright label centred on a yellow
  // field. Placement has two lines instead. A timeline is required separately.
  function turn({width:w,height:h,data:d}){
    let yellow=0,mid=0,outer=0;
    for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i+=4){
      const r=d[i],g=d[i+1],b=d[i+2];
      if(r>160 && g>150 && g-b>55 && r-b>45) yellow++;
      if(r>200 && g>200 && b>170){
        if(Math.abs((y+.5)/h-.5)<.20) mid++;
        else outer++;
      }
    }
    return yellow>w*h*.47 && mid>w*h*.018 && mid>outer*1.25;
  }

  // Separate the white digits from the red heart, excluding the dividing bar
  // and the sloping outline. Keep a single centred percentage or two HP rows.
  function digits(frame,threshold=195){
    const {width:w,height:h,data:d}=frame;
    if(w<12 || h<8 || w>900 || h>400) return;
    const ink=new Uint8Array(w*h),bands=[];
    let bar=0,center=w/2;
    for(let y=0;y<h;y++){
      let run=0;
      for(let x=0;x<w;x++){
        const p=4*(y*w+x),l=Math.min(d[p],d[p+1],d[p+2]);
        ink[y*w+x]=Number(l>=threshold);
        run=ink[y*w+x]?run+1:0;
        if(run>bar && run>=w*.48 && Math.abs(y-h/2)<.16*h){
          bar=run;center=x+1-run/2;
        }
      }
    }
    // The separator is a better centre than a fixed screen coordinate on
    // scaled windows. Do not turn either side of the heart into a digit 1.
    const margin=bar?Math.ceil(Math.max(w*.37,bar/2)):w/2;
    const left=Math.max(0,Math.round(center-margin)),right=Math.min(w,Math.round(center+margin));
    for(let y=0;y<h;y++){
      let n=0;
      for(let x=left;x<right;x++) n+=ink[y*w+x];
      if(n<(right-left)*.046 || n>(right-left)*.84) continue;
      if(bar && Math.abs(y-h/2)<h*.082) continue;
      if(bands.at(-1)?.end===y) bands.at(-1).end++;
      else bands.push({y,end:y+1});
    }
    const rows=bands.filter(r=>r.end-r.y>=Math.max(3,h*.14));
    if(!bar && rows.length!==2){
      // A single percentage has no divider. Include fine strokes, even
      // when the only light pixels on the row are part of the % sign.
      rows.splice(0,rows.length,{y:Math.floor(h*.19),end:Math.ceil(h*.81)});
    }
    if(!rows.length || rows.length>2) return;
    const canvas=document.createElement('canvas'),scale=Math.max(2,Math.round(46/(rows[0].end-rows[0].y)));
    canvas.width=w*scale+32;canvas.height=32+rows.reduce((sum,r)=>sum+(r.end-r.y)*scale,0)+24*(rows.length-1);
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    const original=document.createElement('canvas');original.width=w;original.height=h;
    original.getContext('2d').putImageData(frame,0,0);
    ctx.imageSmoothingQuality='high';
    let dest=16;
    for(const {y,end} of rows){
      const sw=right-left,sh=end-y;
      ctx.drawImage(original,left,y,sw,sh,16,dest,sw*scale,sh*scale);
      const pixels=ctx.getImageData(16,dest,sw*scale,sh*scale),p=pixels.data;
      for(let i=0;i<p.length;i+=4) p[i]=p[i+1]=p[i+2]=128+(threshold-Math.min(p[i],p[i+1],p[i+2]))*4;
      ctx.putImageData(pixels,16,dest);dest+=sh*scale+24;
    }
    return canvas;
  }

  let current=null,reader,lastText='';
  const sessions=new Map();
  const active=()=>settings.auto && settings.hare && !picking;
  const maxReads=5;
  const reading=s=>s.playing && s.manual==null && s.pv==null && s.tries<maxReads;
  function paint(){
    const state=current,manual=state?.manual;
    $('hareCard').hidden=!settings.hare;
    $('hareOn').checked=settings.hare;
    $('hareAction').value=settings.hareAction;
    $('hareValue').value=manual==null?'auto':String(manual);
    $('hareValue').disabled=!state;
    const q=rotation(manual??state?.q,state?.hits||0,false);
    $('hareAngle').textContent=labels[q]||'En attente';
    const pv=state?.pv;
    const desc=!settings.auto?'Lecture en pause':!state?'En attente du combat':
      state.name+' · '+(manual!=null?'État manuel':pv!=null?Math.floor(pv)+' % au début du tour':
      !state.playing?'En attente du tour':reading(state)?'Lecture des PV…':'PV illisibles · cadre le cœur ou choisis l’état');
    $('hareDetail').textContent=desc;
    $('hareHits').textContent=state?.hits||0;
    $('hareLess').disabled=!state?.hits;
    $('hareMore').disabled=q==null;
    $('hareReread').disabled=!state;
  }
  function publish(){
    const s=current;
    const q=rotation(s?.manual??s?.q,s?.hits||0,false);
    const inverse=settings.hareAction!=='impact';
    const armed=!!s && active();
    send('hare',s?.game||'',{armed,playing:!!s?.playing,enabled:armed && q!=null,
      turns:rotation(q,0,inverse)??0,aim:inverse,seq:s?.token||0});
    const key=JSON.stringify([settings.auto,settings.hare,settings.hareAction,s?.token,s?.pv,s?.manual,s?.hits,s && reading(s)]);
    if(key!==lastText){lastText=key;paint();}
  }
  let serial=0;
  function reset(s,playing){
    Object.assign(s,{manual:null,pv:null,q:null,hits:0,playing,token:++serial,missingSince:null,tries:0,
      previous:null,preview:null});
  }

  // Independent of chat, rewards and KO recognition. Keep at most one
  // request in flight, and never reuse a timeline across clients.
  let members=[],seq=0,timer,watchdog,checked=null,focused=null;
  const running=()=>host && active() && members.some(w=>w.name);
  function cancel(){
    seq++;clearTimeout(timer);clearTimeout(watchdog);checked=null;
  }
  function schedule(delay){
    clearTimeout(timer);
    if(!running()) return;
    timer=setTimeout(()=>{
      if(!running()) return;
      const ticket=++seq;
      const target=checked && performance.now()-checked.at<500?checked.game:null;
      const needsHeart=!current?.playing || reading(current);
      send('hareScan',null,{seq:ticket,target,enabled:needsHeart,h:settings.h,t:settings.t});
      watchdog=setTimeout(()=>{
        if(ticket!==seq) return;
        reader?.stop();reader=null;restart();
      },3000);
    },delay);
  }
  function restart(){
    if(!running()){
      if(reader || current || sessions.size) stop();
      else cancel();
      return;
    }
    cancel();
    reader ||= Vision.lines('0123456789%/');
    reader.warm();
    schedule(0);
  }
  function focus(game){
    if(!running() || focused===game) return;
    focused=game;restart();
  }
  async function receive(msg){
    const valid=()=>msg.seq===seq && running();
    if(!valid()) return;
    let delay=280;
    const start=performance.now();
    try{
      if(msg.retry){delay=35;return;}
      const player=msg.turn && members.find(w=>w.id===msg.game && w.name);
      if(!player){checked=null;focused=null;return;}
      focused=player.id;
      if(msg.panel){
        const fighting=Combat.timeline(await Combat.pixels(msg.panel));
        if(!valid()) return;
        checked=fighting?{game:player.id,at:start}:null;
      }else if(checked?.game!==player.id){
        checked=null;delay=0;return;
      }
      await frame(msg,player,{fighting:!!checked},valid);
      if(!valid() || !current) return;
      // A locked angle needs only the button until the next turn.
      delay=!current.playing || current.missingSince!=null || reading(current)?65:160;
    }catch{
      if(valid()){checked=null;reader?.stop();reader=null;delay=100;}
    }finally{
      if(valid()){
        clearTimeout(watchdog);
        schedule(Math.max(0,delay-(performance.now()-start)));
      }
    }
  }
  function stop(){
    cancel();focused=null;
    sessions.clear();current=null;reader?.stop();reader=null;
    publish();
  }
  function roster(windows){
    members=windows;
    for(const [k,s] of sessions){
      if(windows.some(w=>w.id===k && w.name===s.name)) continue;
      sessions.delete(k);
      if(current===s){current=null;publish();}
    }
  }
  async function readHeart(image,valid){
    const sample=await Combat.pixels(image),values=new Set();
    // Two independent thresholds must agree on the same capture.
    for(const threshold of [195,215,180]){
      if(!valid()) return;
      const canvas=digits(sample,threshold);
      if(!canvas) continue;
      reader ||= Vision.lines('0123456789%/');
      const pv=health(await reader.read(canvas,'6'));
      if(pv==null) continue;
      if(values.has(pv)) return pv;
      values.add(pv);
    }
  }
  function prepareHeart(s,image){
    // Work ahead only on a stable crop, without blocking the button poll.
    // Keep one local result per player, never an estimate across frames.
    const stable=s.previous===image;
    s.previous=image;
    if(!stable || s.preview?.image===image || (s.preview && s.last-s.preview.at<800)) return;
    const preview=s.preview={image,at:s.last};
    const valid=()=>sessions.get(s.game)===s && s.preview===preview && active();
    readHeart(image,valid).then(pv=>{if(valid()) preview.pv=pv;}).catch(()=>{});
  }
  async function frame(msg,player,result,valid){
    if(!active() || !valid()) return;
    const id=player.id;
    if(!result.fighting || result.ended || !msg.turn){
      sessions.delete(id);current=null;publish();return;
    }
    const button=await Combat.pixels(msg.turn);
    if(!valid() || !active()) return;
    let s=sessions.get(id);
    if(!s || s.name!==player.name || Date.now()-s.last>65000){
      s={game:id,name:player.name};reset(s,false);sessions.set(id,s);
    }
    s.last=Date.now();
    const playing=turn(button);
    if(playing){
      // Other accounts may have finished while hidden behind this window.
      for(const other of sessions.values()) if(other!==s && other.playing) reset(other,false);
      if(!s.playing){
        // A hit just before the turn invalidates all speculative reads.
        const pv=s.preview?.image===msg.heart?s.preview?.pv:null;
        reset(s,true);
        if(pv!=null){s.pv=pv;s.q=quarter(pv);}
      }
    }
    if(playing) s.missingSince=null;
    else if(s.playing){
      // A short button animation must not recalculate HP mid-turn.
      s.missingSince??=s.last;
      if(s.last-s.missingSince>=220) reset(s,false);
    }
    current=s;
    if(!s.playing && msg.heart && s.manual==null) prepareHeart(s,msg.heart);
    if(playing && msg.heart && reading(s)){
      // Arm the origin shortcut before either OCR pass completes.
      publish();
      const token=s.token;
      const sameTurn=()=>valid() && active() && current===s && token===s.token && s.manual==null;
      const pv=await readHeart(msg.heart,sameTurn);
      if(!sameTurn()) return;
      s.tries++;
      if(pv!=null){s.pv=pv;s.q=quarter(pv);}
    }
    if(valid() && current===s) publish();
  }
  function init(){
    function toggle(on){
      settings.hare=on;save();stop();drawLive();Combat.restart();
    }
    $('hareOn').onchange=e=>toggle(e.target.checked);
    $('hareEnable').onclick=()=>toggle(true);
    $('hareOff').onclick=()=>toggle(false);
    $('hareValue').onchange=e=>{
      if(!current) return;
      current.manual=e.target.value==='auto'?null:Number(e.target.value);
      current.hits=0;publish();
    };
    $('hareAction').onchange=e=>{settings.hareAction=e.target.value;save();publish();};
    $('hareReread').onclick=()=>{if(current){reset(current,current.playing);publish();Combat.restart();}};
    $('hareLess').onclick=()=>{if(current?.hits){current.hits--;publish();}};
    $('hareMore').onclick=()=>{if(current){current.hits++;publish();}};
    paint();
  }
  return {init,stop,roster,frame,restart,focus,receive,health,quarter,rotation,turn,digits};
})();
if(typeof module==='object') module.exports=Harebourg;
