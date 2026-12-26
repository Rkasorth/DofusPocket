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
      !state.playing?'En attente du tour':'PV illisibles · cadre le cœur ou choisis l’état');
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
    send('hare',s?.game||'',{enabled:!!s && active() && q!=null,
      turns:rotation(q,0,inverse)??0,aim:inverse,seq:s?.token||0});
    const key=JSON.stringify([settings.auto,settings.hare,settings.hareAction,s?.token,s?.pv,s?.manual,s?.hits]);
    if(key!==lastText){lastText=key;paint();}
  }
  let serial=0;
  function reset(s,playing){
    Object.assign(s,{manual:null,pv:null,q:null,hits:0,playing,token:++serial,miss:0,tries:0});
  }
  function stop(){
    sessions.clear();current=null;reader?.stop();reader=null;
    publish();
  }
  function roster(windows){
    for(const [k,s] of sessions){
      if(windows.some(w=>w.id===k && w.name===s.name)) continue;
      sessions.delete(k);
      if(current===s){current=null;publish();}
    }
  }
  async function frame(msg,player,result,valid){
    if(!active()) return;
    const id=player.id;
    if(!result.fighting || result.ended || !msg.heart || !msg.turn){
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
      if(!s.playing) reset(s,true);
    }
    if(playing) s.miss=0;
    else if(s.playing && ++s.miss>=2) reset(s,false);
    current=s;
    if(playing && s.pv==null && s.manual==null && s.tries<3){
      const token=s.token;
      const sample=await Combat.pixels(msg.heart),values=new Set();
      s.tries++;
      // Never freeze a percentage on one OCR pass. Two independent
      // thresholds must give the same ratio on the same start-of-turn frame.
      for(const threshold of [195,215,180]){
        if(!valid() || !active() || current!==s || token!==s.token || s.manual!=null) return;
        const canvas=digits(sample,threshold);
        if(!canvas) continue;
        reader ||= Vision.lines('0123456789%/');
        const pv=health(await reader.read(canvas,'6'));
        if(!valid() || !active() || current!==s || token!==s.token || s.manual!=null) return;
        if(pv==null) continue;
        if(values.has(pv)){s.pv=pv;s.q=quarter(pv);break;}
        values.add(pv);
      }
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
  return {init,stop,roster,frame,health,quarter,rotation,turn,digits};
})();
if(typeof module==='object') module.exports=Harebourg;
