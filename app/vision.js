/* Local French OCR. Each reader starts its worker on first use. */
(function(){
  'use strict';
  let engine;
  async function load() {
    const local = new URL('vendor/', location.href).href;
    const worker = await Tesseract.createWorker('fra',1,{
      workerPath:local+'worker.min.js', workerBlobURL:false,
      corePath:local, langPath:local, gzip:false, cacheMethod:'none',
      errorHandler:()=>{}
    });
    await worker.setParameters({user_defined_dpi:'180'});
    return worker;
  }

  // Turn light text on translucent game panels into large dark print.
  // Alternate with a contrast-only pass so dark text on parchment still works.
  async function prepare(base64, contrast, dungeon) {
    const img=new Image();
    img.src='data:image/png;base64,'+base64;
    await img.decode();
    const canvas=document.createElement('canvas');
    const scale=Math.min(dungeon ? 2.35 : 2, 1650/img.width, 1520/img.height);
    canvas.width=Math.round(img.width*scale)+24;
    canvas.height=Math.round(img.height*scale)+24;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='white';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,12,12,canvas.width-24,canvas.height-24);
    const image=ctx.getImageData(12,12,canvas.width-24,canvas.height-24);
    const p=image.data;
    let mean=0;
    if(contrast) {
      for(let i=0;i<p.length;i+=64) mean+=p[i+1];
      mean/=Math.ceil(p.length/64);
    }
    for(let i=0;i<p.length;i+=4) {
      const y=(p[i]*3+p[i+1]*6+p[i+2])*.1;
      const color=contrast ? 127+(y-127)*(mean>130 ? 1.55 : -1.55) :
        (190-(y*.68+Math.max(p[i],p[i+1],p[i+2])*.32))*4+94;
      p[i]=p[i+1]=p[i+2]=color;
    }
    ctx.putImageData(image,12,12);
    return canvas;
  }
  async function recognize(base64,kind,mode=0) {
    engine ||= load();
    const worker=await engine;
    const image=await prepare(base64,mode===1,kind==='d');
    const single=image.height<112;
    const psm=single ? '7' : mode===1 ? '6' : '11';
    const r=await worker.recognize(image,{tessedit_pageseg_mode:psm});
    image.width=image.height=0;
    return r.data.text.trim();
  }
  function stop() {
    const old=engine; engine=null;
    if(old) old.then(worker=>worker.terminate()).catch(()=>{});
  }
  // Combat messages can disappear during a slow guide scan or a window
  // switch. Keep their single-line reads independent of guide cancellations.
  function lines(){
    let task;
    return {
      async read(image,psm='7'){
        task ||= load();
        const result=await (await task).recognize(image,{tessedit_pageseg_mode:psm});
        return result.data.text.trim();
      },
      stop(){
        if(task) task.then(worker=>worker.terminate()).catch(()=>{});
        task=null;
      }
    };
  }
  window.Vision={recognize,stop,lines};
})();
