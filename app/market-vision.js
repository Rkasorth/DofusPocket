// Shared by the local stock worker and the recognition tests.
(function(root){
  'use strict';
  const node=typeof module==='object';
  const I=node?require('./inventory'):root.Inventory;
  const B=node?require('./bag'):root.Bag;
  const C=node?require('./collection-scan'):root.CollectionScan;
  // The trade counter is smaller than the counter in a bank slot. Compare
  // the white strokes at fractional offsets, independently of the artwork.
  const glyphs=[
    [14,17,17,17,17,17,14],[4,12,4,4,4,4,14],[14,17,1,3,6,12,31],[31,4,12,6,1,1,30],
    [2,6,10,18,31,2,2],[31,16,30,3,1,17,14],[6,8,16,30,17,17,14],[31,1,2,4,8,8,8],
    [14,17,17,14,17,17,14],[14,17,17,15,1,2,12]
  ];
  function counter(f,x,y,s){
    const {data:d,width:w}=f;
    function white(a,b){
      const j=(Math.round(a)+w*Math.round(b))*4;
      const v=Math.min(d[j],d[j+1],d[j+2]);
      return Math.max(0,v-.7*(Math.max(d[j],d[j+1],d[j+2])-v)-88);
    }
    let n=0,origin;
    for(let i=0;i<6;i++){
      const scores=Array(10).fill(0),points=[];
      let light=0;
      for(let dx=-2;dx<=2;dx++) for(let dy=-2;dy<=2;dy++){
        if(origin && (Math.abs(origin.dx-dx)>1 || origin.dy!==dy)) continue;
        const patch=[];
        let sum=0,total=0;
        for(let b=-1;b<=7;b++) for(let a=-1;a<=5;a++){
          const v=white(x+(i*7+a+dx)*s,y+(b+dy)*s);
          patch.push(v);sum+=v;total+=v*v;
        }
        light=Math.max(light,sum);
        if(total<34000) continue;
        for(let g=0;g<10;g++){
          let count=0,dot=0;
          for(let k=0;k<35;k++) if(glyphs[g][Math.floor(k/5)]&(16>>(k%5))){
            count++;dot+=patch[8+Math.floor(k/5)*7+k%5];
          }
          const score=(dot-count*sum/63)/Math.sqrt((count-count*count/63)*Math.max(34000,total-sum*sum/63))-.012*(Math.abs(dx)+Math.abs(dy));
          if(score>scores[g]){scores[g]=score;points[g]={dx,dy};}
        }
      }
      const best=Math.max(...scores),digit=scores.indexOf(best);
      if(best<.52 || (!digit&&!n)) return {n:n||1,unsure:!i && light>550 || i>0 && best>.45};
      origin ||= points[digit];
      scores[digit]=0;
      if(best<.56 || best-Math.max(...scores)<.035) return {n:n*10+digit,unsure:true};
      n=n*10+digit;
    }
    return {n,unsure:true};
  }
  function offer(f,db){
    const s=f.width/732,offers=[[],[]];
    for(const side of [0,1]){
      // A genuine empty half contains a centred prompt, not a stack.
      let missing=false;
      for(let i=0;i<18;i++){
        const x=(38+366*side+i%6*53.4)*s,y=(160+Math.floor(i/6)*53)*s;
        const box=[x,y,47*s];
        if(y+24*s>f.height) break;
        const cell=I.sample(f,...box);
        const count=counter(f,x-19*s,y-16*s,s);
        B.prepare(cell,count.n);
        const match=B.identify(db,cell,true);
        if(!match || cell.power<145){
          if(i===0) break;
          missing=true;continue;
        }
        if(missing && match.quality>.35) continue;
        const normal=C.darkQuantity(f,box);
        if(count.unsure && !normal.unsure && normal.n>1 && count.n===normal.n) count.unsure=false;
        offers[side].push({...match,...count,confident:match.confident && match.quality<.31 && !count.unsure});
      }
    }
    return offers;
  }
  function loot(frame,db,{left,cy,scale}){
    const list=[],seen=new Set(),{width:w,height:h,data:d}=frame;
    if(cy-15*scale<0||cy+15*scale>=h || scale<.58) return list;
    // The first icon is fixed. Following icons are separated by the same
    // blue background. Stop at the end of the visible contents of this row.
    const at=(x,y)=>4*(Math.round(x)+w*Math.round(y));
    const bg=at(left+613*scale,cy);
    const columns=[];
    for(let x=620;x<868;x++){
      let hits=0;
      for(let y=-11;y<12;y++){
        const j=at(left+x*scale,cy+y*scale);
        if(Math.abs(d[j]-d[bg])+Math.abs(d[j+1]-d[bg+1])+Math.abs(d[j+2]-d[bg+2])>78) hits++;
      }
      if(hits<2) continue;
      if(!columns.length || x-columns.at(-1).end>3) columns.push({start:x});
      columns.at(-1).end=x;
    }
    for(const {start,end} of columns){
      if(end-start<5 || end-start>30) continue;
      const cx=left+(start<631?636:(start+end+1)/2)*scale;
      if(cx+14*scale>w || cx-14*scale<0) continue;
      const cell=I.sample(frame,cx,cy,26*scale);
      const match=B.identify(db,cell,true);
      if(!match || seen.has(match.item)) continue;
      seen.add(match.item);
      const q=counter(frame,cx-12*scale,cy-12*scale,scale);
      list.push({...match,...q,confident:!q.unsure && match.confident && match.quality<.32});
    }
    return list;
  }
  const api={offer,loot,counter};
  if(node) module.exports=api;else root.MarketVision=api;
})(globalThis);
