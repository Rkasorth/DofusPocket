// Extract only fields present in the result panel. No OCR text is persisted.
'use strict';
const BattleReport=(()=>{
  async function parse(image,title,windows,reader){
    const {width:w,height:h,data}=image;
    const xMid=Math.floor(w/2),y=title.bottom+Math.round((title.bottom-title.top)*1.2);
    // Estimate panel scale from its plain blue navigation strip.
    function edge(dir){
      let x=xMid;
      while(x>=0 && x<w){
        const j=4*(y*w+x),r=data[j],g=data[j+1],b=data[j+2];
        if(r<95 || r>160 || Math.abs(r-g)>22 || b-r<30 || b<148) break;
        x+=dir;
      }
      return x;
    }
    const l=edge(-1),right=edge(1),s=(right-l)/913;
    if(s<.48||s>2.6||Math.abs(l+right-w)>24*s) return {};
    const top=title.top-4*s;
    async function text(x,y,width,height,white=175){
      const canvas=document.createElement('canvas');
      canvas.width=width*4+32;canvas.height=height*4+32;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image.canvas,l+s*x,top+s*y,s*width,s*height,16,16,width*4,height*4);
      const p=ctx.getImageData(16,16,width*4,height*4);
      for(let i=0;i<p.data.length;i+=4){
        const shade=128+(white-Math.min(p.data[i],p.data[i+1]))*4;
        p.data[i]=p.data[i+1]=p.data[i+2]=shade;
      }
      ctx.putImageData(p,16,16);
      return await reader.read(canvas);
    }
    const ms=Ledger.clock(await text(727,65,52,24,190));
    const report={ms};
    const heading=Pocket.norm(await text(37,108,95,24));
    if(!/gagnants|perdants/.test(heading)) return report;
    const known=windows.filter(w=>w.name).map(w=>[Accounts.id(w.name),w.name]),participants=[];
    let xp=0,kamas=0,players=0,complete=true,money=true;
    const digits=t=>/^\d{1,3}(?:[ .’']?\d{3})*$/.test(t.trim())?Number(t.replace(/\D/g,'')):null;
    for(let i=0;i<8;i++){
      const cy=196+i*49.5;
      if(top+(cy+10)*s>h) break;
      // Character names are in yellow, monsters in white.
      let yellow=0;
      for(let yy=Math.round(top+(cy-7)*s);yy<top+(cy+7)*s;yy++)
        for(let xx=Math.round(l+65*s);xx<l+214*s;xx++){
          const j=4*(yy*w+xx);
          if(data[j]>190 && data[j+1]>180 && data[j+2]<130) yellow++;
        }
      if(yellow<8*s*s) break;
      const name=Pocket.norm(await text(64,cy-11,159,22,192)).replaceAll(' ','');
      const person=Economy.unique(name,known);
      if(!person || participants.some(p=>p.person===person)) continue;
      players++;
      const points=digits(await text(343,cy-10,117,20,174));
      const coins=digits(await text(486,cy-10,94,20,174));
      participants.push({person,coins,left:l,cy:top+cy*s,scale:s});
      if(points==null) complete=false;else xp+=points;
      if(coins==null) money=false;else kamas+=coins;
    }
    if(players){
      report.outcome=heading.includes('gagnants')?'win':'loss';
      if(complete) report.xp=xp;
      if(money) report.kamas=kamas;
      if(settings.monitorLoot && report.outcome==='win')
        report.drops=await MarketWatch.drops(image,participants).catch(()=>null);
    }
    return report;
  }
  return {parse};
})();
