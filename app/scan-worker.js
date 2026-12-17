// Keep pixel processing off the widget thread. Single, ephemeral in-memory frame.
'use strict';
importScripts('inventory.js','bag.js');
let database;
async function loadIndex(){
  const [rows,bytes]=await Promise.all([
    fetch('equipment.json').then(r=>r.json()),fetch('features.bin').then(r=>r.arrayBuffer())
  ]);
  if(bytes.byteLength!==(1+Math.max(...rows.map(r=>r[5])))*288) throw Error('Index incomplet');
  return Inventory.database(rows,new Uint8Array(bytes));
}
self.onmessage=async({data:{seq,base64}})=>{
  try {
    database ||= loadIndex();
    const db=await database;
    const raw=atob(base64), bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
    const img=await createImageBitmap(new Blob([bytes],{type:bytes[0]===255?'image/jpeg':'image/png'}));
    const canvas=new OffscreenCanvas(img.width,img.height),ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0); img.close();
    const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
    canvas.width=canvas.height=1;
    const result=Inventory.scan(frame,db);
    let bag=null;
    // A clipped grid must never invalidate equipped-slot recognition.
    if(result) try { bag=Bag.scan(frame,result.area,db); } catch { bag=null; }
    self.postMessage({seq,readings:result?.readings||null,bag});
  } catch {self.postMessage({seq,error:true});}
};
