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

  // A bright display, a selected filter or a tooltip can change the colour
  // of the controls. In that case find the repeated edges of the slots
  // themselves. A row has five nearly equal horizontal strokes and the
  // opposite stroke is about 0.89 of a pitch away.
  function gridEdges({data,width,height}){
    const groups=[],stride=width*4;
    for(let y=1;y<height;y++){
      const lines=[];
      let start=-1,end=-1;
      for(let x=0,p=y*stride;x<width;x++,p+=4){
        const delta=data[p]+2*data[p+1]+data[p+2]-data[p-stride]-2*data[p-stride+1]-data[p-stride+2];
        if(Math.abs(delta)>=48){
          if(start<0) start=x;
          end=x;
        }
        if(start>=0 && (x-end>2 || x===width-1)){
          const length=end-start+1;
          if(length>=19 && length<=210) lines.push({cx:(start+end+1)/2,length});
          start=-1;
        }
      }
      for(let i=0;i+4<lines.length;i++){
        const cx=lines[i].cx,pitch=(lines[i+4].cx-cx)/4;
        if(pitch<30 || pitch>220) continue;
        let valid=true;
        for(let j=0;j<5;j++){
          const line=lines[i+j];
          if(line.length<.67*pitch || line.length>pitch || Math.abs(line.cx-cx-j*pitch)>.085*pitch){
            valid=false;break;
          }
        }
        if(!valid) continue;
        let group=groups.find(g=>Math.abs(g.cx-cx)<pitch*.1 && Math.abs(g.pitch-pitch)<pitch*.04);
        if(!group){
          group={cx,pitch,edges:[]};groups.push(group);
        }
        group.edges.push(y);
        i+=4;
      }
    }
    const seeds=[];
    for(const {cx,pitch,edges} of groups){
      const rows=[];
      for(const y of edges){
        if(y<(rows.at(-1)??-pitch)+.4*pitch) continue;
        const bottom=edges.find(b=>b-y>.82*pitch && b-y<.96*pitch);
        if(bottom) rows.push((y+bottom)/2);
      }
      if(rows.length<3) continue;
      const first=rows[0],last=rows.at(-1);
      const step=(last-first)/Math.round((last-first)/pitch);
      if(Math.abs(step-pitch)>.05*pitch) continue;
      seeds.push({cx,cy:first,pitch:step});
    }
    return seeds;
  }
  // The distance between the centres of the two filter controls spans
  // 2.7 slots. Measure it on several scanlines so text and rounded corners
  // do not move the predicted last column or last row.
  function controls(frame,dark){
    const panels=[];
    const match=dark?(r,g,b)=>r>=64 && b-r>16 && Math.abs(g-r)<17:
      (r,g,b)=>b>=181 && b-r>29 && r>122 && Math.abs(g-r)<20;
    let prev;
    runs(frame,match,65,2,(x,y,w)=>{
      const a=prev;
      prev={x,y,w};
      if(!a || a.y!==y || w>490 || Math.abs(a.w-w)>w*.04 || Math.abs(a.x+a.w+w*.057-x)>w*.04) return;
      const pitch=(x-a.x+(w-a.w)/2)/2.7;
      const hit=panels.find(g=>Math.abs(g.x-a.x)<pitch*.14 && y-g.y<pitch*.5 && Math.abs(g.pitch-pitch)<pitch*.03);
      if(hit){hit.steps.push(pitch);hit.starts.push(a.x);}
      else panels.push({x:a.x,y,pitch,steps:[pitch],starts:[a.x]});
    });
    const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
    return panels.filter(p=>p.steps.length>=Math.max(2,p.pitch*.05)).map(p=>{
      const pitch=median(p.steps);
      return {cx:median(p.starts)+.48*pitch,cy:p.y+1.1*pitch,pitch};
    });
  }

  // The scroll thumb is a narrow, bright strip *inside* the panel.
  // Derive the track from the stationary filters, never from a clipped row.
  function scrollTrack({width,height,data},{cx,cy,pitch:p}){
    const origin=[cx,cy,p*.89];
    const top=Math.round(cy-.45*p),bottom=Math.round(cy+8.45*p);
    const result={origin,thumb:null};
    if(top<0 || bottom>height || cx+5*p>=width) return result;
    const x0=Math.round(cx+4.65*p),x1=Math.round(cx+4.99*p);
    const light=k=>Math.min(data[k],data[k+1],data[k+2]);
    let start=-1,end=-1,run=-1,last=-1;
    for(let y=top;y<bottom;y++){
      // A bright game background can be visible just beyond the track.
      // Consider separate white spans, ignoring those cut by the edges.
      let left=-1;
      for(let x=x0;x<=x1;x++){
        if(light(4*(width*y+x))>=172){
          if(left<0) left=x;
          continue;
        }
        if(left<0) continue;
        const w=x-left,mid=(x+left-1)/2;
        const valid=left>x0 && w>=.04*p && w<=.18*p && Math.abs(mid-cx-4.85*p)<=.095*p;
        left=-1;
        if(!valid) continue;
        if(run<0 || y-last>Math.max(2,.04*p)) run=y;
        last=y;
        if(last-run>end-start){start=run;end=last;}
        break;
      }
    }
    if(start<0 || end-start<.15*p || end-start>8.85*p) return result;
    const margin=.085*p;
    result.thumb={top:start-top<=margin,bottom:bottom-1-end<=margin,
      offset:start-top,range:bottom-top-1-(end-start)};
    return result;
  }

  function bank(frame,hover=false){
    const grids=[];
    const visible=boxes=>boxes.filter(box=>complete(frame,box,true));
    function fit({cx,cy,pitch},header){
      const old=grids.find(g=>Math.abs(g.cx-cx)<pitch && Math.abs(g.cy-cy)<8*pitch);
      if(old && old.boxes.length===45) return;
      const t=pitch/1.03;
      let boxes=bag.locate(frame,{x:cx-7.58*t,y:cy+7.2*t,t},true);
      if(!boxes?.length || Math.abs(boxes[0][1]-cy)>.58*pitch) boxes=[];
      // A tooltip can hide some columns of the first rows.
      while(boxes.length>=5){
        const row=boxes.slice(0,5).map(([x,y,d])=>[x,y-pitch,d]);
        if(!visible(row).length) break;
        boxes.unshift(...row);
      }
      boxes=visible(boxes.slice(0,45));
      // Empty slots have no bright outline, so a sparse bank can fail the
      // full-grid fit. Project from the controls or repeated edges instead.
      const projected=visible(Array.from({length:45},(_,i)=>
        [cx+i%5*pitch,cy+Math.floor(i/5)*pitch,pitch*.89]));
      if(projected.length>boxes.length) boxes=projected;
      if(old && old.boxes.length>=boxes.length) return;
      if(!header && boxes.length<6) return;
      if(old) grids.splice(grids.indexOf(old),1);
      grids.push({cx,cy,pitch,boxes,header});
    }
    function pair(){
      const pairs=[];
      for(const left of grids) for(const right of grids){
        if(right.cx-left.cx<5*left.pitch || Math.abs(left.pitch-right.pitch)>left.pitch*.07) continue;
        if(!left.boxes.length && !right.boxes.length) continue;
        // Require both sets of matching controls when one panel has too
        // few visible slots to independently establish its geometry.
        if(Math.min(left.boxes.length,right.boxes.length)<6 &&
           (!left.header || !right.header || Math.abs(left.cy-right.cy)>left.pitch*.25 ||
            Math.abs(left.pitch-right.pitch)>left.pitch*.025)) continue;
        const balance=({cx,cy,pitch})=>[cx+1.36*pitch,cy+8.75*pitch,3.10*pitch,.4*pitch];
        const tracks=hover?{bank:left.header?scrollTrack(frame,left):null,
          bag:right.header?scrollTrack(frame,right):null}:undefined;
        pairs.push({bank:left.boxes,bag:right.boxes,wallets:{bank:balance(left),bag:balance(right)},tracks});
      }
      return pairs.length===1?pairs[0]:null;
    }
    for(const dark of [false,true]){
      for(const panel of controls(frame,dark)) fit(panel,true);
      const matched=pair();
      if(matched) return matched;
    }
    for(const panel of gridEdges(frame)) fit(panel,false);
    return pair();
  }

  // The grid fit can extrapolate a row hidden under a header or tooltip.
  // Check each of the four borders independently, including near both corners.
  function complete({data,width,height},[cx,cy,size],paired=false){
    const half=size/2;
    if(size<27 || cx-half<0 || cy-half<0 || cx+half>width || cy+half>height) return false;
    const radius=Math.max(paired?3:2,Math.round(size*.063));
    let bright=0,normal=true;
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      let hits=0,run=0,dimHits=0,dimRun=0;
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
        if(hi>=110) bright++;
        if(hi>=85 && hi-lo>=30){hits++;run=0;}
        else if(++run>=3) normal=false;
        if(hi>=43 && hi-lo>=13){dimHits++;dimRun=0;}
        else if(++dimRun>=3) return false;
      }
      if(hits<18) normal=false;
      if(dimHits<18 || (!paired && !normal)) return false;
    }
    // Lower the contrast floor only for a uniformly dark slot, never for
    // a dark overlay obscuring part of an otherwise bright one.
    return normal || paired && bright<42;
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
  // Small white digits on the dark theme lose whole strokes when reduced
  // to a binary mask. Compare continuous brightness to each centred, unit
  // length glyph, including one blank line above and below the digit.
  const templates=glyphs.map(glyph=>{
    const mask=Array.from({length:84},(_,k)=>((glyph[Math.floor(k/7)-1]||0)>>(6-k%7))&1);
    const mean=mask.reduce((a,b)=>a+b)/mask.length;
    return mask.map(x=>(x-mean)/Math.sqrt(mean*(1-mean)*mask.length));
  });
  function darkQuantity({data,width},[cx,cy,size]){
    const scale=size/61,stride=4*width;
    function ink(p){
      const r=data[p],g=data[p+1],b=data[p+2],low=Math.min(r,g,b);
      return Math.max(0,low-.9*(Math.max(r,g,b)-low)-60);
    }
    function pixel(x,y){
      const u=cx+(x-30.5)*scale-.5,v=cy+(y-30.5)*scale-.5;
      const l=Math.floor(u),t=Math.floor(v),p=4*(l+t*width),a=u-l,b=v-t;
      return (1-b)*((1-a)*ink(p)+a*ink(p+4))+b*((1-a)*ink(p+stride)+a*ink(p+stride+4));
    }
    const patch=new Float32Array(84);
    let n=0,unsure=false,first;
    for(let i=0;i<6;i++){
      const scores=new Float32Array(10),offsets=[];
      for(let dx=-2.5;dx<=2.5;dx+=.5) for(let dy=-2;dy<=2;dy+=.5){
        let sum=0,squares=0;
        for(let k=0;k<84;k++){
          const value=pixel(5.5+i*8.6+dx+k%7,8+dy+Math.floor(k/7));
          sum+=value;squares+=value*value;patch[k]=value;
        }
        // The floor prevents nearly uniform backgrounds from matching.
        const norm=Math.sqrt(Math.max(80000,squares-sum*sum/84));
        for(let j=0;j<10;j++){
          let dot=0;
          for(let k=0;k<84;k++) dot+=patch[k]*templates[j][k];
          const score=dot/norm-.012*(Math.abs(dx)+Math.abs(dy));
          if(score>scores[j]){scores[j]=score;offsets[j]={dx,dy};}
        }
      }
      const best=Math.max(...scores),digit=scores.indexOf(best),pos=offsets[digit];
      // All digits must share a baseline. Do not append a bright part of
      // the item underneath a stack count as a spurious extra digit.
      if(best<(i ? .54 : .68) || (!i && !digit) ||
         (first && (Math.abs(first.dx-pos.dx)>1.5 || Math.abs(first.dy-pos.dy)>1))){
        if(best>.45) unsure=true;
        break;
      }
      first ||= pos;
      scores[digit]=0;
      if(best<.68 || best-Math.max(...scores)<.07) unsure=true;
      n=n*10+digit;
    }
    return {n:n||1,unsure:unsure || n===1 || n>=100000};
  }
  function quantity({data,width},[cx,cy,size],threshold=173){
    const scale=size/61;
    function white(x,y){
      const pos=4*(Math.floor(cx+(x-30.5)*scale)+width*Math.floor(cy+(y-30.5)*scale));
      return Math.min(data[pos],data[pos+1],data[pos+2])>=threshold?1:0;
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

  const api={quantity,darkQuantity,complete,journal,questMatches,readJournal,bank,scrollTrack};
  if(node) module.exports=api;else root.CollectionScan=api;
})(globalThis);
