'use strict';
importScripts('core.js','inventory.js','bag.js','collection-scan.js','market-vision.js');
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
function shelves(frame,paired,db,hover){
  if(paired) return CollectionScan.bank(frame,hover);
  const equipped=Inventory.scan(frame,db);
  if(!equipped) return null;
  const bag=Bag.locate(frame,equipped.area,true);
  const {x,y,t}=equipped.area;
  const tracks=hover?{bag:CollectionScan.scrollTrack(frame,{cx:x+7.58*t,cy:y-7.2*t,pitch:1.03*t})}:undefined;
  return {bag:bag||[],tracks,worn:equipped.area.boxes,readings:equipped.readings};
}
function read(frame,paired,db,hover=false){
  let grid=shelves(frame,paired,db,hover);
  if(hover && !grid && paired){
    paired=false;
    grid=shelves(frame,false,db,hover);
  }
  if(!grid) return null;
  // Use both panels to recognise the theme. A lock or a selection can
  // make an individual slot much brighter than its neighbours.
  const samples=new Map();
  let dark=false;
  if(paired || hover){
    const boxes=(grid.bank||[]).concat(grid.bag);
    for(const box of boxes) samples.set(box,Inventory.sample(frame,...box));
    dark=boxes.filter(box=>samples.get(box).bg[1]<65).length>boxes.length/2;
  }
  const result=[];
  for(const place of ['bank','bag','worn']){
    for(const [i,box] of (grid[place]||[]).entries()){
      if(hover && place==='worn') continue;
      if(!paired && !CollectionScan.complete(frame,box,hover)) continue;
      if(place==='worn'){
        const m=grid.readings[i];
        if(m.candidates.length && m.candidates[0].error<.85)
          result.push({place,box,item:m.candidates[0].item.id,options:m.candidates.map(c=>c.item.id),confident:!!m.id,n:1});
        continue;
      }
      const cell=samples.get(box)||Inventory.sample(frame,...box);
      // The median of the slot background follows display brightness. Adjust
      // the white count threshold only for unusually dark or bright panels.
      const green=cell.bg[1];
      const threshold=!paired || green>=94 && green<=116 ? 173 :
        Math.max(117,Math.min(222,Math.round(green*1.64)));
      const {n,unsure}=dark ? CollectionScan.darkQuantity(frame,box) :
        CollectionScan.quantity(frame,box,threshold);
      const signature=Bag.prepare(cell,n);
      const match=Bag.identify(db,cell,true);
      // In hover mode even an unfamiliar icon must get a chance to show
      // its name. Never infer an item from empty low-contrast slots.
      if(hover && !match && cell.power>=65){
        result.push({place,n,box,signature,recognized:false,confident:false,
          countKnown:!unsure,options:[],item:null});
      }
      if(match) result.push({...match,place,n,box,signature,recognized:match.confident,
        countKnown:!unsure,confident:match.confident&&!unsure});
    }
  }
  return {rows:result,wallets:grid.wallets,tracks:grid.tracks,paired};
}
self.onmessage=async({data:{frame,paired,job,rows}})=>{
  try{
    database ||= index();
    const db=await database;
    if(job==='trade') self.postMessage({rows:MarketVision.offer(frame,db)});
    else if(job==='loot') self.postMessage({rows:rows.map(r=>MarketVision.loot(frame,db,r))});
    else self.postMessage(read(frame,paired,db,job==='hover')||{rows:null});
  }catch{database=null;self.postMessage({error:true});}
};
