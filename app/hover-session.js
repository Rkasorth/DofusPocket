// A single request in flight. Only the native host can advance the pointer.
// All recognised items remain in the review session until the player saves.
'use strict';
const HoverSession=(()=>{
  const H=HoverReader;
  function run(s,seq,scope,addPage,review){
    const digits=Vision.lines('0123456789'),reader=s.reader;
    const places=scope==='both'?['bank','bag']:[scope];
    const worker=new Worker('stock-worker.js');
    let step=0,received=0,waiting,game,layout,stopped=false,timer;
    let tipBox,lastTitle,missing=0,inspected=0,failures=0;
    let completed=[],page,rows,queue,previous=[],stationary=0,scrolled=0,seeking=!s.test;
    const bar=el('progress','hover-progress'),detail=el('p','quiet');
    bar.setAttribute('aria-label','Cases de la page');
    s.status.after(bar,detail);
    s.total.textContent='En attente de '+s.name;
    s.status.textContent='Passe sur DOFUS sous 25 secondes, puis laisse la souris immobile hors des cases.';
    reader.warm();digits.warm();
    function stop(restore=false){
      if(stopped) return;
      stopped=true;
      clearTimeout(timer);digits.stop();reader.stop();worker.terminate();
      send('hover',restore?'finish':'stop',{seq});
    }
    function flush(){
      if(completed.length) addPage(s,completed,page);
      completed=[];
    }
    function done(error){
      if(stopped) return;
      stop(true);flush();
      if(s.test) return s.test(null,error||'Aucune case occupée détectée dans la sélection.');
      s.summary=[error,plural(inspected,'case')+' parcourue'+(inspected>1?'s':'')+'.',
        missing?plural(missing,'case')+' sans nom confirmé.':''].filter(Boolean).join(' ');
      s.partial=!!error || !!missing;
      if(s.rows.size) review(s);
      else{
        s.total.textContent='Aucune ligne à enregistrer';
        s.status.textContent=s.summary;
        bar.hidden=true;
        detail.textContent='Vérifie les filtres et les infobulles, puis relance le scan.';
        send('pin',settings.pinned?'on':'off');
      }
    }
    function request(arg,extra={}){
      if(stopped) return;
      clearTimeout(timer);
      waiting=arg;
      send('hover',arg,{seq,step:++step,target:places[0],index:inspected,...extra});
      timer=setTimeout(()=>done('Délai de lecture dépassé.'),arg==='start'?31000:15000);
    }
    function region([x,y,d]){
      return {x:(x-d/2)/page.width,y:(y-d/2)/page.height,w:d/page.width,h:d/page.height};
    }
    function scroll(){
      previous=rows;
      if(++scrolled>300) return done('Limite de défilement atteinte. Affine le filtre dans DOFUS.');
      const row=rows[Math.floor(rows.length/2)];
      s.status.textContent=(seeking?'Retour en haut':'Défilement')+' · '+Accounts.places[places[0]];
      request('wheel',{i:region(row.box),d:region(rows[0].box),up:seeking});
    }
    function next(){
      if(stopped) return;
      if(!queue.length){
        flush();
        return scroll();
      }
      bar.value=bar.max-queue.length;
      s.status.textContent=Accounts.places[places[0]]+' · case '+(bar.value+1)+' sur '+bar.max+' de cette page';
      request('slot',{i:region(queue[0].box),a:region(rows[0].box),d:tipBox});
    }
    function plan(all){
      if(stopped) return;
      rows=all.filter(row=>row.place===places[0]);
      let overlap=H.overlap(previous,rows);
      stationary=overlap.stationary?stationary+1:0;
      if(rows.length && seeking){
        if(stationary<2) return scroll();
        seeking=false;stationary=0;previous=[];
        overlap=H.overlap(previous,rows);
      }
      if(!rows.length || stationary>=2){
        places.shift();
        if(!places.length) return done();
        tipBox=lastTitle=null;previous=[];stationary=0;seeking=!s.test;
        return plan(all);
      }
      if(previous.length && !overlap.matched && rows.length>6 && previous.length>6){
        return done('La grille a changé sans ligne commune. Reprends depuis la dernière page vérifiée.');
      }
      queue=overlap.queue;
      bar.max=queue.length||1;
      next();
    }
    function grid(img){
      page=img;
      const frame=img.getContext('2d').getImageData(0,0,img.width,img.height);
      worker.onmessage=({data})=>{
        if(stopped) return;
        if(!data.rows || layout!=null && layout!==data.paired ||
            !data.paired && places[0]==='bank'){
          return done('Grille introuvable. Ouvre les panneaux entiers et garde les filtres visibles.');
        }
        layout=data.paired;
        plan(data.rows);
      };
      worker.postMessage({frame,paired:true,job:'hover'},[frame.data.buffer]);
    }
    async function item(msg,img){
      const row=queue[0];
      let base;
      if(msg.crop){
        // A cached title area may show an unrelated static panel. Require
        // newly appeared text just as on the first full-window capture.
        const c=el('canvas');c.width=img.width;c.height=img.height;
        const g=c.getContext('2d');
        g.drawImage(page,tipBox.x*page.width,tipBox.y*page.height,tipBox.w*page.width,tipBox.h*page.height,0,0,c.width,c.height);
        base=g.getImageData(0,0,c.width,c.height);
      }else{
        const reference=msg.cleared?await decode(msg.cleared):page;
        if(stopped) return;
        base=reference.getContext('2d').getImageData(0,0,reference.width,reference.height);
      }
      img.scale=msg.crop?img.width/(tipBox.w*page.width):1;
      const {result,area}=await H.title(img,base,row,reader,Vault.catalog);
      if(stopped) return;
      if(!msg.crop) tipBox=area;
      // Distinct copies of the same equipment need proof that its title
      // disappeared when leaving the first cell, then appeared again.
      const repeatGear=msg.cleared && Vault.catalog.get(result?.id)?.kind==='gear' && row.item===result?.id;
      const stale=!!result && lastTitle===result.id && !repeatGear;
      if(!result || stale){
        if(waiting==='slot'){
          s.status.textContent='En attente de l’infobulle…';
          return request('wait');
        }
        if(waiting==='wait'){
          s.status.textContent='Nouvel essai sur la même case…';
          return request('retry');
        }
        inspected++;missing++;failures++;
        tipBox=null;
        const why=stale?'L’infobulle précédente est restée affichée.':
          area?'Le titre de l’infobulle est illisible ou absent du catalogue.':'Aucune nouvelle infobulle détectée.';
        detail.textContent=why+' Case ignorée.';
        if(s.test || failures>=2) return done(why+' Vérifie le survol manuel dans DOFUS.');
      }else{
        const count=await H.quantity(page,row,digits);
        if(stopped) return;
        const found=H.resolve(row,result,count);
        if(s.test){stop(true);return s.test(found);}
        lastTitle=result.id;
        inspected++;failures=0;
        completed.push(found);
        detail.textContent=fmt(found.n)+' × '+Vault.catalog.get(found.item).name+(found.confident?'':' · À vérifier');
      }
      s.total.textContent=plural(inspected,'case')+' parcourue'+(inspected>1?'s':'');
      queue.shift();next();
    }
    async function decode(encoded){
      const img=new Image();
      img.src='data:image/'+(encoded.startsWith('/9j')?'jpeg':'png')+';base64,'+encoded;
      await img.decode();
      const c=el('canvas');c.width=img.width;c.height=img.height;
      c.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0);
      return c;
    }
    async function receive(msg){
      if(stopped || msg.seq!==seq) return;
      if(msg.error) return done(msg.error);
      if(msg.step!==step || step===received) return;
      received=step;
      if(Vault.connected(msg.game)!==s.person || game && game!==msg.game) return done('Personnage ou fenêtre modifié.');
      game=msg.game;
      const isGrid=waiting==='start' || waiting==='wheel';
      if(isGrid?!msg.inv:!msg.tip) return done('Capture incomplète.');
      try{
        const c=await decode(msg.inv||msg.tip);
        if(stopped) return;
        if(isGrid) grid(c);else await item(msg,c);
      }catch{done('Lecture impossible. Vérifie que les infobulles sont visibles.');}
    }
    worker.onerror=()=>done('Catalogue indisponible.');
    request('start',{target:s.name});
    return {stop,receive};
  }
  return {run};
})();
