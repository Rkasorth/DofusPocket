// Independent of equipped-slot classification. Only scan a visible five-column
// bag next to the character panel, never blank space or the equipped slots.
(function(root){
  'use strict';
  const inv=typeof module==='object'?require('./inventory.js'):root.Inventory;
  function locate(frame,area,clipped=false){
    if(!area) return null;
    const {width:w,height:h,data}=frame,{x,y,t}=area;
    const left=x+7.58*t,top=y-7.2*t;
    if(left+(clipped?2.95:4.48)*t>w || top+1.5*t>h) return null;
    // Sum border contrast down columns or along rows. Fit a single pitch
    // to each axis, allowing for fractional scaling and partial scrolling.
    const lum=i=>(data[i]+2*data[i+1]+data[i+2])*.25;
    function axis(vertical,first,count,a,b){
      const size=vertical?w:h,step=vertical?4:4*w,across=vertical?4*w:4;
      const strength=new Float32Array(size);
      const limit=Math.min(size-1,Math.ceil(first+(count+.36)*t));
      a=Math.max(1,Math.round(a));b=Math.min((vertical?h:w)-1,Math.round(b));
      const stride=Math.max(1,Math.floor((b-a)/112));
      for(let i=Math.max(1,Math.floor(first-t));i<=limit;i++){
        let sum=0;
        for(let j=a;j<b;j+=stride){
          const p=i*step+j*across;
          sum+=Math.min(62,Math.abs(lum(p)-lum(p-step)));
        }
        strength[i]=sum*stride/(b-a);
      }
      let best=0,centres;
      const offset=vertical?.2:.53;
      for(let init=Math.round(first-offset*t);init<=first+offset*t;init++){
        for(let k=0;k<=15;k++){
          const pitch=t*(1.002+k*.004);
          for(let ratio of [.88,.9,.92,.94]){
            let score=0,hits=0;
            for(let i=0;i<count;i++){
              const pos=init+i*pitch;
              const l=strength[Math.round(pos-t*ratio/2)]||0,r=strength[Math.round(pos+t*ratio/2)]||0;
              if(l>9 && r>9) hits++;
              score+=Math.min(38,l)+Math.min(38,r);
            }
            score=score/count-8*Math.abs(init-first)/t;
            if(hits>=count*.55 && score>best){
              best=score;
              centres=Array.from({length:count},(_,i)=>init+i*pitch);
            }
          }
        }
      }
      return best>=22?centres:null;
    }
    const cols=axis(true,left,5,top-.4*t,top+8.6*t);
    if(!cols) return null;
    const rows=axis(false,top,Math.min(9,Math.floor((h-top-.43*t)/(1.03*t))+1),left-.4*t,left+4.5*t);
    if(!rows) return null;
    return rows.flatMap(cy=>cols.map(cx=>[cx,cy,.91*t])).filter(([cx,cy,r])=>
      cx-r/2>=0 && cx+r/2<=w && cy-r/2>=0 && cy+r/2<=h);
  }

  // Compare a sparse set of colours first so we only need the full matcher
  // on a short list. Shared icons cannot identify a unique item.
  const points=[15,18,20,26,33,40,43,49,53,58,63,68,74,77,79,82,87,92,97,100,103,106,110,117,123,125,128];
  const indices=new WeakMap();
  // Compare the artwork independently of the count, lock and link badges.
  // Only the active scan keeps these small, background-relative colour samples.
  function prepare(cell,n){
    const ignore=cell.ignore=new Uint8Array(144);
    const signature=new Int16Array(6*6*3);
    const digits=n>1?1+Math.ceil(String(n).length*1.85):0;
    let power=0;
    for(let i=0;i<144;i++){
      const x=i%12,y=Math.floor(i/12);
      if(y<4 && x<digits || x>=9 && (y<3 || y>=9)) ignore[i]=1;
      const p=3*(Math.floor(y/2)*6+Math.floor(x/2));
      for(let c=0;c<3;c++){
        const value=cell.samples[1][3*i+c]-cell.bg[c];
        if(y>=4 && !(x>=8 && y>=8)) signature[p+c]+=Math.round(value/4);
        if(!ignore[i]) power+=value*value;
      }
    }
    cell.power=power/432;
    return signature;
  }
  // The inventory can stop between pixels when scrolling. Refine the
  // leading candidates at small offsets without resampling the whole frame.
  function refine(colors,cell,matches){
    const top=matches.slice(0,8);
    const db={colors,groups:{bag:top.map(m=>m.item)}};
    const best=new Map(top.map(m=>[m.item,m]));
    for(const dy of [-1,0,1]) for(const dx of [-1,0,1]){
      if(!dx && !dy) continue;
      const samples=cell.samples.map(src=>{
        const dst=new Float32Array(src.length);
        for(let i=0;i<144;i++){
          const x=i%12+dx,y=Math.floor(i/12)+dy;
          const h=x<0||x>=12||cell.ignore?.[i+dx]?0:dx;
          const v=y<0||y>=12||cell.ignore?.[i+dy*12]?0:dy*12;
          const diag=cell.ignore?.[i+h+v]?0:h+v;
          for(let c=0;c<3;c++){
            const p=3*i+c;
            dst[p]=.49*src[p]+.21*(src[p+h*3]+src[p+v*3])+.09*src[p+diag*3];
          }
        }
        return dst;
      });
      for(const m of inv.rank(db,'bag',{...cell,samples})){
        if(m.error<best.get(m.item).error) best.set(m.item,m);
      }
    }
    return [...best.values()].sort((a,b)=>a.error-b.error);
  }
  function identify(db,cell,details=false){
    if(cell.power<(details && cell.ignore?120:170)) return null;
    if(!indices.has(db)){
      const icons=new Map();
      for(const item of db.all) if(item.idx>=0){
        const old=icons.get(item.idx);
        if(old && old.item.name!==item.name) old.variants.push(item.id);
        else if(!old) icons.set(item.idx,{item,variants:[]});
      }
      indices.set(db,{icons,all:Array.from(icons.values(),x=>x.item)});
    }
    const {icons,all}=indices.get(db),img=cell.samples[1],colors=db.colors,bg=cell.bg;
    const scores=new Float64Array(all.length);
    for(let i=0;i<all.length;i++){
      let normal=0,bright=0;
      const base=all[i].idx*576;
      for(const p of points){
        if(cell.ignore?.[p]) continue;
        const pos=base+p*4,a=colors[pos+3]/255;
        for(let c=0;c<3;c++){
          const v=img[p*3+c]-bg[c]*(1-a),ref=colors[pos+c];
          normal+=(v-a*ref)**2;bright+=(v-a*Math.min(255,ref*2))**2;
        }
      }
      scores[i]=Math.min(normal,bright);
    }
    const cutoff=scores.slice().sort()[39];
    const shortlist=all.filter((_,i)=>scores[i]<=cutoff);
    let matches=inv.rank({colors,groups:{bag:shortlist}},'bag',cell);
    if(details) matches=refine(colors,cell,matches);
    const [best,other]=matches;
    if(!best) return null;
    const variants=icons.get(best.item.idx).variants;
    if(details) return {item:best.item.id,quality:best.error,
      confident:!variants.length && best.error<.42 && (!other || best.error<other.error*.75),
      options:[best.item.id,...variants.slice(0,10),...matches.slice(1,5).map(m=>m.item.id)]};
    if(variants.length || best.error>.32 || other && best.error>=other.error*.59) return null;
    return best.item.id;
  }
  function scan(frame,area,db){
    const boxes=locate(frame,area);
    if(!boxes?.length) return null;
    return boxes.map(box=>identify(db,inv.sample(frame,...box))).filter(Boolean);
  }
  const api={locate,identify,prepare,scan};
  if(typeof module==='object') module.exports=api;else root.Bag=api;
})(globalThis);
