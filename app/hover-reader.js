// French DOFUS item tooltips. Keep the title separate from weight, lot and price.
(function(root){
  'use strict';
  const node=typeof module==='object';
  const core=node?require('./core'):root.Pocket;
  const compact=s=>core.norm(s).replaceAll(' ','');
  const indexes=new WeakMap();
  function match(catalog,raw){
    const title=raw.split(/\b(?:niv(?:eau)?\.?\s*\d|poids\b|prix moyen\b)/i)[0].trim();
    const lines=title.split(/\r?\n/).map(compact).filter(Boolean).slice(0,2);
    if(!lines.length) return null;
    if(!indexes.has(catalog)){
      const index=new Map();
      for(const {id,name} of catalog.values()){
        const k=compact(name);
        if(!index.has(k)) index.set(k,[]);
        index.get(k).push(id);
      }
      indexes.set(catalog,index);
    }
    // The icon and a partial OCR prefix cannot identify a tooltip.
    const key=lines.join('');
    const exact=key.length>=3 && indexes.get(catalog).get(key);
    return exact?.length===1?{id:exact[0],exact:true}:null;
  }

  // The info card spans ~6.35 slot widths and can open on either side.
  // Find a flat blue-violet header strip, then check the white name and
  // the smaller level line against the frame taken before moving the mouse.
  function locate(frame,size,base){
    const {data:p,width:w,height:h}=frame;
    const top=Math.max(1,Math.round(size*.04)),min=size*5.8,max=size*6.9;
    const candidates=[];
    for(let y=1;y<h-size;y+=top){
      let l=0;
      for(let x=0;x<=w;x++){
        const k=4*(w*y+x),a=k-4;
        if(x<w && p[k+2]-p[k]>6 && p[k+2]-p[k]<96 && p[k]<190 &&
          Math.abs(p[k]-p[a])+Math.abs(p[k+1]-p[a+1])+Math.abs(p[k+2]-p[a+2])<20) continue;
        const bw=x-l;
        if(bw>=min && bw<=max && !candidates.some(r=>Math.abs(r.x-l)<size*.24 && y-r.y<size*.65))
          candidates.push({x:l,y,w:bw});
        l=x+1;
      }
    }
    let chosen,score=0;
    for(const rect of candidates){
      const s=rect.w/387,x=rect.x,y=rect.y;
      let bright=0,level=0,changed=0,first=Infinity;
      for(let v=Math.floor(y+10*s);v<y+64*s && v<h;v++){
        for(let u=Math.floor(x+107*s);u<x+380*s && u<w;u++){
          const k=(w*v+u)*4;
          if(Math.min(p[k],p[k+1],p[k+2])<172) continue;
          if(v<y+36*s){bright++;first=Math.min(first,u);}
          else level++;
          if(!base || Math.abs(base.data[k+1]-p[k+1])>38) changed++;
        }
      }
      if(first>x+136*s || bright<34*s*s || level<30*s*s || changed<(bright+level)*.42) continue;
      const rating=Math.min(bright,level*1.8)/(1+Math.abs(rect.w/size-6.35));
      if(rating>score){score=rating;chosen=rect;}
    }
    return chosen;
  }
  function crop(rect,canvas){
    const {x,y,w}=rect,h=w*.27;
    return {x:Math.max(0,x-w*.035)/canvas.width,y:Math.max(0,y-w*.035)/canvas.height,
      w:Math.min(canvas.width-Math.max(0,x-w*.035),w*1.07)/canvas.width,
      h:Math.min(canvas.height-Math.max(0,y-w*.035),h)/canvas.height};
  }
  function prepare(canvas,x,y,w,h,scale,threshold,digits=false){
    const out=document.createElement('canvas');
    out.width=Math.round(w*scale)+28;out.height=Math.round(h*scale)+28;
    const g=out.getContext('2d',{willReadFrequently:true});
    g.fillStyle='white';g.fillRect(0,0,out.width,out.height);
    g.drawImage(canvas,x,y,w,h,14,14,out.width-28,out.height-28);
    const img=g.getImageData(0,0,out.width,out.height),p=img.data;
    for(let j=0;j<p.length;j+=4){
      const lo=Math.min(p[j],p[j+1],p[j+2]),hi=Math.max(p[j],p[j+1],p[j+2]);
      const value=lo-(digits?(hi-lo)*.75:0);
      p[j]=p[j+1]=p[j+2]=128+(threshold-value)*4;
    }
    // The white OCR margin was inverted with the pixels.
    g.putImageData(img,0,0,14,14,out.width-28,out.height-28);
    return out;
  }
  async function title(canvas,base,row,reader,catalog){
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
    const rect=locate(frame,row.box[2]*(canvas.scale||1),base);
    if(!rect) return {};
    const {x,y,w}=rect,s=w/387;
    const area=crop(rect,canvas);
    const img=prepare(canvas,x+109*s,y+9*s,269*s,61*s,3/s,145);
    const raw=await reader.read(img,'6');
    const result=match(catalog,raw);
    if(result?.exact) return {result,area};
    const retry=prepare(canvas,x+109*s,y+9*s,269*s,61*s,4/s,180);
    return {result:match(catalog,await reader.read(retry,'6')),area};
  }
  // Isolate the upper-left counter. A clean corner means one object.
  // A numeric OCR pass checks the existing small-glyph recogniser.
  async function quantity(canvas,row,reader){
    const [cx,cy,size]=row.box,s=size/61;
    const x=cx-size/2,y=cy-size/2;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const patch=ctx.getImageData(Math.round(x+3*s),Math.round(y+7*s),Math.round(54*s),Math.round(14*s));
    const p=patch.data;
    let ink=0,blank=0,end=0;
    for(let i=0;i<patch.width;i++){
      let hits=0;
      for(let j=0;j<patch.height;j++){
        const k=4*(j*patch.width+i);
        const low=Math.min(p[k],p[k+1],p[k+2]);
        if(low-.75*(Math.max(p[k],p[k+1],p[k+2])-low)>154) hits++;
      }
      if(i<9*s) ink+=hits;
      if(hits){blank=0;end=i+1;}
      else if(++blank>2.8*s && i>=9*s) break;
    }
    if(ink<3*s*s) return {n:row.n,known:row.n===1};
    const w=Math.min(55,Math.max(11,end/s+2));
    const img=prepare(canvas,x+2*s,y+6*s,w*s,16*s,5/s,146,true);
    let value=(await reader.read(img)).replace(/\s/g,'');
    if(+value!==row.n || row.n===1){
      const retry=(await reader.read(img,'8')).replace(/\s/g,'');
      if(+retry===row.n && row.n>1 || !value) value=retry;
    }
    if(!/^[1-9]\d{0,8}$/.test(value)) return {n:row.n,known:false};
    const n=Number(value);
    if(n===row.n && n>1 && Math.abs(end/s-n.toString().length*8.6)<4)
      return {n,known:true};
    return {n:row.n>1?row.n:n,known:false};
  }

  // One wheel tick may leave both edge rows partly clipped. Vote on
  // vertical displacement with the surviving icons in each column. A single
  // missing counter or clipped slot must not invalidate the whole page.
  function overlap(before,after){
    const fresh={queue:after.slice(),matched:0,stationary:false};
    if(!before.length || !after.length) return fresh;
    const groups=[];
    for(const a of before) for(const b of after){
      const [x,y,size]=a.box,dy=y-b.box[1];
      if(a.place!==b.place || dy<-.18*size || Math.abs(x-b.box[0])>.18*size || Math.abs(size-b.box[2])>.08*size) continue;
      let diff=0,total=0;
      for(let i=0;i<a.signature.length;i++){
        const u=a.signature[i],v=b.signature[i];
        diff+=(u-v)**2;total+=u*u+v*v;
      }
      if(!total || diff>.16*total) continue;
      let group=groups.find(g=>Math.abs(g.dy-dy)<.18*size);
      if(!group){group={dy,score:0,seen:new Set()};groups.push(group);}
      group.score+=(a.n===b.n?2:1)*(1-6*diff/total)**2;
      if(a.n===b.n || !a.countKnown || !b.countKnown) group.seen.add(b);
    }
    const best=groups.sort((a,b)=>b.score-a.score)[0];
    if(!best) return fresh;
    const matched=best.seen.size;
    return {queue:after.filter(b=>!best.seen.has(b)),matched,
      stationary:Math.abs(best.dy)<1.6 && matched===before.length && matched===after.length};
  }
  // Keep one independent traversal per panel. A wheel event can be lost
  // or the thumb can advance by less than a pixel on a very large bank.
  // Always compare the cells too, even when the thumb looks at the end.
  function traversal(){
    let previous=[],lastThumb=null,still=0,seeking=true,turns=0,advanced=false;
    function observe(rows,thumb){
      if(!rows.length) return {done:true,warning:previous.length || thumb?'Grille momentanément vide.':''};
      const diff=overlap(previous,rows);
      const moved=thumb && lastThumb && Math.abs(thumb.offset-lastThumb.offset)>1;
      const unchanged=diff.stationary && !moved;
      still=unchanged?still+1:0;
      lastThumb=thumb || lastThumb;
      const atEdge=seeking?lastThumb?.top:lastThumb?.bottom;
      const blocked=still>=5 || turns>=2000;
      const reached=still>=(atEdge?2:3) && (!lastThumb || atEdge);
      let queue=diff.queue,warning='';
      if(seeking){
        if(!reached && !blocked){
          previous=rows;turns++;
          return {up:true,retry:still};
        }
        if(blocked) warning='Haut de la grille non confirmé.';
        seeking=false;still=turns=0;
        queue=rows.slice();
      }else{
        if(reached || blocked){
          if(blocked) warning='Défilement bloqué avant la fin de la grille.';
          else if(!lastThumb && !advanced && rows.length>=40) warning='Aucun déplacement visible. Bas de grille non confirmé.';
          return {done:true,warning};
        }
        if(!unchanged){
          advanced=true;
          // No visual overlap after a large scroll: inspect every visible
          // item and keep both this page and the previous observations.
          if((moved && diff.stationary) || !diff.matched){
            queue=rows.slice();
            if(!diff.matched && previous.length>6 && rows.length>6)
              warning='Deux vues sans rangée commune. Vérifie les éventuels manques.';
          }
        }
      }
      previous=rows;turns++;
      return {up:false,queue,retry:still,warning};
    }
    return {observe};
  }
  function resolve(row,result,count,stale=false){
    if(stale || !result?.exact || !result.id) return null;
    const item=result.id,agrees=!row.recognized || item===row.item;
    return {...row,item,options:[...new Set([item,...row.options])],n:count.n,countKnown:count.known,
      recognized:true,confident:agrees && count.known,
      note:!agrees?'Nom et icône différents':!count.known?'Quantité à vérifier':''};
  }
  const api={match,locate,title,quantity,overlap,traversal,resolve};
  if(node) module.exports=api;else root.HoverReader=api;
})(globalThis);
