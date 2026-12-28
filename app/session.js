'use strict';
const Session=(()=>{
  let tracker,storageBlocked=false,place={},lastWrite=0,tab='fights',chosen=null;
  const current=()=>tracker.db.current;
  const labels={win:'Victoire',loss:'Défaite',unknown:'À confirmer'};
  const date=at=>new Date(at).toLocaleString('fr-CH',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  function title(f){
    const name=guides.find(g=>g.kind==='d' && g.path===f.path)?.name;
    if(!name) return 'Hors donjon ou inconnu';
    return name+(f.room==='boss'?' · Boss':f.room?' · Salle '+f.room:'');
  }
  function saveState(){
    if(storageBlocked) return;
    try{
      localStorage.setItem(Ledger.key,JSON.stringify(tracker.db));lastWrite=Date.now();
    }catch{toast('Sauvegarde des sessions impossible. Vérifie ton espace disponible.');}
  }
  function tick(){
    const f=tracker.live,elapsed=f?Date.now()-f.at:0;
    $('sessionLink').classList.toggle('timing',!!f);
    $('miniTime').textContent=f?Ledger.duration(elapsed):'Stats';
    if(view!=='stats' && !Panels.has('stats')) return;
    $('chrono').textContent=Ledger.duration(elapsed,true);
    $('activeTime').textContent=Ledger.duration(current().play);
    $('chronoPlace').textContent=f?title(f):place.path?title(place):'En attente d’un combat';
  }
  function draw(){
    tick();
    if(view!=='stats' && !Panels.has('stats')) return;
    const f=tracker.live,s=current(),tot=Ledger.total(s);
    $('newSession').disabled=!!f;
    $('chronoAction').textContent=f?'Terminer':'Démarrer';
    $('chronoCancel').hidden=!f;
    $('timerOrigin').textContent=f?(f.manual?'Chrono manuel':settings.auto?'Chrono auto · placement inclus en attendant le bilan':'Détection en pause · chrono toujours en cours'):'Détection '+(settings.auto?'active':'en pause');
    $('sessionSince').textContent='Depuis le '+date(s.start);
    const metrics=$('metrics');metrics.replaceChildren();
    const stats=[['Combats',tot.count],['Victoires',tot.wins],['Défaites',tot.losses],['À confirmer',tot.unknown],
      ['En combat',Ledger.duration(tot.battle)],['Temps moyen',tot.count?Ledger.duration(tot.battle/tot.count):'—'],
      ['XP lue',tot.reports?fmt(tot.xp):'—'],['Kamas lus',Ledger.hasKamas(s)?fmt(tot.kamas):'—']];
    for(const [caption,value] of stats){
      const box=el('div');box.append(el('small','',caption),el('b','',value));metrics.append(box);
    }
    $('statNote').textContent='Gains estimés des combats et du chat · '+
      plural(s.quests,'quête')+' validée'+(s.quests>1?'s':'')+' dans Avancée · '+plural(s.transfers,'transfert');
    const players=$('playTimes');players.replaceChildren();
    for(const p of Object.values(s.players)){
      const chip=el('span','',p.name+'  ');chip.append(el('b','',Ledger.duration(p.ms)));players.append(chip);
    }
    for(const btn of all('[data-stat]')) btn.setAttribute('aria-pressed',btn.dataset.stat===tab);
    drawLog();
  }
  function drawLog(){
    const box=$('sessionLog'),best=tracker.records();
    box.replaceChildren();
    const addNote=t=>box.append(el('p','log-note',t));
    function fightLine(f,s){
      const line=el('div','vline'),txt=el('div','grow');
      const pb=best[Ledger.group(f)]===f;
      txt.append(el('b','',title(f)),el('small','',date(f.at)+' · '+(f.gameTime?'Temps DOFUS':f.manual?'Manuel':'Chrono du widget')));
      line.append(txt,el('span',f.outcome,pb?'★ Record':labels[f.outcome]),el('b','clock-value',Ledger.duration(f.ms,!f.gameTime)));
      if(s){
        const edit=Vault.button('',()=>correct(f,s),'mini');edit.innerHTML=icon('edit');accessible(edit,'Corriger le combat');line.append(edit);
      }
      box.append(line);
    }
    function rewardLines(s){
      for(const r of Ledger.rewards(s).slice().reverse()){
        const line=el('div','vline'),txt=el('div','grow');
        txt.append(el('b','',r.type==='quest'?'Quête terminée':'Succès'),el('small','',r.name+' · '+date(r.at)));
        const edit=Vault.button('',()=>correctReward(r),'mini');
        edit.innerHTML=icon('edit');accessible(edit,'Corriger les gains');
        line.append(txt,el('b','win',r.xp!=null?fmt(r.xp)+' XP':'—'),el('b','coins',r.kamas!=null?fmt(r.kamas)+' kamas':'—'),edit);
        box.append(line);
      }
    }
    if(tab==='rewards'){
      addNote('Ces gains sont inclus dans les totaux. Garde la validation et les montants visibles ensemble dans le chat du personnage actif.');
      if(!Ledger.rewards(current()).length) addNote('Aucune récompense de quête ou de succès lue pour cette session.');
      rewardLines(current());
    }else if(tab==='records'){
      addNote('Meilleur temps par donjon et par salle identifiée. Seules les victoires avec un donjon renseigné comptent.');
      const records=Object.values(best).sort((a,b)=>title(a).localeCompare(title(b),'fr',{numeric:true}));
      if(!records.length) addNote('Aucun record pour le moment. Tu peux préciser le donjon depuis le journal des combats.');
      for(const f of records) fightLine(f,[current(),...tracker.db.history].find(s=>s.fights.includes(f)));
    }else if(tab==='history'&&!chosen){
      if(!tracker.db.history.length) addNote('Tes 30 dernières sessions apparaîtront ici à la fermeture du widget ou au démarrage d’une nouvelle session.');
      for(const s of tracker.db.history){
        const sum=Ledger.total(s),line=el('div','vline');
        line.append(el('b','grow',date(s.start)),el('small','',plural(sum.count,'combat')+' · '+plural(sum.wins,'victoire')),
          el('b','clock-value',Ledger.duration(s.play)),Vault.button('Voir',()=>{chosen=s;drawLog();},'mini'));
        box.append(line);
      }
    }else{
      const s=chosen||current();
      if(chosen){
        box.append(Vault.button('‹ Historique · '+date(s.start),()=>{chosen=null;drawLog();},'mini'));
        const sum=Ledger.total(s);
        addNote([Ledger.duration(s.play)+' sur DOFUS',plural(sum.wins,'victoire'),plural(sum.losses,'défaite'),
          sum.unknown+' à confirmer',sum.reports?fmt(sum.xp)+' XP':'',Ledger.hasKamas(s)?fmt(sum.kamas)+' kamas':'',
          plural(s.quests,'quête'),plural(s.transfers,'transfert')].filter(Boolean).join(' · '));
        rewardLines(s);
      }
      if(!s.fights.length) addNote('Aucun combat enregistré. Le chrono se lance à la détection de la timeline. Tu peux aussi le démarrer à la main.');
      for(const f of [...s.fights].reverse()) fightLine(f,s);
    }
  }
  function correctReward(r){
    const xp=Vault.quantity(r.xp||0),kamas=Vault.quantity(r.kamas||0);
    xp.max=kamas.max=9999999999;
    const save=Vault.button('Enregistrer',()=>{
      if([xp,kamas].some(field=>!field.value || !field.checkValidity())) return Vault.error('Indique deux nombres entiers positifs ou nuls.');
      r.xp=+xp.value;r.kamas=+kamas.value;
      saveState();Vault.close();draw();
    },'primary');
    const remove=Vault.button('Ignorer',()=>{
      if(!remove.dataset.sure){remove.dataset.sure='1';remove.textContent='Confirmer';return;}
      r.ignored=true;saveState();Vault.close();draw();
    },'danger');
    const body=Vault.modal('Gains du chat · '+r.name,remove,Vault.button('Annuler',Vault.close),save);
    body.append(Vault.label('XP',xp),Vault.label('Kamas',kamas));
  }
  function correct(f,session){
    const dungeon=Vault.choose([['','Hors donjon ou inconnu'],...guides.filter(g=>g.kind==='d').map(g=>[g.path,g.name])],f.path,'Donjon');
    const room=Vault.choose([['','Non précisée'],['boss','Boss'],...Array.from({length:30},(_,i)=>[String(i+1),'Salle '+(i+1)])],f.room,'Salle');
    const outcome=Vault.choose(Object.entries(labels),f.outcome,'Résultat');
    const time=el('input');time.value=Ledger.duration(f.ms);time.placeholder='mm:ss';
    const save=Vault.button('Enregistrer',()=>{
      const ms=time.value===Ledger.duration(f.ms)?f.ms:Ledger.clock(time.value);
      if(!ms||ms>=86400000) return Vault.error('Indique une durée positive en mm:ss ou h:mm:ss.');
      if(ms!==f.ms){f.manual=true;f.gameTime=false;f.ms=ms;}
      f.path=dungeon.value;f.room=f.path?room.value:'';f.outcome=outcome.value;
      saveState();Vault.close();draw();
    },'primary');
    const remove=Vault.button('Supprimer',()=>{
      if(!remove.dataset.sure){remove.dataset.sure='1';remove.textContent='Confirmer la suppression';return;}
      session.fights.splice(session.fights.indexOf(f),1);saveState();Vault.close();draw();
    },'danger');
    const body=Vault.modal('Bilan du combat',remove,Vault.button('Annuler',Vault.close),save);
    body.append(Vault.label('Résultat',outcome),Vault.label('Donjon',dungeon),Vault.label('Salle',room),Vault.label('Temps du combat',time));
    if(f.xp!=null||f.kamas!=null) body.append(el('p','', (f.xp!=null?fmt(f.xp)+' XP':'XP illisible')+' · '+(f.kamas!=null?fmt(f.kamas)+' kamas':'Kamas illisibles')));
  }
  function placeRead(g,raw,confirmed){
    if(!confirmed) return;
    const path=g?.path||'';
    place={path,room:path?Ledger.room(raw):''};
    const f=tracker.live;
    if(f && !f.path && path) Object.assign(f,place);
    if(f && f.path===path && !f.room) f.room=place.room;
  }
  function focus(name,now){
    tracker.focus(name,now);
    if(name && now-lastWrite>10000) saveState();
    if((view==='stats' || Panels.has('stats')) && name) draw();
  }
  function observe(frame,name,now){
    const credited=tracker.credit(name,frame.rewards,now);
    const before=tracker.live,f=tracker.observe(frame,name,place,now);
    if(credited || f) saveState();
    if(f){
      if(frame.report?.drops && settings.monitorLoot) MarketWatch.reward(f,frame.report.drops);
      if(tracker.records()[Ledger.group(f)]===f) toast('Nouveau record · '+title(f)+' · '+Ledger.duration(f.ms));
    }
    if(credited || before!==tracker.live) draw();
  }
  function changes(quests,transfers){
    if(!quests&&!transfers) return;
    current().quests+=quests;current().transfers+=transfers;current().last=Date.now();
    saveState();
  }
  function init(){
    try{tracker=Ledger.create(localStorage.getItem(Ledger.key));}
    catch{tracker=Ledger.create();storageBlocked=true;toast('Historique illisible. Conservation du fichier existant.');}
    $('sessionLink').onclick=()=>show(view==='stats'?'guides':'stats');
    for(const b of all('[data-stat]')) b.onclick=()=>{tab=b.dataset.stat;chosen=null;draw();$('sessionLog').scrollTop=0;};
    $('chronoAction').onclick=()=>{
      if(!tracker.live) tracker.start(Date.now(),place,true);
      else{
        const f=tracker.finish(Date.now());
        if(f){saveState();correct(f,current());}
      }
      draw();
    };
    $('chronoCancel').onclick=()=>{tracker.cancel(Date.now(),!tracker.live?.manual);draw();};
    $('newSession').onclick=()=>{
      const body=Vault.modal('Nouvelle session',Vault.button('Annuler',Vault.close),Vault.button('Démarrer',()=>{
        if(tracker.live) return Vault.error('Termine le combat en cours avant de changer de session.');
        tracker.next(Date.now());tab='fights';chosen=null;saveState();Vault.close();draw();
      },'primary'));
      body.append(el('p','','La session actuelle sera archivée. Tu gardes tous tes records et tes inventaires.'));
    };
    setInterval(tick,200);
    window.addEventListener('pagehide',saveState);
    saveState();
  }
  return {init,focus,observe,changes,placeRead,draw,timing:()=>
    tracker?.live?!tracker.live.manual:!!tracker?.pending && Date.now()-tracker.pending.at<6500};
})();
