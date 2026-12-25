'use strict';
importScripts('core.js','inventory.js','bag.js','collection-scan.js');
let database;
async function index(){
  const [gear,supplies,a,b]=await Promise.all([
    ...['equipment.json','supplies.json'].map(path=>fetch(path).then(r=>r.json())),
    ...['features.bin','supplies.bin'].map(path=>fetch(path).then(r=>r.arrayBuffer()))
  ]);
  const all=new Uint8Array(a.byteLength+b.byteLength);
  all.set(new Uint8Array(a));
  all.set(new Uint8Array(b),a.byteLength);
  for(const row of supplies) if(row[5]>=0) row[5]+=a.byteLength/288;
  return Inventory.database(gear.concat(supplies),all);
}
function shelves(frame,paired,db){
  if(paired) return CollectionScan.bank(frame);
  const equipped=Inventory.scan(frame,db);
  if(!equipped) return null;
  const bag=Bag.locate(frame,equipped.area,true);
  return {bag:bag||[],worn:equipped.area.boxes,readings:equipped.readings};
}
function read(frame,paired,db){
  const grid=shelves(frame,paired,db);
  if(!grid) return null;
  const result=[];
  for(const place of ['bank','bag','worn']){
    for(const [i,box] of (grid[place]||[]).entries()){
      if(!CollectionScan.complete(frame,box)) continue;
      if(place==='worn'){
        const m=grid.readings[i];
        if(m.candidates.length && m.candidates[0].error<.85)
          result.push({place,box,item:m.candidates[0].item.id,options:m.candidates.map(c=>c.item.id),confident:!!m.id,n:1});
        continue;
      }
      const cell=Inventory.sample(frame,...box);
      // The median of the slot background follows display brightness. Adjust
      // the white count threshold only for unusually dark or bright panels.
      const green=cell.bg[1];
      const threshold=!paired || green>=94 && green<=116 ? 173 :
        Math.max(117,Math.min(222,Math.round(green*1.64)));
      const {n,unsure}=CollectionScan.quantity(frame,box,threshold);
      // The numeric overlay is not part of the object.
      if(n>1){
        const end=1+Math.ceil(String(n).length*1.85);
        for(const img of cell.samples) for(let y=0;y<4;y++) for(let x=0;x<end;x++)
          for(let c=0;c<3;c++) img[(y*12+x)*3+c]=cell.bg[c];
      }
      const match=Bag.identify(db,cell,true);
      if(match) result.push({...match,place,n,box,confident:match.confident&&!unsure});
    }
  }
  return result;
}
self.onmessage=async({data:{frame,paired}})=>{
  try{
    database ||= index();
    self.postMessage({rows:read(frame,paired,await database)});
  }catch{database=null;self.postMessage({error:true});}
};
