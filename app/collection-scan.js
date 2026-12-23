// Detection uses only game pixels. All offsets below scale with the detected UI.
(function(root){
  'use strict';
  const node=typeof module==='object';
  const bag=node?require('./bag.js'):root.Bag;
  const core=node?require('./core.js'):root.Pocket;
  const lime=(r,g,b)=>r>180 && g>182 && Math.min(r,g)-b>38;
  function runs(frame,match,minWidth,gap,visit){
    const {width:w,height:h,data}=frame;
    for(let y=0,j=0;y<h;y++){
      let begin=-1,end=-1;
      for(let x=0;x<w;x++,j+=4){
        if(match(data[j],data[j+1],data[j+2])){
          if(begin<0) begin=x;
          end=x;
        }
        if(begin>=0 && (x-end>gap || x===w-1)){
          if(end-begin+1>=minWidth && visit(begin,y,end-begin+1)) return;
          begin=-1;
        }
      }
    }
  }
  function count(frame,x,y,width,height,test){
    const {width:w,height:h,data}=frame;
    let n=0;
    for(let i=Math.max(0,Math.round(y));i<Math.min(h,Math.round(y+height));i++){
      for(let j=Math.max(0,Math.round(x));j<Math.min(w,Math.round(x+width));j++){
        const p=4*(w*i+j);
        if(test(data[p],data[p+1],data[p+2])) n++;
      }
    }
    return n;
  }
  // All three quest tabs are underlined. Require the selected label AND its
  // coloured underline in the expected third, then verify the word by OCR.
  function journal(frame,done){
    const hits=[];
    runs(frame,(r,g,b)=>g>199 && r>182,175,5,(x,y,width)=>{
      const s=width/378;
      if(s>3.2 || y<30*s || x<80*s || y+160*s>frame.height) return;
      const line=(l,w,match)=>count(frame,x+l*s,y,w*s,1,match);
      const active=done?122:0;
      if(line(active+12,92,lime)<20*s || line(done?5:132,94,lime)>12*s) return;
      const text=(l,fn)=>count(frame,x+l*s,y-25*s,104*s,18*s,fn);
      const white=(r,g,b)=>Math.min(r,g,b)>204;
      if(text(done?135:5,lime)<65*s*s || text(done?5:135,lime)>24*s*s ||
          text(done?5:135,white)<50*s*s || text(264,white)<50*s*s) return;
      if(hits.some(a=>Math.abs(a.y-y)<5*s && Math.abs(a.x-x)<5*s)) return;
      const rows=[];
      let first=-1,last=-1;
      for(let j=Math.round(y+128*s);j<Math.min(frame.height,y+757*s);j++){
        const isLevel=count(frame,x+359*s,j,52*s,1,lime)>=Math.max(2,3*s);
        if(isLevel){if(first<0) first=j;last=j;}
        else if(first>=0 && j-last>3*s){
          const cy=(first+last)/2;
          if(last-first>4*s && last-first<18*s && cy+12*s<frame.height)
            rows.push([x-35*s,cy-12*s,325*s,25*s]);
          first=-1;
        }
      }
      if(rows.length) hits.push({x,y,rows,label:[x+(done?123:0)*s,y-29*s,(done?134:117)*s,26*s]});
      return hits.length>3;
    });
    return hits;
  }
  const compact=name=>core.norm(name).replaceAll(' ','');
  function questMatches(quests,raw){
    const candidates=Object.entries(quests).map(([id,name])=>[+id,compact(name)]);
    const found=new Set();
    for(const line of raw.split('\n')){
      const text=compact(line),limit=Math.min(3,Math.floor(text.length/7));
      if(text.length<3) continue;
      let id=null,best=limit+1;
      for(const [q,key] of candidates){
        if(Math.abs(text.length-key.length)>limit) continue;
        const d=core.distance(text,key,limit);
        if(d<best){best=d;id=q;}
        else if(d===best) id=null;
      }
      if(id) found.add(id);
    }
    return [...found];
  }
  async function readJournal(frame,done,reader,quests){
    function prepare(boxes,threshold=195){
      const canvas=document.createElement('canvas');
      const scale=2.6*25/boxes[0][3],step=78;
      canvas.width=Math.round(boxes[0][2]*scale)+32;
      canvas.height=boxes.length*step+14;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      for(const [i,[x,y,w,h]] of boxes.entries()){
        const src=document.createElement('canvas');
        src.width=Math.round(w);src.height=Math.round(h);
        const sub=src.getContext('2d'),pixels=sub.createImageData(src.width,src.height);
        for(let p=0;p<pixels.data.length;p+=4){
          const k=4*(Math.round(x)+(p/4)%src.width+frame.width*(Math.round(y)+Math.floor(p/4/src.width)));
          const v=Math.min(frame.data[k],frame.data[k+1]);
          pixels.data[p]=pixels.data[p+1]=pixels.data[p+2]=128+4*(threshold-v);
          pixels.data[p+3]=255;
        }
        sub.putImageData(pixels,0,0);
        ctx.drawImage(src,14,10+i*step,w*scale,h*scale);
      }
      return canvas;
    }
    for(const hit of journal(frame,done)){
      const word=core.norm(await reader.read(prepare([hit.label])));
      if(!word.startsWith(done?'terminees':'en cours')) continue;
      const text=await reader.read(prepare(hit.rows),'6');
      let ids=questMatches(quests,text);
      // The selected quest sits on a lighter background. JPEG compression
      // can blend it into the highlight. Retry without combining guesses.
      if(ids.length<hit.rows.length){
        const retry=await reader.read(prepare(hit.rows,219),'6');
        const alternate=questMatches(quests,retry);
        if(alternate.length>ids.length && alternate.length<=hit.rows.length) ids=alternate;
      }
      return {ids,count:hit.rows.length};
    }
    return null;
  }

  // Each open bank panel has two adjacent lavender sort/filter controls.
  // Fit both 5x9 grids using their borders, then require a matching pair.
  function bank(frame){
    const bars=[];
    runs(frame,(r,g,b)=>b>=181 && b-r>29 && r>122 && Math.abs(g-r)<20,80,2,(x,y,w)=>{
      if(w>470) return;
      const prev=bars.at(-1);
      if(!prev || prev.y!==y || Math.abs(prev.w-w)>w*.04 || Math.abs(prev.x+prev.w+w*.057-x)>w*.035){
        bars.push({x,y,w});return;
      }
      prev.pair=true;
    });
    const grids=[];
    for(const {x,y,w,pair} of bars){
      if(!pair) continue;
      const pitch=w*.392;
      if(grids.some(g=>Math.abs(g.x-x)<pitch && Math.abs(g.y-y)<pitch)) continue;
      const t=pitch/1.03,cy=y+1.08*pitch;
      const boxes=bag.locate(frame,{x:x+.49*pitch-7.58*t,y:cy+7.2*t,t},true);
      if(boxes?.length>=6 && Math.abs(boxes[0][1]-cy)<.58*pitch) grids.push({x,y,pitch,boxes});
    }
    if(grids.length!==2) return null;
    const [left,right]=grids.sort((a,b)=>a.x-b.x);
    if(Math.abs(left.pitch-right.pitch)>left.pitch*.07 || right.x-left.x<5*left.pitch) return null;
    return {bank:left.boxes,bag:right.boxes};
  }

  // The grid fit can extrapolate a row hidden under a header or tooltip.
  // Check each of the four borders independently, including near both corners.
  function complete({data,width,height},[cx,cy,size]){
    const half=size/2;
    if(size<27 || cx-half<0 || cy-half<0 || cx+half>width || cy+half>height) return false;
    const radius=Math.max(2,Math.round(size*.063));
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      let hits=0,run=0;
      for(let i=-10;i<=10;i++){
        let lo=255,hi=0;
        for(let k=-radius;k<=radius;k++){
          const x=Math.floor(cx+(half+k)*dx+i*dy*size*.042);
          const y=Math.floor(cy+(half+k)*dy+i*dx*size*.042);
          if(x<0 || y<0 || x>=width || y>=height) continue;
          const p=4*(x+width*y),v=(data[p]+2*data[p+1]+data[p+2])*.25;
          hi=Math.max(hi,v);lo=Math.min(lo,v);
        }
        // The translucent black tooltip dims both the outline and the
        // interior, even where its own white text preserves contrast.
        if(hi>=85 && hi-lo>=30){hits++;run=0;}
        else if(++run>=3) return false;
      }
      if(hits<18) return false;
    }
    return true;
  }

  // Ten rows of 7-bit glyphs for a white stack count. Match each digit with
  // a local offset because Unity snaps text and grid borders independently.
  const glyphs=[
    [28,62,99,99,99,99,99,99,62,28], [12,60,60,12,12,12,12,12,12,62],
    [28,62,51,35,3,6,12,24,48,63], [63,63,6,12,30,31,3,3,99,62],
    [3,7,15,15,27,51,127,63,3,3], [63,63,48,48,62,35,3,3,99,62],
    [12,12,24,60,63,51,99,99,51,30], [63,63,3,3,6,6,12,12,24,24],
    [28,62,51,51,62,63,99,99,99,62], [28,63,99,99,99,63,31,6,6,12]
  ];
  const bits=Array.from({length:128},(_,n)=>n.toString(2).split('1').length-1);
  function quantity({data,width},[cx,cy,size]){
    const scale=size/61;
    function white(x,y){
      const pos=4*(Math.floor(cx+(x-30.5)*scale)+width*Math.floor(cy+(y-30.5)*scale));
      return Math.min(data[pos],data[pos+1],data[pos+2])>=173?1:0;
    }
    let n=0,worst=0;
    for(let i=0;i<6;i++){
      const x=Math.round(5.5+i*8.6);
      let best=99,digit=0;
      for(let dx=-2;dx<=2;dx++){
        const rows=[];
        for(let y=7;y<=22;y++){
          let mask=0;
          for(let k=0;k<7;k++) mask=2*mask+white(x+dx+k,y);
          rows.push(mask);
        }
        for(let dy=0;dy<=5;dy++){
          for(let j=0;j<10;j++){
            let cost=.6*Math.abs(dx)+.6*Math.abs(dy-2);
            for(let k=0;k<10;k++) cost+=bits[rows[dy+k]^glyphs[j][k]];
            cost+=.5*((dy?bits[rows[dy-1]]:0)+bits[rows[dy+10]]);
            if(cost<best){best=cost;digit=j;}
          }
        }
      }
      if(best>(i && (digit===0 || digit===1)?19:digit===7?13:15.5) || (!i && !digit)) break;
      worst=Math.max(best,worst);
      n=n*10+digit;
    }
    // A clean, empty digit area means a single item. Treat a partly
    // recognised or truncated count as unknown, never as a single unit.
    let ink=0;
    if(!n) for(let y=8;y<=19;y++) for(let x=4;x<=11;x++) ink+=white(x,y);
    return {n:n||1,unsure:worst>=13 || n===1 || ink>=14 || n>=100000};
  }

  const api={quantity,complete,journal,questMatches,readJournal,bank};
  if(node) module.exports=api;else root.CollectionScan=api;
})(globalThis);
