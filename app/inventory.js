/* Locate the repeated equipment borders, independently of character, language and theme. */
(function(root){
  'use strict';
  const slots=[
    ['hat','Coiffe'],['cape','Cape'],['amulet','Amulette'],['ring','Anneau 1'],['ring','Anneau 2'],
    ['belt','Ceinture'],['feet','Bottes'],['weapon','Arme'],['shield','Bouclier'],['pet','Familier / monture'],
    ...Array.from({length:6},(_,i)=>['relic','Dofus / trophée '+(i+1)])
  ];
  const grid=[
    [-.31,-7.86],[-.31,-6.89],[5.31,-7.86],[5.31,-6.89],[5.31,-5.92],[5.31,-4.95],[5.31,-3.98],
    [-.31,-4.30],[-.31,-3.33],[-.31,-1.37],...[0,1,2,3,4,5].map(x=>[x,0])
  ];
  const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
  const layout=(x,y,t)=>grid.map(([dx,dy])=>[x+dx*t,y+dy*t,.86*t]);

  function locate({data,width:w,height:h}) {
    if(h<180 || w<138) return null;
    const n=w*h, lum=new Uint8Array(n);
    for(let i=0,j=0;i<n;i++,j+=4) lum[i]=(data[j]+2*data[j+1]+data[j+2])>>2;
    // Integrals of horizontal and vertical edge strength allow constant-time tests.
    const hor=new Uint32Array(n),ver=new Uint32Array(n);
    for(let y=1;y<h;y++) {
      let s=0;
      for(let i=y*w+1;i<(y+1)*w;i++) {
        s+=Math.min(70,Math.abs(lum[i]-lum[i-w]));hor[i]=s;
        ver[i]=ver[i-w]+Math.min(70,Math.abs(lum[i]-lum[i-1]));
      }
    }
    function vx(x,y1,y2) {return (ver[y2*w+x]-ver[y1*w+x])/(y2-y1);}
    function hy(x1,x2,y) {return (hor[y*w+x2]-hor[y*w+x1])/(x2-x1);}
    function vpeak(x,y1,y2,r) {
      let v=0;
      for(let i=Math.round(x)-r;i<=Math.round(x)+r;i++) if(i>0&&i<w) v=Math.max(v,vx(i,y1,y2));
      return v;
    }
    function hpeak(x1,x2,y,r) {
      let v=0;
      for(let i=Math.round(y)-r;i<=Math.round(y)+r;i++)if(i>0&&i<h) v=Math.max(v,hy(x1,x2,i));
      return v;
    }
    function verify(x,y,t) {
      if(x-.75*t<0 || x+5.75*t>=w || y-8.32*t<0 || y+.43*t>=h) return 0;
      let score=0,hits=0;
      for(const [a,b,s] of layout(x,y,t)) {
        const r=Math.max(2,Math.ceil(.06*t)),m=.34*s;
        const l=Math.ceil(a-m),u=Math.ceil(b-m),rt=Math.floor(a+m),bt=Math.floor(b+m);
        const vs=[vpeak(a-s*.5,u,bt,r),vpeak(a+s*.5,u,bt,r),hpeak(l,rt,b-s*.5,r),hpeak(l,rt,b+s*.5,r)];
        const strength=vs.reduce((a,b)=>a+Math.min(38,b),0)/4;
        score+=strength;
        if(vs.filter(v=>v>12).length>=3) hits++;
      }
      return hits>=12 ? score/16+hits*.45 : 0;
    }
    let best=null;
    const max=Math.min(135,Math.floor(h/9.5),Math.floor(w/7.4));
    const pairs=new Map();
    const step=45;
    for(let axis=56;axis<w-55;axis+=step) {
      const peaks=[];
      for(let y=160;y<h-1;y++){
        const v=hy(axis-55,axis+55,y);
        if(v<12 || v<hy(axis-55,axis+55,y-1) || v<=hy(axis-55,axis+55,y+1)) continue;
        for(let j=peaks.length-1;j>=0;j--) {
          const [a,av]=peaks[j],s=y-a;
          if(s>max) break;
          if(s<20 || a<8.1*s || Math.min(v,av)<13) continue;
          const lx=Math.max(0,axis-Math.ceil(s*2)),rx=Math.min(w-1,axis+Math.ceil(s*2));
          const strength=Math.min(hy(lx,rx,y),hy(lx,rx,a));
          if(strength<12) continue;
          const k=a*h+y;
          const old=pairs.get(k);
          if(!old||strength>old.strength) pairs.set(k,{axis,a,y,strength});
        }
        peaks.push([y,v]);
      }
    }
    // Fit six equal-width squares and check the two distant vertical columns.
    for(const {axis,a,y} of [...pairs.values()].sort((a,b)=>b.strength-a.strength).slice(0,65)) {
      const s=y-a,u=Math.round(a+.12*s),b=Math.round(y-.12*s);
      const edges=new Float32Array(w);
      for(let x=1;x<w;x++) edges[x]=Math.min(42,vx(x,u,b));
      const values=edges.map((v,i)=>Math.max(v,edges[i-1]||0,edges[i+1]||0));
      const lo=Math.max(1,Math.floor(axis-6.9*s)),hi=Math.min(w-6*s,axis+Math.ceil(s*1.3));
      for(let start=lo;start<hi;start++) {
        if(edges[start]<12) continue;
        for(let end=start+Math.floor(5.45*s);end<=start+6.2*s && end<w-s*.9;end++) {
          if(edges[end]<11) continue;
          const t=(end-start)/5;
          let strength=0, count=0;
          for(let k=0;k<6;k++) {
            const l=values[Math.round(start+k*t)]||0, r=values[Math.round(start+(k+.86)*t)]||0;
            strength+=l+r;
            if(l>11 && r>11) count++;
          }
          if(count<5 || strength<183) continue;
          const x=start+.43*t,cy=(a+y)/2;
          const signal=verify(x,cy,t);
          if(!signal) continue;
          const score=signal + strength/32 + Math.min(45,Math.min(hy(start,Math.round(end+.84*t),y),hy(start,Math.round(end+.84*t),a)))/5 - Math.abs(s-.86*t);
          if(score>33 && (!best||score>best.score)) best={x,y:cy,t,score,boxes:layout(x,cy,t)};
        }
      }
    }
    // Refine each centre separately. A sub-pixel error in the fitted spacing
    // would otherwise move the top row by several pixels.
    if(best) best.boxes=best.boxes.map(([x,y,s])=>{
      function centre(pos,measure,limit) {
        let best=0,at=pos;
        const err=Math.ceil(.085*s),span=Math.round(s/2);
        for(let i=Math.round(pos)-err;i<=Math.round(pos)+err;i++) {
          if(i-span<1 || i+span>=limit) continue;
          const left=measure(i-span),right=measure(i+span);
          const score=Math.min(left,right)+.35*(left+right)-Math.abs(i-pos)*1.25;
          if(score>best) {best=score;at=i;}
        }
        return at;
      }
      const [l,r,u,b]=[x-.32*s,x+.32*s,y-.32*s,y+.32*s].map(Math.round);
      return [centre(x,i=>vx(i,u,b),w),centre(y,i=>hy(l,r,i),h),s];
    });
    return best;
  }

  function database(rows,bytes) {
    const groups={},byId=new Map(),all=[];
    for(const [id,name,kind,level,icon,idx] of rows) {
      const item={id,name,kind,level,icon,idx};
      byId.set(id,item);all.push(item);
      (groups[kind] ||= []).push(item);
    }
    const colors=new Uint8Array(bytes.length*2);
    for(let off=0;off<bytes.length;off+=288)
      for(let k=0;k<144;k++){
        const j=2*off+4*k,p=bytes[off+k],q=bytes[off+144+k];
        colors[j]=(p>>4)*17;colors[j+1]=(p&15)*17;
        colors[j+2]=(q>>4)*17;colors[j+3]=(q&15)*17;
      }
    return {groups,byId,all,colors};
  }

  // Estimate the local background from the perimeter, not from a fixed UI colour.
  function sample({width,height,data},x,y,s) {
    const rgb=[[],[],[]],d=Math.max(4,Math.floor(s*.67));
    for(let i=0;i<d;i++) {
      const a=(i/(d-1)-.5)*.76*s;
      for(const [dx,dy] of [[a,-s*.428],[a,s*.428],[-s*.428,a],[s*.428,a]]) {
        const p=4*(clamp(Math.floor(y+dy),0,height-1)*width+clamp(Math.floor(x+dx),0,width-1));
        for(let c=0;c<3;c++) rgb[c].push(data[p+c]);
      }
    }
    const bg=rgb.map(ch=>ch.sort((a,b)=>a-b)[ch.length>>1]);
    const samples=[];
    for(const ratio of [.8,.88,.96]) {
      const size=s*ratio, img=new Float32Array(144*3);
      for(let j=0;j<144;j++) {
        const sx=x-size/2+(j%12)*size/12, sy=y-size/2+Math.floor(j/12)*size/12;
        const n=Math.max(2,Math.round(size/12));
        for(let dy=0;dy<n;dy++) for(let dx=0;dx<n;dx++) {
          let a=clamp(Math.floor(sx+(dx+.5)*size/(12*n)),0,width-1);
          let b=clamp(Math.floor(sy+(dy+.5)*size/(12*n)),0,height-1);
          const pos=4*(a+b*width);
          for(let c=0;c<3;c++) img[j*3+c]+=data[pos+c]/(n*n);
        }
      }
      samples.push(img);
    }
    const power=samples[1].reduce((sum,v,i)=>sum+(v-bg[i%3])**2,0)/432;
    return {bg,samples,power};
  }

  function rank(db,kind,cell) {
    const {samples,bg,power}=cell, colors=db.colors;
    if(power<105) return [];
    const scores=[];
    for(const item of db.groups[kind]) {
      if(item.idx<0) continue;
      let best=Infinity;
      for(let exposure of [1,1.5,2.2]) {
        let e0=0,e1=0,e2=0;
        for(let k=0,j=item.idx*576;k<432;j+=4) {
          if(cell.ignore?.[k/3]){k+=3;continue;}
          const a=colors[j+3]/255;
          for(let c=0;c<3;c++,k++) {
            const p=bg[c]*(1-a)+Math.min(255,colors[j+c]*exposure)*a;
            e0+=(samples[0][k]-p)**2;
            e1+=(samples[1][k]-p)**2;
            e2+=(samples[2][k]-p)**2;
          }
        }
        best=Math.min(best,e0,e1,e2);
      }
      scores.push({item,error:best/(432*power)});
    }
    scores.sort((a,b)=>a.error-b.error);
    const seen=new Set();
    return scores.filter(({item})=>{
      if(seen.has(item.name)) return false;
      seen.add(item.name); return true;
    });
  }
  function scan(frame,db) {
    const area=locate(frame);
    if(!area) return null;
    const readings=area.boxes.map((box,i)=>{
      const cell=sample(frame,...box);
      const matches=rank(db,slots[i][0],cell);
      const [best,next]=matches;
      const certain=best && best.error<.62 && (!next || best.error<.88*next.error);
      return {id:certain?best.item.id:null, candidates:matches.slice(0,5),power:cell.power};
    });
    return {area,readings};
  }
  const api={slots,locate,layout,scan,database,rank,sample};
  if(typeof module==='object') module.exports=api;else root.Inventory=api;
})(globalThis);
