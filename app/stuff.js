'use strict';
const Stuff=(()=>{
  const {slots}=Inventory, count=list=>list.filter(Boolean).length;
  let db,loading,worker,request,readings=null,visible=false,edits=new Map(),editing,bookUrl,preview;
  const seen=new Map();
  let scanned=false,bagVisible=false;
  const current=()=>slots.map((_,i)=>edits.has(i)?edits.get(i).id:(readings?.[i].id??null));
  function init(){
    Huz.init((build,url,name)=>setGoal(build,url,name));
    $('pickHuz').onclick=()=>{if(db && !bookUrl) Huz.open(db);};
    $('visitBook').onclick=()=>{
      const url=Gear.link(settings.bookUrl);
      if(url) send('visitBook',url);
    };
    $('clearBag').onclick=()=>{resetBag();render();};
    $('clearLive').onclick=()=>$('deleteLive').showModal();
    $('cancelLive').onclick=()=>$('deleteLive').close();
    $('acceptLive').onclick=()=>{
      // Drop any pending result from before the reset.
      cancelScan();
      clear();
      $('deleteLive').close();
      showShopping();
      later(600);
    };
    $('loadBook').onclick=importBook;
    $('bookLink').value=settings.bookUrl;
    $('bookLink').onkeydown=e=>{if(e.key==='Enter') importBook();};
    $('manualBook').onclick=()=>{if(db){previewNames();$('pasteBook').showModal();$('bookNames').focus();}};
    $('bookNames').oninput=previewNames;
    $('cancelNames').onclick=()=>$('pasteBook').close();
    $('applyNames').onclick=()=>{
      if(!preview || !count(preview)) return;
      setGoal(preview,''); $('pasteBook').close();$('bookNames').value='';
    };
    $('clearGoal').onclick=()=>$('deleteGoal').showModal();
    $('cancelDelete').onclick=()=>$('deleteGoal').close();
    $('acceptDelete').onclick=()=>{setGoal(Gear.blank(),'');$('deleteGoal').close();};
    $('findItem').oninput=choices;
    $('findItem').onkeydown=e=>{if(e.key==='Enter') $('choices').querySelector('button')?.click();};
    $('removeItem').onclick=()=>choose(0);
    $('closeItem').onclick=()=>$('pickItem').close();
  }
  async function open(){
    loading ||= fetch('equipment.json').then(r=>r.json()).then(rows=>Gear.index(rows));
    try {
      db=await loading;
      if(!Array.isArray(settings.goal) || settings.goal.length!==slots.length) settings.goal=Gear.blank();
      settings.goal=settings.goal.map((id,i)=>db.byId.get(id)?.kind===slots[i][0]?id:null);
      render();
    } catch {loading=null;toast('Catalogue des objets absent. Extrais tout le ZIP.');}
  }
  function resetBag(){
    seen.clear();scanned=bagVisible=false;
  }
  function clear(){
    resetBag();
    readings=null;edits.clear();visible=false;
    if(editing?.live && $('pickItem').open) $('pickItem').close();
    if(db) render();
  }
  function stop(){
    worker?.terminate(); worker=null;
    request?.resolve(null); request=null;
  }
  function analyse(base64,seq){
    if(!worker) {
      worker=new Worker('scan-worker.js');
      worker.onmessage=({data})=>{
        if(request?.seq!==data.seq) return;
        if(data.error) request.reject(Error('Lecture indisponible'));
        else request.resolve(data.readings?data:null);
        request=null;
      };
      worker.onerror=()=>{request?.reject(Error('Analyse indisponible'));stop();};
    }
    return new Promise((resolve,reject)=>{
      request={seq,resolve,reject}; worker.postMessage({base64,seq});
    });
  }
  function accept(result){
    const next=result?.readings;
    bagVisible=Array.isArray(result?.bag);
    if(bagVisible){
      scanned=true;
      Gear.rememberBag(seen,result.bag);
    }
    visible=!!next;
    if(next) {
      readings=next;
      // Keep an explicit correction as long as the same icon remains in that slot.
      for(const [i,edit] of edits){
        const top=next[i].candidates[0]?.item.id;
        if(top!==edit.top && next[i].id!=null) edits.delete(i);
      }
    }
    if(db) render();
  }
  async function copy(obj){
    try{await navigator.clipboard.writeText(obj.name);toast('Copié · '+obj.name);}
    catch{toast('Presse-papiers indisponible.');}
  }
  function nameButton(obj) {
    const b=el('button','',obj.name);
    accessible(b,'Copier '+obj.name+' · Niv. '+obj.level);
    b.onclick=()=>copy(obj);
    return b;
  }
  function cell(i,id,live,match,held) {
    const obj=db.byId.get(id),box=el('div','piece'+(live?'':' target')+(match?' match':''));
    const edit=()=>pick(i,live);
    if(obj) box.append(nameButton(obj));
    else {
      const suggestion=live && id==null && readings?.[i].candidates[0]?.item;
      const empty=el('button',suggestion?'uncertain':'empty',suggestion?'À vérifier · '+suggestion.name:id===0?'Vide':'—');
      empty.onclick=edit;
      accessible(empty,(suggestion?'Vérifier '+suggestion.name+' · ':'Choisir · ')+slots[i][1]);box.append(empty);
    }
    if(!live && obj && (match || scanned)){
      const badge=el('span','acquired '+(match?'worn':held?'held':'unseen'));
      badge.innerHTML=icon(match?'check':held?'bag':'search');
      badge.append(document.createTextNode(match?'Équipé':held?'En sac':'Non vu'));
      badge.title=match?'Déjà équipé':held?'Repéré dans le sac':'Non repéré. Fais défiler ton inventaire.';
      box.append(badge);
    }
    const pen=el('button','pen');
    pen.innerHTML=icon(obj?'edit':'plus');pen.onclick=edit;
    accessible(pen,(live?'En jeu':'Cible')+' · Modifier · '+slots[i][1]);
    box.append(pen);
    return box;
  }
  function showShopping(){
    $('buyPanel').open=true;
    $('comparison').scrollTop=0;
  }
  function drawShopping(goal,matched,held,active){
    const list=Gear.shoppingList(db,goal,matched,held);
    const total=list.reduce((sum,line)=>sum+line.qty,0);
    $('buyPanel').hidden=!goal.some(Boolean);
    $('buyCount').textContent=total;
    $('buyHint').textContent=!total?'Tout est acquis':!active?'Liste complète avant lecture':
      !scanned?'Sac à vérifier':'Objets non repérés';
    const buttons=list.map(({item,slot,qty})=>{
      const btn=nameButton(item);
      const kind=slots[slot][0];
      btn.insertAdjacentHTML('afterbegin',icon(({shield:'stuff',relic:'egg'})[kind]||kind));
      if(qty>1) btn.append(el('span','','× '+qty));
      return btn;
    });
    $('buyList').replaceChildren(...buttons);
  }
  let lastRender;
  function render(){
    if(!db) return;
    const live=current(), goal=settings.goal, n=count(live),t=count(goal),active=!!(readings||edits.size);
    const fingerprint=JSON.stringify([scanned,bagVisible,[...seen],settings.huzName,visible,active,live,goal,settings.bookUrl,readings?.map(x=>x.candidates[0]?.item.id)]);
    if(fingerprint===lastRender) return;
    lastRender=fingerprint;
    const diff=Gear.compare(db,live,goal);
    const held=Gear.inBag(goal,diff.matched,seen);
    drawShopping(goal,diff.matched,held,active);
    const acquired=held.size+diff.matched.size;
    const fromHuz=!!(settings.huzName && Gear.link(settings.bookUrl));
    $('huzSource').hidden=!fromHuz;
    $('huzSource').firstElementChild.textContent=fromHuz?settings.huzName:'';
    $('clearBag').disabled=!scanned;
    $('clearLive').disabled=!active && !scanned;
    const summary=t?acquired+' / '+t+' acquis · '+held.size+' en sac · '+(t-acquired)+(t-acquired>1?' non vus':' non vu'):
      plural(seen.size,'objet')+' repéré'+(seen.size>1?'s':'')+' dans le sac';
    $('bagInfo').textContent=scanned?summary+(bagVisible?' · Fais défiler le sac':' · Dernière lecture'):
      visible?'Sac non visible · Cadre aussi la grille de droite.':'Affiche le sac puis fais défiler les équipements.';
    $('bagInfo').title='Les objets vus restent mémorisés jusqu’au changement de fenêtre ou à une nouvelle lecture du sac. Un objet non vu peut être hors écran.';
    $('liveCount').textContent=n+' / 16';$('goalCount').textContent=t+' / 16';
    $('scanInfo').textContent=!active?'Ouvre ton inventaire dans DOFUS':visible?'Inventaire détecté':'Dernière lecture de cette fenêtre';
    $('goalInfo').textContent=!t?'Importe un lien ou choisis les objets':settings.bookUrl?'Build importé et sauvegardé':'Build personnalisé et sauvegardé';
    $('clearGoal').disabled=!t;
    const rows=slots.map(([kind,label],i)=>{
      const row=el('div','geargrid gearline');
      const title=el('span','slot',label);
      title.insertAdjacentHTML('afterbegin',icon(({shield:'stuff',relic:'egg'})[kind]||kind));
      row.append(title,cell(i,live[i],true,false),cell(i,goal[i],false,diff.matched.has(i),held.has(i)));
      return row;
    });
    $('equipped').replaceChildren(...rows);
    const target=$('differences');
    target.replaceChildren();
    $('delta').hidden=!t||!active;
    $('delta').textContent=diff.changes.length;
    if(!t||!active){
      target.append(el('p','',!t?'Ajoute un build cible pour voir les écarts.':'Ouvre ton inventaire pour comparer les équipements.'));
      return;
    }
    for(const {slot,from,to,targetIndex} of diff.changes) {
      const row=el('div','swap'), arrow=el('span');
      arrow.innerHTML=icon('arrow');
      row.append(el('span','slot',slots[slot][1]),from?nameButton(from):el('span','slot','Vide'),arrow,nameButton(to));
      if(held.has(targetIndex)){
        const badge=el('span','acquired held','En sac');
        row.classList.add('hasBag');row.append(badge);
      }
      target.append(row);
    }
    if(diff.unknown.length) {
      target.append(el('p','','Cases à vérifier avant de comparer · '+diff.unknown.map(row=>slots[row.slot][1]).join(', ')));
    } else if(!diff.changes.length) target.append(el('p','','Tous les objets de la cible sont déjà équipés.'));
  }
  function pick(i,live){
    editing={i,live};
    $('itemSide').textContent=live?'En jeu':'Build cible';
    $('itemSlot').textContent=slots[i][1]; $('findItem').value='';
    $('removeItem').textContent=live?'Marquer la case vide':'Retirer cet objet';
    choices();$('pickItem').showModal();$('findItem').focus();
  }
  function choices(){
    const {i,live}=editing,search=Pocket.norm($('findItem').value),out=$('choices');
    out.replaceChildren();
    const candidates=live && readings?.[i].candidates || [];
    const button=obj=>{
      const b=el('button','',obj.name);b.append(el('span','','Niv. '+obj.level));
      b.onclick=()=>choose(obj.id);out.append(b);
    };
    if(!search && candidates.length) {
      out.append(el('p','','Icônes proches'));
      candidates.forEach(c=>button(c.item));
      out.append(el('p','','Autres objets'));
    }
    const found=db.groups[slots[i][0]].filter(item=>search.split(' ').every(s=>item.key.includes(s)))
      .sort((a,b)=>Number(b.key===search)-Number(a.key===search)||
        Number(b.key.startsWith(search))-Number(a.key.startsWith(search))||b.level-a.level||a.name.localeCompare(b.name,'fr'));
    found.slice(0,80).forEach(button);
    if(!found.length) out.append(el('p','','Aucun objet de ce type.'));
    out.scrollTop=0;
  }
  function choose(id) {
    const {i,live}=editing;
    if(live) edits.set(i,{id,top:readings?.[i].candidates[0]?.item.id});
    else {const goal=settings.goal.slice();goal[i]=id||null;setGoal(goal,'','',{reveal:false});}
    $('pickItem').close();render();
  }
  function setGoal(build,url,huzName='',{reveal=true}={}) {
    settings.huzName=huzName;
    settings.goal=build;settings.bookUrl=url;$('bookLink').value=url;
    save();render();
    if(count(build) && reveal) showShopping();
  }
  function previewNames(){
    preview=Gear.fromNames(db,$('bookNames').value.split(/[\n\r;\t]+/));
    $('applyNames').disabled=!count(preview);
    $('bookPreview').textContent=count(preview)?plural(count(preview),'objet')+' · '+preview.filter(Boolean).map(id=>db.byId.get(id).name).join(', '):'Aucun nom reconnu.';
  }
  function importBook(){
    if(!db || bookUrl) return;
    const url=Gear.link($('bookLink').value);
    if(!url){toast('Colle le lien public d’un équipement DofusBook ou d-bk.net.');return;}
    if(!host){toast('L’import de liens est disponible dans la version Windows.');return;}
    bookUrl=url;
    $('pickHuz').disabled=$('loadBook').disabled=true;$('loadBook').textContent='Lecture…';
    send('book',url);
  }
  function bookMessage(msg){
    if(!bookUrl) return;
    if(msg.type==='book'){
      const target=Gear.fromPage(db,msg.page);
      const n=count(target);
      if(!n) return;
      setGoal(target,bookUrl);
      send('bookDone');
      toast(n+' / 16 objets importés'+(n<16?' · Vérifie les emplacements vides.':'.'));
    }else toast('Import interrompu ou page inaccessible. Tu peux coller les noms des objets.');
    bookUrl=null;
    $('pickHuz').disabled=$('loadBook').disabled=false;$('loadBook').textContent='Importer';
  }
  return {init,open,clear,stop,analyse,accept,bookMessage};
})();
