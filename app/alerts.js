'use strict';
const Alerts=(()=>{
  const key='DofusPocket.sightings.v1', reader=Vision.lines(), A=Sightings;
  let rows=[],catalog=[],timer,seq=0,lastLogo=null,rendered='';
  const listening=()=>settings.auto && settings.detectArchi && !picking;
  function write(){
    try{localStorage.setItem(key,JSON.stringify(rows));}
    catch{toast('Historique indisponible après fermeture.');}
  }
  function draw(){
    const now=Date.now(),live=A.recent(rows,now);
    if(live.length!==rows.length){rows=live;write();}
    const hash=JSON.stringify(rows);
    if(hash!==rendered){
      rendered=hash;
      for(const id of ['alertTab','miniAlerts']){
        const b=$(id);
        b.querySelector('span').textContent=rows.length;
        b.querySelector('span').hidden=!rows.length && id==='alertTab';
        b.classList.toggle('hot',!!rows.length);
      }
      const body=$('sightings');
      body.replaceChildren();
      if(!rows.length) body.append(el('p','empty','Aucun archimonstre repéré ces 30 dernières minutes.'));
      for(const row of rows){
        const card=el('article','spot'),title=el('div','row'),bar=el('div','row');
        title.append(el('b','',row.name||'Flamme repérée'),el('time'));
        const label=new Date(row.at).toLocaleTimeString('fr-CH',{hour:'2-digit',minute:'2-digit'});
        const info=el('small','',label+(row.name?' · Nom reconnu':' · Survole le groupe pour lire son nom'));
        const copy=el('button','coords',row.map||'Coordonnées illisibles');
        copy.disabled=!row.map;
        if(row.map) copy.insertAdjacentHTML('beforeend',icon('copy'));
        copy.onclick=async()=>{
          try{await Panels.copy(row.map);copy.textContent='Copié !';setTimeout(()=>{copy.textContent=row.map;copy.insertAdjacentHTML('beforeend',icon('copy'));},1300);}
          catch{toast('Presse-papiers indisponible.');}
        };
        const remove=el('button','remove');remove.innerHTML=icon('close');
        accessible(remove,'Effacer cette alerte');
        remove.onclick=()=>{rows=rows.filter(r=>r!==row);write();draw();};
        bar.append(copy,remove);card.append(title,info,bar);body.append(card);
      }
    }
    $('sightings').querySelectorAll('time').forEach((t,i)=>{
      const seconds=Math.ceil((rows[i].at+A.ttl-now)/1000);
      t.textContent=Math.floor(seconds/60)+' min '+String(seconds%60).padStart(2,'0')+' s';
    });
  }
  function chime(){
    send('chime',String(settings.soundVolume));
  }
  function record(name,map,game){
    const result=A.add(rows,{name,map,game},Date.now());
    rows=result.list;
    if(rendered!==JSON.stringify(rows)){write();draw();}
    if(result.fresh){
      if(settings.sound) chime();
      toast((name||'Archimonstre repéré')+' · '+(map||'Carte illisible'));
    }
  }
  function schedule(ms){
    clearTimeout(timer);
    if(host && listening()) timer=setTimeout(()=>{
      send('archiScan',null,{seq:++seq});
      timer=setTimeout(restart,16000);
    },ms);
  }
  function restart(){
    ++seq;lastLogo=null;clearTimeout(timer);
    $('alertHint').textContent=listening()?
      'Recherche de la flamme bleue sur la carte. Survole un groupe pour identifier l’archimonstre. Les alertes restent 30 min.':
      'Lecture en pause. Active la détection automatique et les alertes dans les réglages.';
    if(!listening()) reader.stop();
    schedule(450);
  }
  async function coordinates(image){
    if(!image) return '';
    const line=await Vision.strokes(image,false,true);
    const exact=line?A.coords(await reader.read(line)):'';
    return exact || A.coords(await reader.read(await Vision.prepare(image,false,true),'11'));
  }
  async function frame(msg){
    const fresh=()=>msg.seq===seq && listening();
    if(fresh()){clearTimeout(timer);timer=setTimeout(restart,16000);}
    if(!fresh()) return;
    try{
      const previous=lastLogo;
      lastLogo=msg.logo?{id:msg.game,x:msg.x,y:msg.y}:null;
      if(!msg.group) return;
      const confirmed=msg.logo && previous?.id===msg.game &&
        Math.abs(previous.x-msg.x)<60 && Math.abs(previous.y-msg.y)<60;
      const tooltip=await Vision.group(msg.group);
      if(!fresh()) return;
      const raw=tooltip?await reader.read(tooltip,'6'):'';
      const name=A.identify(catalog,raw);
      if(!fresh() || (!name && !confirmed)) return;
      const map=await coordinates(msg.location);
      if(fresh()) record(name,map,msg.game);
    }catch{reader.stop();}
    finally{if(fresh()) schedule(msg.logo?950:1350);}
  }
  function init(){
    try{rows=A.recent(JSON.parse(localStorage.getItem(key)),Date.now());write();}catch{}
    const open=()=>{if(settings.mini) Panels.miniature(false);show('alerts');};
    for(const id of ['openAlerts','alertTab','miniAlerts','seeAlerts']) $(id).onclick=open;
    $('collectionLink').onclick=()=>{show('progress');$('huntsView').click();};
    $('alertConfig').onclick=()=>{show('config');$('detectArchi').scrollIntoView({block:'center'});};
    $('sound').checked=settings.sound;
    $('sound').onchange=e=>{settings.sound=e.target.checked;save();};
    $('detectArchi').checked=settings.detectArchi;
    $('detectArchi').onchange=e=>{settings.detectArchi=e.target.checked;save();restart();};
    const slider=$('soundVolume');
    function setLevel(){
      settings.soundVolume=slider.valueAsNumber;
      $('soundPercent').textContent=settings.soundVolume+' %';
    }
    slider.value=Number.isFinite(settings.soundVolume)?settings.soundVolume:70;
    setLevel();
    slider.oninput=()=>{setLevel();save();};
    $('testSound').onclick=chime;
    draw();setInterval(draw,1000);
  }
  function names(list){catalog=list.map(({name})=>({name,key:Pocket.norm(name).replaceAll(' ','')}));}
  return {init,names,frame,restart};
})();
