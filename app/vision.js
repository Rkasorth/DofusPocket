/* Local French OCR. Each reader starts its worker on first use. */
(function(){
  'use strict';
  let engine;
  async function load() {
    const local = new URL('vendor/', location.href).href;
    const worker = await Tesseract.createWorker('fra',1,{
      workerPath:local+'worker.min.js', workerBlobURL:false,
      corePath:local, langPath:local, gzip:false, cacheMethod:'none',
      errorHandler:()=>{}
    });
    await worker.setParameters({user_defined_dpi:'180'});
    return worker;
  }

  // Turn light text on translucent game panels into large dark print.
  // Alternate with a contrast-only pass so dark text on parchment still works.
  async function prepare(base64, contrast, dungeon) {
    const img=new Image();
    img.src='data:image/png;base64,'+base64;
    await img.decode();
    const canvas=document.createElement('canvas');
    const scale=Math.min(dungeon ? 2.35 : 2, 1650/img.width, 1520/img.height);
    canvas.width=Math.round(img.width*scale)+24;
    canvas.height=Math.round(img.height*scale)+24;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='white';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,12,12,canvas.width-24,canvas.height-24);
    const image=ctx.getImageData(12,12,canvas.width-24,canvas.height-24);
    const p=image.data;
    let mean=0;
    if(contrast) {
      for(let i=0;i<p.length;i+=64) mean+=p[i+1];
      mean/=Math.ceil(p.length/64);
    }
    for(let i=0;i<p.length;i+=4) {
      const y=(p[i]*3+p[i+1]*6+p[i+2])*.1;
      const color=contrast ? 127+(y-127)*(mean>130 ? 1.55 : -1.55) :
        (190-(y*.68+Math.max(p[i],p[i+1],p[i+2])*.32))*4+94;
      p[i]=p[i+1]=p[i+2]=color;
    }
    ctx.putImageData(image,12,12);
    return canvas;
  }
  // Extract white strokes before scaling. In the Unity HUD the drop shadow
  // is usually the only contrast left against sand, snow and bright skies.
  async function strokes(base64,custom=false,coords=false) {
    const img=new Image();
    img.src='data:image/png;base64,'+base64;
    await img.decode();
    const w=img.width,h=img.height,unit=h/150;
    const source=document.createElement('canvas');
    source.width=w;source.height=h;
    const ctx=source.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0);
    const frame=ctx.getImageData(0,0,w,h),p=frame.data;
    const light=new Uint8Array(w*h);
    for(let i=0;i<light.length;i++){
      const r=p[i*4],g=p[i*4+1],b=p[i*4+2];
      // Saturated yellow can be almost as bright as the name.
      light[i]=(r*3+g*6+b)/10-(Math.max(r,g,b)-Math.min(r,g,b))*.13;
    }
    const radius=Math.max(2,Math.min(6,Math.round(custom?3:unit*3)));
    const from=custom?0:Math.round(unit*(coords?53:30));
    const to=custom?h:Math.min(h,Math.round(unit*(coords?75:55)));
    let end=0,seen=false,ink=0;
    for(let x=0;x<w;x++){
      let n=0;
      let ambient=0;
      for(let k=0;k<3;k++) ambient+=light[(from+k)*w+x]+light[(to-1-k)*w+x];
      ambient/=6;
      for(let y=from;y<to;y++){
        const i=y*w+x;
        let v=255;
        if(light[i]>175){
          let low=light[i];
          for(let j=1;j<=radius;j++){
            if(y+j<h) low=Math.min(low,light[i+w*j]);
            if(x+j<w) low=Math.min(low,light[i+j]);
            if(x>=j) low=Math.min(low,light[i-j]);
            if(y>=j) low=Math.min(low,light[i-w*j]);
          }
          const floor=coords?230:236;
          const threshold=Math.max(floor,ambient+(255-ambient)*.54);
          const gain=ambient>235?Math.min(300,640/(256-ambient)):7;
          v=Math.max(0,Math.min(255,128+Math.max((threshold-light[i])*gain,(26-light[i]+low)*7)));
          if(v<140) n++;
        }
        p[4*i]=p[4*i+1]=p[4*i+2]=v;
      }
      ink+=n;
      if(!custom && seen && x-end>Math.max(16,unit*21)) break;
      if(n){end=x;seen=ink>10;}
    }
    if(ink<20) return null;
    ctx.fillStyle="white";ctx.fillRect(0,0,w,h);
    ctx.putImageData(frame,0,0,0,from,end+1,to-from);
    const width=custom?w:Math.min(w,end+3),height=to-from;
    const mask=document.createElement('canvas'),scale=Math.min(4,2200/width,900/height);
    mask.width=Math.round(width*scale)+30;mask.height=Math.round(height*scale)+30;
    const out=mask.getContext('2d');
    out.fillStyle='white';out.fillRect(0,0,mask.width,mask.height);
    out.imageSmoothingQuality='high';
    out.drawImage(source,0,from,width,height,15,15,mask.width-30,mask.height-30);
    return mask;
  }
  async function heading(base64,custom=false){
    const mask=await strokes(base64,custom);
    if(!mask) return '';
    engine ||= load();
    const r=await (await engine).recognize(mask,{tessedit_pageseg_mode:'7'});
    return r.data.text.trim();
  }
  async function recognize(base64,kind,mode=0) {
    engine ||= load();
    const worker=await engine;
    const image=await prepare(base64,mode===1,kind==='d');
    const single=image.height<112;
    const psm=single ? '7' : mode===1 ? '6' : '11';
    const r=await worker.recognize(image,{tessedit_pageseg_mode:psm});
    image.width=image.height=0;
    return r.data.text.trim();
  }
  function stop() {
    const old=engine; engine=null;
    if(old) old.then(worker=>worker.terminate()).catch(()=>{});
  }
  // Combat messages can disappear during a slow guide scan or a window
  // switch. Keep their single-line reads independent of guide cancellations.
  function lines(whitelist){
    let task;
    function ready(){
      if(!task){
        const pending=load().then(async worker=>{
          if(whitelist) await worker.setParameters({tessedit_char_whitelist:whitelist});
          return worker;
        });
        task=pending;
        pending.catch(()=>{if(task===pending) task=null;});
      }
      return task;
    }
    return {
      warm(){ready();},
      async read(image,psm='7'){
        const result=await (await ready()).recognize(image,{tessedit_pageseg_mode:psm});
        return result.data.text.trim();
      },
      stop(){
        if(task) task.then(worker=>worker.terminate()).catch(()=>{});
        task=null;
      }
    };
  }
  // Read only an open group's dark tooltip, never the complete game map.
  // The long horizontal borders remain dark between its text lines.
  async function group(base64){
    const img=new Image();
    img.src='data:image/png;base64,'+base64;await img.decode();
    const w=img.width,h=img.height,source=document.createElement('canvas');
    source.width=w;source.height=h;
    const ctx=source.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0);
    const p=ctx.getImageData(0,0,w,h).data;
    const dark=i=>p[i]<74 && p[i+1]<74 && p[i+2]<74;
    const boxes=[];
    for(let y=0;y<h;y+=2){
      let start=0;
      for(let x=0;x<=w;x++){
        if(x<w && dark((y*w+x)*4)) continue;
        if(x-start>=105){
          const box=boxes.find(b=>Math.abs(b.x-start)<12 && Math.abs(b.right-x)<12 && y-b.bottom<60);
          if(box){box.bottom=y;box.lines++;}
          else boxes.push({x:start,right:x,top:y,bottom:y,lines:1});
        }
        start=x+1;
      }
    }
    const box=boxes.filter(b=>b.bottom-b.top>=38 && b.lines>=5)
      .sort((a,b)=>b.lines-a.lines)[0];
    if(!box) return null;
    const x=box.x,y=box.top,bw=box.right-x,bh=box.bottom-y;
    let n=0;
    const frame=ctx.getImageData(x,y,bw,bh),d=frame.data;
    for(let i=0;i<d.length;i+=4){
      const v=Math.min(255,Math.max(0,(185-(d[i]+d[i+1])/2)*2.6));
      d[i]=d[i+1]=d[i+2]=v;
      if(v<100) n++;
    }
    if(n<70 || n>bw*bh*.32) return null;
    ctx.putImageData(frame,x,y);
    const out=document.createElement('canvas'),scale=Math.min(2.5,1100/bw,1200/bh);
    out.width=Math.round(bw*scale)+24;out.height=Math.round(bh*scale)+24;
    const g=out.getContext('2d');
    g.fillStyle='white';g.fillRect(0,0,out.width,out.height);
    g.drawImage(source,x,y,bw,bh,12,12,out.width-24,out.height-24);
    return out;
  }
  window.Vision={recognize,stop,lines,strokes,heading,prepare,group};
})();
