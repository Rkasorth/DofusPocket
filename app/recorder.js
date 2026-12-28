'use strict';
// Explicit scan sessions. No frame or thumbnail is written to the saved profile.
const Recorder=(()=>{
  let current=null,seq=0;
  const V=Vault;
  const instructions={
    done:'Ouvre Quêtes puis sélectionne « Terminées » en vert. Laisse les trois onglets et les niveaux visibles.',
    started:'Ouvre Quêtes puis sélectionne « En cours ». Les quêtes déjà terminées seront conservées.',
    bank:'Ouvre la banque à gauche et le sac à droite. Affiche les deux grilles entières, sans infobulle.',
    bag:'Ouvre l’inventaire complet, avec le personnage équipé à gauche et le sac à droite.'
  };
  function open(quests){
    const person=V.personPicker();
    const mode=V.choose(quests?[['done','Terminées'],['started','En cours']]:
      [['bank','Banque + sac'],['bag','Sac + équipement porté']],'','Lecture');
    const files=el('input');files.type='file';files.multiple=true;files.accept='image/png,image/jpeg,image/webp';
    const note=el('p','vnote');
    const live=V.button('Démarrer le scan',()=>start(), 'primary');
    live.disabled=!host;
    const test=V.button('Tester une case',()=>start(null,true));
    const body=V.modal(quests?'Scanner les quêtes':'Scanner les inventaires',V.button('Annuler',V.close),test,live);
    const passive=el('div'),guided=el('div','hover-info');
    const scope=V.choose([['both','Banque + sac'],['bank','Banque uniquement'],['bag','Sac uniquement']],'both','Grilles à survoler');
    const auto=V.button('Survol automatique',()=>select(true));
    const normal=V.button('Scan classique',()=>select(false));
    const methods=el('div','vbar scan-methods');
    methods.append(normal,auto);
    auto.disabled=!host;
    let hover=false;
    function select(on){
      hover=on;passive.hidden=on;guided.hidden=test.hidden=!on;
      normal.setAttribute('aria-pressed',!on);auto.setAttribute('aria-pressed',on);
      live.textContent=on?'Démarrer le survol':'Démarrer le scan';
    }
    mode.onchange=()=>note.textContent=instructions[mode.value];mode.onchange();
    passive.append(V.label('Lecture',mode),note,
      el('p','','Passe sur la fenêtre de ce personnage. Fais défiler lentement, avec des pauses de 3 secondes par page. Reviens ici pour vérifier avant d’enregistrer.'),
      V.label('Ou lire une ou plusieurs captures locales',files));
    guided.append(V.label('Grilles à survoler',scope),
      el('p','vnote','Choisis le filtre Ressources dans DOFUS. En mode Banque + sac, le scan parcourt toute la banque de haut en bas, puis fait de même dans le sac. Pour le sac seul, tu peux aussi ouvrir l’inventaire complet.'),
      el('p','','Après le démarrage, passe sur le personnage choisi avec Alt + Tab. Le widget déplace la souris et fait défiler les grilles sans cliquer. « Tester une case » vérifie la première infobulle visible sans défilement ni sauvegarde.'),
      el('b','','Bouge la souris ou appuie sur Échap pour arrêter.'),
      el('p','vwarn','L’automatisation peut entraîner une sanction en jeu. Utilise le scan classique si tu souhaites garder le contrôle.'));
    if(!quests) body.append(methods);
    body.append(V.label('Personnage',person),passive,guided);
    select(false);
    files.onchange=()=>{if(files.files.length) start(Array.from(files.files));};
    function showTest(row,reason){
      cancel();
      const buttons=[V.button('Fermer',V.close),V.button('Retester',()=>start(null,true))];
      if(row) buttons.push(V.button('Démarrer le survol',()=>start(),'primary'));
      const panel=V.modal('Test du survol',...buttons);
      if(row){
        panel.append(el('p','vnote','Infobulle lue · '+Accounts.places[row.place]),
          el('h2','',fmt(row.n)+' × '+V.catalog.get(row.item).name));
        if(row.note) panel.append(el('p','vwarn',row.note));
      }else panel.append(el('p','vwarn',reason));
      panel.append(el('p','','Aucun stock modifié.'));
    }
    function start(images,testing=false){
      const session=current={person:person.value,name:V.data.people[person.value].name,mode:mode.value,
        quests,reader:Vision.lines(),files:!!images,rows:new Map(),pages:0};
      const stop=V.button('Vérifier',()=>review(session),'primary');stop.disabled=true;
      const status=el('p','vnote'),total=el('h2');
      Object.assign(session,{stop,status,total});
      const body=V.modal(session.name+' · '+(hover?'Survol automatique':mode.selectedOptions[0].text),V.button('Annuler',V.close),stop);
      body.append(total,status,el('p','',hover?'Bouge la souris ou appuie sur Échap pour arrêter. Vérifie les lignes avant d’enregistrer.':instructions[session.mode]));
      picking=true;cancelScan();Combat.restart();Alerts.restart();
      if(hover){
        stop.remove();
        send('pin','off');
        if(testing) session.test=showTest;
        session.hover=HoverSession.run(session,--seq,scope.value,addPage,review);
      }else if(images){
        (async()=>{
          for(const image of images){
            if(current!==session) return;
            await processImage(session,image);
          }
          if(current===session && session.rows.size) review(session);
        })();
      }else{
        send('pin','off');
        status.textContent='Passe sur la fenêtre de '+session.name+'. Reviens ici avec Alt + Tab à la fin du défilement.';
        request(session);
      }
    }
  }
  function request(s){
    if(s!==current) return;
    s.seq=--seq;
    send('scan','collection',{seq:s.seq,target:s.name});
    s.timer=setTimeout(()=>request(s),8000);
  }
  async function frame(msg){
    const s=current;
    if(!s || s.files || msg.seq!==s.seq) return;
    clearTimeout(s.timer);s.seq=null;
    if(msg.inv && V.connected(msg.game)===s.person){
      try{
        const raw=atob(msg.inv),bytes=new Uint8Array(raw.length);
        for(let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
        await processImage(s,new Blob([bytes],{type:bytes[0]===255?'image/jpeg':'image/png'}));
      }catch{s.status.textContent='Image illisible. Essaie à nouveau.';}
    }else if(!s.rows.size && !s.scanned) s.status.textContent='En attente de la fenêtre de '+s.name+' au premier plan…';
    if(current===s) s.timer=setTimeout(()=>request(s),730);
  }
  function items(s,frame){
    s.worker ||= new Worker('stock-worker.js');
    return new Promise((resolve,reject)=>{
      const failed=()=>{s.worker.terminate();s.worker=null;reject();};
      s.worker.onmessage=e=>e.data.error?failed():resolve(e.data);
      s.worker.onerror=failed;
      s.worker.postMessage({frame,paired:s.mode==='bank'},[frame.data.buffer]);
    });
  }
  function addPage(s,rows,canvas){
    for(const row of rows){
      const [cx,cy,size]=row.box;
      const thumb=el('canvas');thumb.width=thumb.height=56;
      const ctx=thumb.getContext('2d');
      ctx.drawImage(canvas,cx-size/2,cy-size/2,size,size,0,0,56,56);
      row.image=thumb.toDataURL();
    }
    Accounts.observeStock(s.rows,rows,id=>V.catalog.get(id)?.kind==='gear');
  }
  async function processImage(s,blob){
    s.scanned=true;
    s.status.textContent='Lecture en cours…';s.stop.disabled=true;
    try{
      const image=await createImageBitmap(blob);
      if(current!==s || image.width*image.height>36000000){image.close();throw Error();}
      const canvas=el('canvas');canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(image,0,0);image.close();
      const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
      if(s.quests){
        const result=await CollectionScan.readJournal(frame,s.mode==='done',s.reader,V.journal.quests);
        if(!result) {s.status.textContent='Onglet sélectionné non reconnu. '+instructions[s.mode];return;}
        for(const item of result.ids) s.rows.set(item,{item,confident:true});
        s.status.textContent=result.ids.length+' / '+result.count+' titres reconnus sur cette page.';
      }else{
        const {rows,wallets}=await items(s,frame);
        if(!rows){
          s.status.textContent=(s.mode==='bank'?'Les deux grilles sont introuvables. ':'Inventaire introuvable. ')+instructions[s.mode];
          return;
        }
        if(!rows.length){
          s.status.textContent='Grille détectée, aucun objet lisible. Retire la souris des cases et vérifie les filtres du jeu.';
          return;
        }
        if(wallets && !s.wallets){
          s.wallets={};
          const reader=Vision.lines('0123456789');
          try{
            for(const [place,box] of Object.entries(wallets)){
              const amount=await MarketWatch.amount(canvas,box,reader);
              if(amount!=null) s.wallets[place]=amount;
            }
          }catch{}finally{reader.stop();}
        }
        if(current!==s) return;
        addPage(s,rows,canvas);
        const count=place=>rows.filter(row=>row.place===place).length;
        const page=s.mode==='bank'?count('bank')+' en banque et '+count('bag')+' dans le sac. ':'Lecture effectuée. ';
        s.status.textContent=page+'Tu peux faire défiler la suite.';
      }
      s.total.textContent=plural(s.rows.size,s.quests?'quête':'ligne')+' à vérifier';
      s.pages++;
    }catch{s.status.textContent='Lecture impossible. Vérifie ta capture ou le dossier app.';}
    finally{s.stop.disabled=!s.rows.size;}
  }
  function cancel(){
    const previous=current;
    if(!previous) return;
    current=null;clearTimeout(previous.timer);
    previous.hover?.stop();previous.reader.stop();previous.worker?.terminate();
    picking=false;later(400);Combat.restart();Alerts.restart();
    if(!previous.files) send('pin',settings.pinned?'on':'off');
  }
  function review(s){
    cancel();
    const rows=Array.from(s.rows.values());
    if(!s.quests){
      const priority=r=>r.confident?2:V.catalog.get(r.item)?.kind==='resource'?0:1;
      rows.sort((a,b)=>priority(a)-priority(b));
    }
    const pending=rows.filter(r=>!r.confident).length;
    for(const row of rows) row.use=row.confident;
    const replace=el('input'),balances=[];replace.type='checkbox';
    const save=V.button('Enregistrer',()=>{
      const accepted=rows.filter(r=>r.use);
      if(!accepted.length) return V.error('Sélectionne au moins une ligne.');
      if(V.update(next=>{
        const p=next.people[s.person];
        if(s.quests) Accounts.learn(p,accepted.map(row=>row.item),s.mode==='done'?2:1);
        else Accounts.applyStock(p,accepted,replace.checked);
        for(const {check,input,place} of balances) if(check.checked){
          if(!input.value || !input.checkValidity()) throw Error('Vérifie le solde en kamas.');
          Economy.balance(p,place,+input.value);
        }
      })){
        V.close();toast('Enregistré pour '+s.name+' · '+plural(accepted.length,'ligne'));
      }
    },'primary');
    const body=V.modal('Vérifier · '+s.name,V.button('Annuler',V.close),save);
    if(s.summary) body.append(el('p',s.partial?'vwarn':'vnote',s.summary));
    const counter=el('p','vnote');
    const refresh=()=>{
      const n=rows.filter(r=>r.use).length;
      counter.textContent=s.quests?n+' / '+rows.length+' sélectionnées':
        plural(rows.length,'ligne')+' lue'+(rows.length>1?'s':'')+' · '+n+' cochée'+(n>1?'s':'');
    };
    const all=V.button('Tout cocher',()=>{for(const r of rows) r.use=r.check.checked=true;refresh();});
    const clear=V.button('Tout décocher',()=>{for(const r of rows) r.use=r.check.checked=false;refresh();});
    const top=el('div','vbar');top.append(counter,all,clear);body.append(top);
    body.append(el('p','',s.quests?'Ces quêtes seront enregistrées comme '+(s.mode==='done'?'terminées.':'en cours.'):
      'Clique sur le nom ou la quantité pour corriger une ligne. Une pile lue plusieurs fois ne compte qu’une fois par emplacement.'));
    if(!s.quests){
      for(const [place,n] of Object.entries(s.wallets||{})){
        const line=el('label','vline'),check=el('input'),input=V.quantity(n);
        input.max=2000000000;input.style.width='140px';check.type='checkbox';check.checked=true;
        input.setAttribute('aria-label','Kamas · '+Accounts.places[place]);
        line.append(check,el('span','grow','Solde en kamas · '+Accounts.places[place]),input);
        body.append(line);balances.push({place,input,check});
      }
      const warning=el('label','vline vwarn');
      warning.append(replace,'Remplacer tout le contenu des emplacements cochés, y compris les objets hors écran. À utiliser après un scan complet.');
      if(!s.hover) body.append(warning);
      else body.append(el('small','','Seules les quantités cochées seront mises à jour. Les autres stocks sont conservés.'));
    }
    for(const [i,row] of rows.entries()){
      if(!s.quests && (i===0 || i===pending)){
        body.append(el('h3','review-group'+(row.confident?'':' pending'),
          row.confident?'Reconnus · '+(rows.length-pending):'À vérifier · '+pending));
      }
      const line=el('div','vline');
      const check=row.check=el('input');check.type='checkbox';check.checked=row.use;
      check.onchange=()=>{row.use=check.checked;refresh();};
      check.setAttribute('aria-label','Inclure');line.append(check);
      if(s.quests){
        const title=el('label','grow',V.journal.quests[row.item]);title.onclick=()=>check.click();line.append(title);
      }else{
        const thumb=el('img','scan-thumb');thumb.src=row.image;thumb.alt='';
        const sub=el('div','grow');
        const change=V.button(V.catalog.get(row.item)?.name,()=>{
          if(sub.querySelector('.lookup')){sub.querySelector('.correct').remove();return;}
          const box=el('div','correct');
          const select=id=>{row.item=id;change.textContent=V.catalog.get(id).name;box.remove();row.use=check.checked=true;refresh();};
          for(const id of row.options) box.append(V.button(V.catalog.get(id)?.name,()=>select(id),'mini'));
          sub.append(box);V.lookup(box,select);
        },'item-title');
        const hint=row.conflict?' · Quantité à vérifier':row.confident?'':' · '+(row.note||'À vérifier');
        sub.append(change,el('small',row.confident?'':'uncertain',Accounts.places[row.place]+hint));
        const n=V.quantity(row.n,1);
        n.oninput=()=>{row.n=n.valueAsNumber;row.use=check.checked=true;refresh();};
        line.append(thumb,sub,n);
      }
      body.append(line);
    }
    refresh();
  }
  return {open,cancel,frame,hover:msg=>current?.hover?.receive(msg)};
})();
